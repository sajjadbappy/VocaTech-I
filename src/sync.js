/* The encrypted local record contains the last confirmed projection, local
   intent and (before any POST) the immutable batch being retried. */
(function () {
  'use strict';
  const uuid = () => crypto.randomUUID();
  const copy = value => JSON.parse(JSON.stringify(value));
  const stable = value => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
  const same = (a,b) => a===b || stable(a) === stable(b);
  const quiz = id => id.split('-')[0];
  const fields = ['currentQuiz','mode','theme','showPartsOfSpeech'];
  const zero = [0,0,0];
  const keySet = (...maps) => new Set(maps.flatMap(m => Object.keys(m)));
  function word(w, original = {}) {
    return { word:w.word, meaning:w.meaning ?? original.meaning ?? '', example:w.example ?? original.example ?? '',
      usage:w.usage ?? original.usage ?? '', notes:w.notes || '', bookNumber:w.bookNumber || null,
      variants:w.variants || [], partsOfSpeech:w.partsOfSpeech || [], synonyms:w.synonyms || [], antonyms:w.antonyms || [] };
  }
  function project(data, meta) {
    const map = { checkpoint:data.pausedSession || null };
    for (const f of fields) map['s:'+f] = data.settings[f];
    for (const [code,items] of Object.entries(data.quizzes)) {
      map['q:'+code] = data.settings.quizNames?.[code] || '';
      for (const w of items) {
        map['w:'+w.id] = word(w);
        const p = [w.masteryPasses, data.missed[w.id]?.count || 0, meta.epochs[w.id] || 0];
        if (p.some(Boolean)) map['p:'+w.id] = p;
      }
    }
    for (const h of data.history) {
      if (map['h:'+h.id]) throw Error('Duplicate session ID in local history');
      map['h:'+h.id] = h;
    }
    return map;
  }
  function materialize(map, previous) {
    const settings = { ...previous.settings, quizNames:{} };
    const data = { version:2, quizzes:{}, history:[], missed:{}, settings, pausedSession:map.checkpoint };
    for (const f of fields) settings[f] = map['s:'+f];
    for (const [key,value] of Object.entries(map)) {
      const id = key.slice(2);
      if (key.startsWith('q:')) {
        data.quizzes[id] ||= [];
        if (value) settings.quizNames[id] = value;
      } else if (key.startsWith('h:') && value) data.history.push(value);
      else if (key.startsWith('w:') && value) {
        const [passes, count] = map['p:'+id] || zero;
        (data.quizzes[quiz(id)] ||= []).push({ ...value,id,masteryPasses:passes,status:passes===3?'archived':'active' });
        if (count && passes<3) data.missed[id] = {count};
      }
    }
    data.history.sort((a,b)=>a.timestamp-b.timestamp || a.id.localeCompare(b.id));
    for (const items of Object.values(data.quizzes)) {
      items.sort((a,b)=>(a.bookNumber || Infinity)-(b.bookNumber || Infinity) ||
        Number(a.id.split('- ')[1])-Number(b.id.split('- ')[1]));
    }
    const normalized = window.VocaCore.validateAndNormalizeImport(data,null);
    if (!normalized.ok || Object.values(normalized.state.quizzes).flat().length !== Object.values(data.quizzes).flat().length)
      throw Error('Conflicting spelling or invalid record. Review the local backup.');
    return normalized.state;
  }
  function compact(map, defaults) {
    return Object.fromEntries(Object.entries(map).filter(([k,v])=>!same(v,defaults[k])));
  }
  function applyDelta(base, changes, defaults) {
    const remote = { ...base };
    for (const [k,v] of Object.entries(changes)) {
      if (k.startsWith('w:')) remote[k] = v && word(v,defaults[k]);
      else remote[k] = v;
    }
    for (const k of Object.keys(remote)) {
      if (k.startsWith('w:') && !remote[k]) delete remote['p:'+k.slice(2)];
      if (k.startsWith('p:') && same(remote[k],zero)) delete remote[k];
    }
    return remote;
  }
  // Only increments from a common restore epoch commute. A zero from a stale
  // backup is never interpreted as an intentional mastery reset.
  function progress(b,l,r) {
    const [bp,bm,be]=b || zero, [lp,lm,le]=l || zero, [rp,rm,re]=r || zero;
    if (le!==be || re!==be) {
      if (same(l,b)) return r;
      if (same(r,b) && le>be) return l;
      if (same(l,r)) return r;
      return false;
    }
    if (lp<bp || rp<bp) return false;
    const passes=Math.min(3,lp+rp-bp);
    if (passes===3) return [3,0,be];
    if (lm!==bm && rm!==bm && (lm<bm || rm<bm) && lm!==rm) return false;
    const misses=lm>=bm && rm>=bm ? lm+rm-bm : Math.min(lm,rm);
    return passes || misses || be ? [passes,misses,be] : undefined;
  }
  function merge(base,local,remote,choose,clear,first) {
    const merged = { ...remote };
    const reserved = new Set([...keySet(base,local,remote)].filter(k=>k.startsWith('w:')));
    for (const k of keySet(base,local,remote)) {
      const b=base[k], l=local[k], r=remote[k], id=k.slice(2);
      if (k.startsWith('w:')) {
        const pk='p:'+id;
        if (r===null || (b && !l)) {
          const localChanged=l && (!same(l,b) || !same(local[pk],base[pk]));
          const remoteChanged=r && (!same(r,b) || !same(remote[pk],base[pk]));
          if (localChanged || remoteChanged) merged[k]=choose(k,l || null,r,r!==null);
          else merged[k]=null;
        } else if (!same(l,b)) {
          if (same(r,b) || same(l,r)) merged[k]=l;
          else {
            const collision=!b && l && r && l.word.toLowerCase()!==r.word.toLowerCase();
            const result=choose(k,l,r,true,collision);
            if (result==='both') {
              const prefix='w:'+quiz(id)+'- ';
              let n=0;
              for (const name of reserved) if (name.startsWith(prefix)) n=Math.max(n,Number(name.slice(prefix.length)));
              if (!Number.isSafeInteger(n+1)) throw Error('No available ID');
              const next=prefix+(n+1);
              reserved.add(next);
              merged[next]=l;
              if (local[pk]) merged['p:'+next.slice(2)]=local[pk];
              if (local.checkpoint) {
                merged.checkpoint=copy(local.checkpoint);
                for (const entry of [...merged.checkpoint.queue,...(merged.checkpoint.mistakes || [])])
                  if (entry.wordId===id) entry.wordId=next.slice(2);
              }
              merged[k]=r;
            } else merged[k]=result;
          }
        }
        // Do not combine progress when two devices allocated the same visible ID.
        if (!merged[k]) delete merged[pk];
        else if (!b && r && l && !same(r,l)) merged[pk]=same(merged[k],l)?local[pk]:remote[pk];
        else if (l && !clear) {
          // Independent pre-sync copies may come from the very same JSON
          // export. Only add increments after a shared revision exists.
          let p;
          if (first && local[pk] && remote[pk]) {
            const [lp,lm]=local[pk], [rp,rm,re]=remote[pk];
            p=re ? false : [Math.max(lp,rp),Math.max(lp,rp)===3?0:Math.max(lm,rm),0];
          } else p=progress(base[pk],local[pk],remote[pk]);
          merged[pk]=p===false ? choose(pk,local[pk] || zero,remote[pk] || zero,false) : p;
        } else if (clear) merged[pk]=local[pk];
        if (!merged[pk]) delete merged[pk];
      } else if (k.startsWith('h:')) {
        if (clear) merged[k]=l || null;
        else if (r===null) merged[k]=null;
        else if (l && r && !same(l,r)) merged[k]=choose(k,l,r,false);
        else merged[k]=r || l;
      } else if (!k.startsWith('p:') && l!==undefined && !same(l,b)) {
        merged[k]=same(r,b) || same(l,r) ? l : choose(k,l,r,true);
      }
    }
    return merged;
  }

  // Return a bounded prefix plus the exact changes that its receipt confirms.
  function plan(remote, desired, clear) {
    const ops=[], patch={};
    function add(action,key,value,body={},extra={}) {
      ops.push({id:uuid(),action,body,...extra});
      patch[key]=value;
    }
    if (clear) {
      ops.push({id:uuid(),action:'clear_stats',body:{}});
      for (const [k,v] of Object.entries(remote)) {
        if (k.startsWith('h:') || k==='checkpoint') patch[k]=null;
        if (k.startsWith('p:') && v) patch[k]=[v[0],0,v[2]];
      }
      return {ops,patch};
    }
    const keys=[...keySet(remote,desired)];
    const priority=k=>k.startsWith('q:')?0:k.startsWith('w:')?(desired[k]?2:1):k==='checkpoint'?4:3;
    keys.sort((a,b)=>priority(a)-priority(b));
    let size=0;
    for (const k of keys) {
      const v=desired[k], old=remote[k], id=k.slice(2);
      if (same(old,v)) continue;
      size+=(JSON.stringify(v)||'').length;
      if (ops.length && (ops.length>=80 || size>220000)) break;
      if (k.startsWith('q:') && v!==undefined) add('quiz',k,v,{display_name:v},{quiz:id});
      if (k.startsWith('w:')) {
        if (!v && old) add('delete_word',k,null,{}, {word:id});
        else if (v) {
          if ((old?.bookNumber || null)!==v.bookNumber) throw Error('Book membership conflict: '+id);
          const {bookNumber,partsOfSpeech,...rest}=v;
          add('word',k,v,{...rest,parts_of_speech:partsOfSpeech},{word:id});
        }
      }
      if (k.startsWith('p:') && desired['w:'+id]) {
        let [p,m,e]=old || zero;
        const [passes,misses,epoch]=v || zero;
        const step=action=>add(action,k,[p,m,e],{},{word:id});
        // Each explicit offline restore follows a completed three-pass cycle.
        while (e<epoch && ops.length<90) {
          while (p<3) { p++; if (p===3) m=0; step('pass'); }
          p=0; e++; step('restore');
        }
        if (e<epoch) break;
        if (e!==epoch || p>passes) throw Error('Mastery conflict: '+id);
        while (p<passes) { p++; if (p===3) m=0; step('pass'); }
        if (m>misses) { m=0; step('clean'); }
        while (m<misses && ops.length<90) { m++; step('miss'); }
        if (m!==misses) break;
      }
      if (k.startsWith('s:')) {
        const field={theme:'theme',mode:'default_mode',showPartsOfSpeech:'show_parts_of_speech'}[id];
        add('preferences',k,v,field?{[field]:v}:{},field?{}:{quiz:v});
      }
      if (k.startsWith('h:') && v && !old) {
        add('session',k,v,{id:uuid(),legacy_session_id:id,mode:v.mode,words_typed:v.wordsTyped,
          chars_typed:v.charsTyped,correct_chars:v.correctChars,accuracy:v.accuracy,wpm:v.wpm,
          duration_ms:v.durationMs,completed_at:new Date(v.timestamp).toISOString(),
          local_date:v.date,local_time:v.time},{quiz:v.quizId});
      }
      if (k==='checkpoint') {
        if (v) add('pause',k,v,{snapshot:v,quiz_code:v.quizId,mode:v.mode,content_version:2});
        else if (old) add('discard',k,null);
      }
    }
    return {ops,patch};
  }

  function start({owner, rpc, read, persist, blocked, defaults, saved, device}) {
    const el=id=>document.getElementById('sync-'+id);
    const seed=project(defaults,{epochs:{}});
    const meta=saved || {device:device || uuid(),revision:0,generation:0,stats:0,base:{},epochs:{},deleted:{},enabled:false};
    let running=false, timer, edits=0, failures=0, conflict=false;
    let durable=copy(meta);
    const choices=new Map();
    const status=text=>{ el('status').textContent=text; };
    function schedule(delay) {
      clearTimeout(timer);
      if (!meta.enabled) return;
      if (!navigator.onLine) { status('Offline · Changes stay on this device'); return; }
      timer=setTimeout(run,delay);
    }
    function reserve(data) {
      for (const id of Object.keys(meta.deleted)) {
        const items=data.quizzes[quiz(id)];
        if (items) items.reservedNumber=Math.max(items.reservedNumber || 0,Number(id.split('- ')[1]));
      }
    }
    function edited() {
      edits++;
      meta.dirty=true;
      choices.clear();
      if (meta.enabled) {
        status('Pending local changes');
        schedule(1400);
      }
    }
    function save(next, pending=true) {
      if (!persist(next,meta,pending)) {
        for (const k of Object.keys(meta)) delete meta[k];
        Object.assign(meta,copy(durable));
        throw Error('Local save failed');
      }
      durable=copy(meta);
    }
    function decide(key,local,cloud,allowLocal,revision,both) {
      const token=stable([key,local,cloud,revision]);
      if (choices.has(token)) return choices.get(token);
      conflict=true;
      status('Conflict · Review '+key+' before syncing');
      el('detail').textContent='This device: '+JSON.stringify(local)+'\nCloud: '+JSON.stringify(cloud);
      el('conflict').hidden=false;
      el('local').hidden=!allowLocal;
      el('both').hidden=!both;
      const select=value=>{
        if (!confirm('Use this version for '+key+'? Export a backup first if you need both versions.')) return;
        choices.set(token,value);
        schedule(0);
      };
      el('local').onclick=allowLocal ? ()=>select(local) : null;
      el('cloud').onclick=()=>select(cloud);
      el('both').onclick=both ? ()=>select('both') : null;
      throw Error('Conflict');
    }
    async function run() {
      if (running || !meta.enabled) return;
      if (!navigator.onLine) return schedule(0);
      if (blocked()) { status('Waiting for practice, edits or a local save'); return schedule(4000); }
      running=true;
      conflict=false;
      el('conflict').hidden=true;
      el('now').disabled=true;
      status('Synchronizing…');
      try {
        if (meta.flight) {
          const f=meta.flight;
          const ack=await rpc('commit_study',f.request);
          if (ack?.batch!==f.request.p_batch || ack.owner!==owner ||
              ack.revision!==meta.revision+f.request.p_ops.length || ack.data_generation!==meta.generation ||
              ack.stats_generation!==meta.stats+(f.clear?1:0)) throw Error('Missing persistence receipt');
          meta.base=compact(applyDelta({...seed,...meta.base},f.patch,seed),seed);
          meta.revision=ack.revision;
          meta.stats=ack.stats_generation;
          if (f.clear && meta.clear===f.clear) delete meta.clear;
          delete meta.flight;
          if (blocked()) return schedule(1500);
          save(read());
        }
        const before=edits;
        const delta=await rpc('study_delta',{p_since:meta.revision,p_device:meta.device});
        if (before!==edits || blocked()) return schedule(1400);
        if (delta===null && !meta.revision) {
          meta.init ||= uuid();
          save(read());
          const ack=await rpc('apply_change',{p_operation_id:meta.init,p_device_id:meta.device,p_action:'initialize',
            p_payload:{},p_base_revision:0,p_data_generation:0,p_stats_generation:0});
          if (ack?.revision!==1) throw Error('Initialization unconfirmed');
          return schedule(0);
        }
        if (!delta || delta.owner!==owner || !Number.isSafeInteger(delta.revision) ||
            delta.revision<meta.revision || delta.generation!==meta.generation || delta.minimum>meta.revision ||
            !delta.changes || !Number.isSafeInteger(delta.stats)) throw Error('Invalid synchronization checkpoint');
        delete meta.init;
        if (!meta.dirty && !meta.clear && meta.confirmed===delta.revision && meta.revision===delta.revision) {
          failures=0;
          status('Synced · Server revision '+delta.revision);
          return schedule(30000);
        }
        const base={...seed,...meta.base}, local=project(read(),meta);
        const remote=applyDelta(base,delta.changes,seed);
        const choose=(k,l,r,allow,both)=>decide(k,l,r,allow,delta.revision,both);
        if (meta.clear && delta.revision!==meta.revision && Object.keys(delta.changes).some(k=>k.startsWith('h:') && remote[k])) {
          if (!choose('Clear statistics including new sessions?',true,false,true)) delete meta.clear;
        }
        if (meta.stats!==delta.stats && meta.revision && !meta.clear) {
          const fresh=Object.keys(local).filter(k=>k.startsWith('h:') && !base[k]);
          if ((fresh.length || local.checkpoint) &&
              !choose('Statistics reset on another device. Keep new sessions?',true,false,true)) {
            for (const k of fresh) delete local[k];
            local.checkpoint=null;
          }
        }
        const merged=merge(base,local,remote,choose,!!meta.clear,!meta.revision);
        const next=materialize(merged,read());
        const {ops,patch}=plan(remote,merged,meta.clear);
        for (const [k,v] of Object.entries(merged)) {
          if (k.startsWith('p:') && v?.[2]) meta.epochs[k.slice(2)]=v[2];
          if (k.startsWith('w:') && v===null) meta.deleted[k.slice(2)]=true;
        }
        reserve(next);
        meta.revision=delta.revision;
        meta.stats=delta.stats;
        meta.base=compact(remote,seed);
        if (ops.length) {
          meta.flight={request:{p_batch:uuid(),p_device:meta.device,p_revision:meta.revision,
            p_stats:meta.stats,p_generation:meta.generation,p_ops:ops},patch,clear:meta.clear};
        }
        if (ops.length || !same(local,merged) || meta.dirty || !meta.confirmed || delta.revision!==meta.confirmed) {
          meta.dirty=!!ops.length;
          if (!ops.length) meta.confirmed=delta.revision;
          save(next,!!ops.length);
        }
        failures=0;
        choices.clear();
        status(ops.length?'Uploading pending changes…':'Synced · Server revision '+delta.revision);
        schedule(ops.length?0:30000);
      } catch (error) {
        if (conflict) return;
        if (/^(Conflicting spelling|Duplicate session ID|Book membership conflict|Mastery conflict|Invalid synchronization checkpoint)/.test(error.message)) {
          status('Conflict · '+error.message+'. Local data retained.');
          conflict=true;
          return;
        }
        if (error.code==='PT409' || error.code==='40001') {
          delete meta.flight;
          status('Another device saved changes · Reconciling…');
        } else if (error.code==='23505' || error.code==='22023' || error.code==='23514') {
          status('Conflict · Server rejected a duplicate or invalid record. Local data retained.');
          delete meta.flight;
          return;
        } else {
          status('Sync unconfirmed · Local changes retained. Retrying…');
        }
        schedule(Math.min(120000,1000*2**Math.min(7,failures++)) + Math.random()*500);
      } finally {
        running=false;
        el('now').disabled=false;
      }
    }
    reserve(read());
    el('panel').hidden=false;
    el('now').onclick=()=>{
      if (!meta.enabled) {
        if (!confirm('Enable cloud sync for this account on this device? Personal vocabulary, progress, practice history, paused practice and learning preferences will be stored in Supabase. Guest data stays separate.')) return;
        meta.enabled=true;
        meta.dirty=true;
        if (!persist(read(),meta,true)) { meta.enabled=false; return; }
        durable=copy(meta);
      }
      failures=0;
      status('Checking server…');
      schedule(0);
    };
    window.addEventListener('online',()=>schedule(100));
    window.addEventListener('offline',()=>schedule(0));
    // Coalesce rapid tab switches without postponing scheduled saves or retries.
    let lastFocusCheck=-Infinity;
    window.addEventListener('focus',()=>{
      if (!meta.enabled || conflict || running || failures || meta.dirty || meta.flight) return;
      const now=performance.now();
      if (now-lastFocusCheck<5000) return;
      lastFocusCheck=now;
      schedule(500);
    });
    status(meta.enabled?'Checking server…':'Local only · Sync now to enable cloud storage on this device.');
    schedule(100);
    function localSaved() {
      durable={...meta,epochs:{...meta.epochs},deleted:{...meta.deleted}};
    }
    return {meta,edited,reserve,localSaved,canMigrate:()=>!running && !blocked() &&
      !meta.flight && !(meta.enabled && (meta.dirty || conflict))};
  }
  window.VocaSync={start,project,materialize,stable,same};
}());
