// Run exclusively in test.mjs's disposable loopback stack.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function testSecurity({page,base,rest,auth,post,email,password,second,secondPassword,add,tab,backup}) {
  for (const origin of [rest,auth,base]) assert.equal(new URL(origin).hostname,'127.0.0.1');
  const created=await post('/admin/users',{email:second,password:secondPassword,email_confirm:true},true);
  assert.ok(created.ok);
  async function login(email,password) {
    const response=await post('/token?grant_type=password',{email,password});
    assert.ok(response.ok);
    const {access_token,user}=await response.json();
    return {id:user.id,headers:{Authorization:'Bearer '+access_token}};
  }
  const a=await login(email,password),b=await login(second,secondPassword);
  assert.notEqual(a.id,b.id);
  const device=randomUUID();
  function rpc(actor,name,body) {
    return fetch(rest+'/rpc/'+name,{method:'POST',headers:{...actor?.headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
  }
  const rows=async(actor,table)=>{
    const response=await fetch(rest+'/'+table,{headers:actor.headers});
    assert.equal(response.status,200);
    return response.json();
  };
  const delta={p_since:0,p_device:device};
  const change=(actor,action,payload,rev)=>rpc(actor,'apply_change',{p_operation_id:randomUUID(),p_device_id:device,
    p_action:action,p_payload:payload,p_base_revision:rev,p_data_generation:0,p_stats_generation:0});
  assert.equal((await rpc(null,'study_delta',delta)).status,401);
  assert.equal((await rpc({headers:{Authorization:'Bearer invalid'}},'study_delta',delta)).status,401);
  assert.equal((await fetch(rest+'/user_words')).status,401);
  for (const actor of [a,b]) {
    assert.equal((await change(actor,'initialize',{},0)).status,200);
    assert.equal((await change(actor,'profile',{display_name:actor===a?'Alpha':'Beta'},1)).status,200);
    const denied=await fetch(rest+'/book_words?headword=eq.abash',{method:'PATCH',
      headers:{...actor.headers,'Content-Type':'application/json'},body:JSON.stringify({meaning:'test'})});
    assert.equal(denied.status,403);
    for (const table of ['sync_operations','study_receipts','migration_receipts'])
      assert.equal((await fetch(rest+'/'+table,{headers:actor.headers})).status,403);
  }
  console.log('PASS: anonymous and invalid tokens denied; both learners denied catalog edits and private receipt reads');
  for (const [self,other] of [[a,b],[b,a]]) {
    const own=await rows(self,'profiles');
    assert.equal(own.length,1);
    assert.equal(own[0].id,self.id);
    const words=await rows(self,'user_words?select=id,user_id');
    assert.equal(words.length,899);
    assert.ok(words.every(w=>w.user_id===self.id));
    assert.equal((await rows(other,'user_words?user_id=eq.'+self.id)).length,0);
    assert.equal((await change(other,'delete_word',{id:words[0].id},2)).status,400);
    assert.equal((await change(other,'profile',{user_id:self.id,display_name:'test'},2)).status,400);
    assert.equal((await (await rpc(other,'study_delta',delta)).json()).owner,other.id);
    const view=await (await rpc(other,'migration_view',{p_device:device,p_hash:'a'.repeat(64)})).json();
    assert.equal(view.owner,other.id);
    assert.equal(view.revision,2);
    for (const name of ['study-key','delete-account']) {
      const response=await fetch(base+'/functions/v1/'+name,{method:'POST',headers:{...self.headers,Origin:'https://wrong.invalid'}});
      assert.equal(response.status,403);
    }
  }
  console.log('PASS: live GoTrue/PostgREST A ↔ B isolation, foreign writes rejected, sync and migration owners, Edge origin checks');
  for (const [type,body,expected] of [
    ['application/json-other','{}',415],
    ['application/json',JSON.stringify({confirmation:'DELETE',id:b.id}),400],
    ['application/json',' '.repeat(1025),413]
  ]) {
    const res=await fetch(base+'/functions/v1/delete-account',{method:'POST',body,
      headers:{Origin:base,...a.headers,'Content-Type':type}});
    assert.equal(res.status,expected);
  }
  console.log('PASS: deletion rejects wrong media type, target override and oversized body');
  const note='<em data-test-note="literal">plain text</em>';
  await add('secureexample',note);
  await tab('vocabulary');
  assert.ok((await page.locator('#vocab-list').textContent()).includes(note));
  assert.equal(await page.locator('[data-test-note]').count(),0);
  await tab('settings');
  const data=await backup();
  assert.ok(!/access_token|refresh_token|studyKey|pendingChange|"sync":/.test(JSON.stringify(data)));
  console.log('PASS: note markup rendered literally; JSON backup excludes session, key and sync internals');
  assert.equal((await fetch(auth+'/logout?scope=local',{method:'POST',headers:a.headers})).status,204);
  assert.equal((await rows(a,'profiles')).length,0,'Signed-out session retained access to profile');
  assert.equal((await change(a,'profile',{display_name:'signed out'},2)).ok,false);
  assert.equal(await (await rpc(a,'study_delta',delta)).json(),null);
  for (const name of ['study-key','delete-account']) {
    const response=await fetch(base+'/functions/v1/'+name,{method:'POST',
      headers:{...a.headers,Origin:base,'Content-Type':'application/json'},body:JSON.stringify({confirmation:'DELETE'})});
    assert.ok([401,403].includes(response.status),name+' accepted revoked session');
  }
  assert.equal((await rows(b,'profiles')).length,1);
  console.log('PASS: revoked access token cannot read or modify study data; other account unaffected');
  const another=await login(email,password);
  assert.equal((await fetch(auth+'/logout?scope=global',{method:'POST',headers:another.headers})).status,204);
  await page.reload();
  await page.waitForSelector('#account-login');
  assert.ok(await page.evaluate(()=>!Object.keys(localStorage).some(k=>k.startsWith('vocatech_auth_v1:'))));
  assert.equal((await page.locator('#vocab-list').textContent()).includes('secureexample'),false);
  console.log('PASS: online reload after remote revocation clears cached session and closes personal workspace');
}
