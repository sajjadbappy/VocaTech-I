/* Explicit source selection. The source is never imported into the live
   workspace or used as the sync cursor. Only a reviewed patch goes to SQL. */
(function () {
  'use strict';
  const el = id => document.getElementById('migration-' + id);
  const { stable, same, project, materialize } = window.VocaSync;
  const core = window.VocaCore;
  const keyCount = obj => Object.keys(obj).length;
  const own = (obj,k) => Object.prototype.hasOwnProperty.call(obj,k);
  const reject = message => { throw Object.assign(Error(message), { safe:true }); };
  async function fingerprint(value) {
    const bytes = new TextEncoder().encode(stable(value));
    const hash = await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function validate(text) {
    let raw;
    try { raw=JSON.parse(text.replace(/^\uFEFF/,'')); }
    catch (_) { reject('Invalid JSON. Select an intact VocaTech backup.'); }
    if (!raw || typeof raw!=='object') reject('No study records found.');
    const source=raw.data || raw;
    if (source.history!=null && !Array.isArray(source.history)) reject('Invalid practice history.');
    if (source.settings!=null && (typeof source.settings!=='object' || Array.isArray(source.settings)))
      reject('Invalid preferences.');
    if (source.sync || source.pendingChange || source.sharedEdition) reject('Use Export JSON from the original account first.');
    // Older backups may lack session IDs. Stabilize those IDs before the
    // existing loader can generate a different random ID on every attempt.
    const occurrences=new Map();
    for (const h of source.history || []) {
      if (!h || typeof h!=='object' || Array.isArray(h) || !keyCount(h)) reject('Invalid history record.');
      if (!String(h.id ?? '').trim()) {
        const hash=await fingerprint(h);
        const n=(occurrences.get(hash)||0)+1;
        occurrences.set(hash,n);
        h.id='legacy-'+hash+'-'+n;
      }
    }
    const result=core.validateAndNormalizeImport(raw,null);
    if (!result.ok) reject(result.error);
    const data=result.state;
    for (const field of ['theme','mode','showPartsOfSpeech']) {
      if (own(source.settings || {},field) && source.settings[field]!==data.settings[field])
        reject('Invalid preference: '+field);
    }
    for (const [id,item] of Object.entries(source.missed || {})) {
      if (Number(item?.count)!==(data.missed[id]?.count || 0)) reject('Invalid missed-word reference: '+id);
    }
    if (source.pausedSession && (!data.pausedSession ||
      data.pausedSession.queue.length!==source.pausedSession.queue?.length)) reject('Invalid paused practice references.');
    if (data.history.length!==(source.history || []).length ||
        new Set(data.history.map(h=>h.id)).size!==data.history.length) reject('Invalid or duplicate session IDs.');
    for (const [index,h] of data.history.entries()) {
      const original=source.history[index];
      for (const field of ['wordsTyped','charsTyped','correctChars','accuracy','wpm','durationMs','timestamp']) {
        if (original[field]!=null && Number(original[field])!==h[field]) reject('Invalid session value: '+field);
      }
      const date=new Date(h.date+'T00:00:00Z');
      if (!Number.isSafeInteger(h.timestamp) || h.timestamp<0 || !Number.isFinite(date.getTime()) ||
          date.toISOString().slice(0,10)!==h.date || !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(h.time))
        reject('A session has no valid local date or time. Check the original backup.');
    }
    if (result.meta.source==='vocatech-backup' && source.quizzes && !Array.isArray(source.quizzes)) {
      for (const [code,list] of Object.entries(source.quizzes)) {
        if (!Array.isArray(list)) continue;
        const rows=data.quizzes[core.normalizeQuizKey(code)];
        for (const entry of list) {
          if (!entry?.id) continue;
          const saved=rows?.find(w=>w.id===entry.id);
          if (!saved || (entry.masteryPasses!=null && Number(entry.masteryPasses)!==saved.masteryPasses) ||
              (entry.status && entry.status!==saved.status) ||
              (entry.bookNumber!=null && entry.bookNumber!==saved.bookNumber))
            reject('Inconsistent vocabulary ID, mastery or archive: '+entry.id);
        }
      }
    }
    core.installBook(data);
    core.fillQuickQuiz1StarterFields(data);
    const records=project(data,{epochs:{}});
    if (!records.checkpoint) delete records.checkpoint;
    const supplied=Object.keys(records).filter(k=>k.startsWith('s:') && own(source.settings || {},k.slice(2))).sort();
    const hash=await fingerprint({records,supplied});
    return {records,hash,supplied,summary:result.meta.summary};
  }
  function counts(records) {
    const live=Object.entries(records).filter(([,v])=>v!==null);
    const progress=live.filter(([k])=>k.startsWith('p:')).map(([,v])=>v);
    return {
      words:live.filter(([k])=>k.startsWith('w:')).length,
      archived:progress.filter(p=>p[0]===3).length,
      passes:progress.reduce((n,p)=>n+p[0],0),
      missed:progress.reduce((n,p)=>n+p[1],0),
      sessions:live.filter(([k])=>k.startsWith('h:')).length,
      preferences:live.filter(([k])=>k.startsWith('s:')).length,
      paused:!!records.checkpoint
    };
  }
  function compare(source,view,defaults,supplied) {
    const old=view.records, patch={}, kept=[], changed=[], conflicts=[];
    const fresh=!view.revision;
    if (fresh) {
      for (const k of Object.keys(defaults)) if (k.startsWith('w:') && !own(source,k)) patch[k]=null;
    }
    for (const [k,value] of Object.entries(source)) {
      const previous=old[k];
      if (same(previous,value)) continue;
      if (!fresh && k.startsWith('s:') && !supplied.includes(k)) { kept.push(k); continue; }
      if (!own(old,k)) { patch[k]=value; continue; }
      if (previous===null && k!=='checkpoint') { kept.push(k); continue; }
      if (k.startsWith('h:')) { conflicts.push(k); continue; }
      if (k.startsWith('w:')) {
        if (previous.word.toLowerCase()!==value.word.toLowerCase() || previous.bookNumber!==value.bookNumber) {
          if (same(value,defaults[k]) && !source['p:'+k.slice(2)]) { kept.push(k); continue; }
          conflicts.push(k); continue;
        }
        if (same(value,defaults[k])) { kept.push(k); continue; }
      }
      if (k.startsWith('p:')) {
        if (old['w:'+k.slice(2)]===null || previous[2]>0) { kept.push(k); continue; }
        const passes=Math.max(previous[0],value[0]);
        const progress=[passes,passes===3?0:Math.max(previous[1],value[1]),previous[2]];
        if (same(previous,progress)) { kept.push(k); continue; }
        patch[k]=progress;
      } else if (k.startsWith('q:') && !value) { kept.push(k); continue; }
      else patch[k]=value;
      changed.push(k);
    }
    for (const k of Object.keys(patch)) {
      if (k.startsWith('p:') && old['w:'+k.slice(2)]===null) { delete patch[k]; kept.push(k); }
    }
    const expected={...old,...patch};
    const spellings=new Set(), memberships=new Set();
    for (const [k,w] of Object.entries(expected)) {
      if (!k.startsWith('w:') || !w) continue;
      const code=k.split('-')[0], spelling=code+':'+w.word.trim().toLowerCase(), position=code+':'+w.bookNumber;
      if (spellings.has(spelling) || (w.bookNumber && memberships.has(position))) conflicts.push(k);
      spellings.add(spelling);
      if (w.bookNumber) memberships.add(position);
    }
    return {patch,expected,kept,changed,conflicts};
  }
  function start({owner,email,store,cloud,defaults,read,download,lock}) {
    const source=el('source');
    const show=(id,yes)=>el(id).classList.toggle('hidden',!yes);
    const message=(text,error=false)=>{
      el('result').textContent=text;
      el('result').className='inline-msg'+(error?' error':'');
    };
    const save=(name,text)=>download(new Blob([text],{type:'application/json'}),name+'.json');
    const sources=[
      ['vocatech_data_v2','Guest study data'],['vocatech_restore_v2','Guest restore point'],
      ['vocatech_before_upgrade_v2','Original before book upgrade']
    ];
    let detected=0;
    const originals=new Set();
    function remember(name) {
      if (originals.has(name)) return;
      originals.add(name);
      source.add(new Option('Account before migration · '+name.slice(-12),name));
    }
    try {
      for (const [key,label] of sources) if (localStorage.getItem(key)!==null) {
        source.add(new Option(label,key)); detected++;
      }
    } catch (_) { /* File import still available. */ }
    if (cloud) {
      source.add(new Option('This signed-in workspace','account'));
      if (store.getItem('vocatech_restore_v2:'+owner)!==null)
        source.add(new Option('Signed-in restore point','restore'));
      for (const name of Object.keys(localStorage))
        if (name.startsWith('vocatech_migration_original_v1:'+owner+':')) remember(name);
    }
    source.add(new Option('Choose a JSON backup','file'));
    el('detected').textContent=detected+' guest storage record(s) found. '+
      (cloud?'Destination: '+email:'Sign in to review and migrate to a cloud account.');
    let preview,report;
    function reset() {
      preview=report=null;
      for (const id of ['upload','cloud','report','review']) show(id,false);
      el('values').textContent='';
      el('review').open=false;
      show('file',source.value==='file');
      message('');
    }
    source.onchange=el('file').onchange=reset;
    reset();
    async function load() {
      if (source.value==='file') {
        const file=el('file').files[0];
        if (!file) reject('Choose a JSON file first.');
        return file.text();
      }
      if (source.value==='account') return JSON.stringify(core.exportBackupObject(read()));
      if (source.value==='restore') return store.getItem('vocatech_restore_v2:'+owner) || reject('Restore point missing.');
      if (originals.has(source.value)) return store.getItem(source.value) || reject('Account snapshot missing.');
      if (!sources.some(([key])=>source.value===key)) reject('Unknown source.');
      const text=localStorage.getItem(source.value);
      if (!text) reject('Source is missing or unavailable.');
      return text;
    }
    function action(button,fn) {
      el(button).onclick=async()=>{
        const controls=el('panel').querySelectorAll('button,select,input');
        controls.forEach(c=>c.disabled=true);
        try { await fn(); }
        catch (error) {
          preview=null;
          show('upload',false); show('cloud',false);
          message((error.safe?error.message:error.code==='PT409'?'Cloud data changed. Preview again.':
            error.code?'Database rejected the migration ('+error.code+'). Review the backup and preview again.':
            'Could not confirm the result. Reconnect and preview the same source to check for a receipt.')+
            ' The original source is unchanged.',true);
        } finally {
          lock(false);
          controls.forEach(c=>c.disabled=false);
        }
      };
    }
    const fetchView=async hash=>{
      const view=await store.rpc('migration_view',{p_device:cloud.meta.device,p_hash:hash});
      if (!view || view.owner!==owner || !Number.isSafeInteger(view.revision) || !view.records)
        reject('Invalid server preview.');
      return view;
    };
    action('export',async()=>save('VocaTech I_Original',await load()));
    action('report',async()=>save('VocaTech I_Migration_report',JSON.stringify(report,null,2)));
    action('cloud',async()=>{
      const backup=materialize(preview.view.records,defaults);
      save('VocaTech I_Cloud_before_migration',JSON.stringify(core.exportBackupObject(backup),null,2));
    });
    action('preview',async()=>{
      reset();
      message('Validating locally…');
      const input=await validate(await load());
      if (!cloud) return message(input.summary+' Sign in to migrate.');
      message(input.summary+' Checking cloud records…');
      const view=await fetchView(input.hash);
      if (view.receipt) {
        report={status:'Previously verified',source:input.hash,receipt:view.receipt,currentRevision:view.revision,
          currentCounts:counts(view.records)};
        show('report',true);
        return message('Already migrated and verified at revision '+view.receipt.revision+
          '. No records written. Current cloud revision: '+view.revision+'.');
      }
      const plan=compare(input.records,view,project(defaults,{epochs:{}}),input.supplied);
      preview={input,view,...plan};
      const {changed,kept,conflicts,patch}=plan;
      const display=(k,v)=>k.startsWith('p:') && v ? `${v[0]} mastery passes, ${v[1]} misses` : JSON.stringify(v);
      el('values').textContent=changed.map(k=>`${k}\nCloud: ${display(k,view.records[k])}\nProposed: ${display(k,patch[k])}`).join('\n\n');
      show('review',changed.length>0);
      show('cloud',view.revision>0);
      show('upload',!conflicts.length);
      message([input.summary,`After migration: ${counts(plan.expected).words} words, ${counts(plan.expected).sessions} sessions.`,
        `Cloud revision ${view.revision} · ${keyCount(patch)} fields or records to write.`,
        `Existing records to update: ${changed.length}. ${changed.join(', ')}`,
        `Cloud values retained: ${kept.length}. ${kept.join(', ')}`,
        conflicts.length?'Blocked: conflicting IDs, spellings or sessions. Resolve these in a backup copy: '+conflicts.join(', '):
          'Cloud-only words and sessions stay intact. Review the changes before confirming.'].join('\n'),!!conflicts.length);
    });
    action('upload',async()=>{
      if (!preview || preview.conflicts.length) reject('Preview the source first.');
      const {input,view,patch,expected,changed,kept}=preview;
      const text=await load();
      const current=await validate(text);
      if (current.hash!==input.hash) reject('Source changed. Preview again.');
      if (!cloud.canMigrate()) reject('Finish syncing pending edits and pause active practice before migration.');
      if (!confirm('Migrate the reviewed data to '+email+'?\n'+keyCount(patch)+' fields or records to write. '+
        (view.revision?'Existing cloud revision '+view.revision+'. Overwrite only the '+changed.length+' listed existing values?':
          'Create a new cloud library?')+'\nThe original source will be retained.')) return message('Migration cancelled. No upload was sent.');
      lock(true);
      if (source.value==='account') {
        const name='vocatech_migration_original_v1:'+owner+':'+input.hash;
        if (store.getItem(name)===null) store.setItem(name,text);
        remember(name);
      }
      store.setItem('vocatech_migration_device_v1:'+owner,cloud.meta.device);
      message('Uploading in one transaction…');
      const ack=await store.rpc('migrate_local',{p_device:cloud.meta.device,p_hash:input.hash,
        p_revision:view.revision,p_confirm:true,p_records:patch});
      message('Reading committed records back for verification…');
      const after=await fetchView(input.hash);
      if (!ack || ack.source_hash!==input.hash || !same(ack,after.receipt) || ack.revision!==after.revision ||
          ack.verified_keys!==keyCount(patch) || !same(expected,after.records))
        reject('Readback differs from the reviewed result. Check the cloud revision and receipt before retrying.');
      report={status:'Verified',source:input.hash,sourceCounts:counts(input.records),before:counts(view.records),
        after:counts(after.records),previousRevision:view.revision,receipt:ack,updated:changed,retained:kept,
        comparedKeys:keyCount(expected),originalPreserved:true};
      preview=null;
      show('cloud',false); show('upload',false); show('review',false); show('report',true);
      message(`Migration verified · revision ${ack.revision}. ${report.after.words} words, ${report.after.archived} archived, `+
        `${report.after.sessions} sessions. ${report.comparedKeys} values checked. Original preserved. Use Sync now to retrieve cloud changes.`);
    });
  }
  window.VocaMigration={start};
}());
