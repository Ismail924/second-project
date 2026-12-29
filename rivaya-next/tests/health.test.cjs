const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const test = require('node:test');
const dir = process.env.RIVAYA_DIR || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(dir,f),'utf8');
const js = read('app/src/main/assets/app-rivaya.js');
const native = read('ios/Sources/App.swift');
const syncCore = read('app/src/main/assets/sync-core.js');
const firstSetup = js.slice(js.indexOf("document.getElementById('finishOnboardingBtn')?.addEventListener"),js.indexOf("setInterval(()=>{if(document.visibilityState==='visible')requestNativeHealthRefresh()"));
function fixture({ios=true,initial=new Map()}={}){
  const calls=[],journey=[],events={},forms={},timers=[];
  const storage = initial;
  const nativeCall = type => (id,start)=>calls.push({type,id,start});
  const context = {
    console, Date, Intl,
    document:{
      hidden:false,addEventListener(){},
      getElementById(id){return id==='rv-step-intro'?null:forms[id] ||= {value:'',addEventListener(name,fn){events[id]=fn},closest:()=>({after(){}})}},
      createElement:()=>({})
    },
    setTimeout(fn){timers.push(fn)},
    localStorage:{
      getItem:k=>storage.get(k)??null,
      removeItem:k=>storage.delete(k),
      setItem:(k,v)=>storage.set(k,String(v))
    },
    VektorNative:{refreshSteps:nativeCall('read'),requestStepAccess:nativeCall('ask'),openHealthSettings:nativeCall('help')},
    RIVAYA_IOS:ios,RivayaJourney:{startDay:()=>context.start,onSteps:data=>journey.push(data)},
    openModal(){},closeModal(){},toast(){},render(){},syncSmartReminders(){},
    get __state(){return vm.runInContext('state',context)}
  };
  context.window=context;
  vm.createContext(context);
  const run = text=>vm.runInContext(text,context);
  run(syncCore);
  run(js.slice(0,js.indexOf('function goalPct(')));
  run(firstSetup);
  const day=run('todayKey()');
  context.start=day;
  const answer=(data={},id=calls.at(-1)?.id)=>context.vektorOnNativeSteps({status:'granted',requestID:id,day,...data});
  const saveOnboarding=()=>{run('rvFirstSetup()');events.finishOnboardingBtn()};
  const refresh=()=>run('requestNativeHealthRefresh()');
  const ask=()=>run('requestNativeHealthAccess()');
  const status=()=>context.rivayaStepsStatus();
  return {calls,events,forms,timers,context,run,journey,day,answer,ask,saveOnboarding,refresh,status,storage};
}
test('first launch uses the existing onboarding flow and produces a tagged, read-only request',()=>{
  const f=fixture();f.refresh();assert.equal(f.calls.length,0);
  f.saveOnboarding();assert.equal(f.calls.length,1);assert.equal(f.calls[0].type,'ask');assert.equal(f.calls[0].start,f.day);
  f.refresh();assert.equal(f.calls.length,1);
  f.answer({steps:12500,dailySteps:{[f.day]:12500},journeyTotal:12500,journeyStart:f.day});
  assert.equal(f.status(),'ready');assert.equal(f.run('state.activity.steps'),12500);assert.equal(f.journey[0].journeyTotal,12500);
  f.refresh();assert.equal(f.calls[1].type,'read');
  f.answer({steps:12500,journeyTotal:17900,journeyStart:'1900-01-01'});
  assert.equal(f.journey[1].journeyTotal,undefined);
  f.run('save()');
  const again=fixture({initial:f.storage});again.context.rivayaHealthForeground();assert.equal(again.calls[0].type,'read');assert.equal(again.status(),'pending');
  again.answer({steps:0});assert.equal(again.status(),'ready');assert.equal(again.run('state.activity.steps'),0);
});
test('sparse history distinguishes zero, missing, unknown, unsupported and error',()=>{
  const f=fixture();f.saveOnboarding();
  const yesterday=f.run('(()=>{ const d=new Date();d.setDate(d.getDate()-1);return dateKey(d)})()');
  f.answer({dailySteps:{[yesterday]:3010}});
  assert.equal(f.status(),'noToday');assert.equal(f.run('activityConnected()'),true);
  assert.equal(f.run('state.activity.history.length'),7);assert.equal(f.run('state.activity.history[6]'),null);
  assert.equal(f.run('state.activity.history[5]'),3010);assert.equal(f.journey[0].steps,undefined);
  f.run('save()');assert.equal(f.run('state.activity.dailySteps[todayKey()]'),undefined);
  f.refresh();f.answer({steps:0});assert.equal(f.status(),'ready');assert.equal(f.journey.at(-1).steps,0);
  f.refresh();f.answer({status:'unknown'});assert.equal(f.status(),'unknown');assert.equal(f.run('activityConnected()'),false);
  assert.equal(f.run('Object.keys(state.activity.dailySteps).length'),0);
  f.ask();assert.equal(f.calls.at(-1).type,'help');
  for(const status of ['unsupported','unavailable','error','prompt']){
    f.refresh();f.answer({status});assert.equal(f.status(),status);assert.equal(f.run('activityConnected()'),false);
  }
  f.refresh();f.answer({steps:-3});assert.equal(f.status(),'unknown');
});
test('account change drops a late response and blocks unlinked reads',()=>{
  const f=fixture();f.saveOnboarding();const id=f.calls[0].id;
  f.context.RivayaAccounts={locked:true,owner:null,generation:0};
  f.context.rivayaPrepareHealthState({activity:{steps:4532,stepGoal:9900}});
  f.answer({steps:24000},id);assert.equal(f.journey.length,0);
  f.context.RivayaAccounts={owner:'u',generation:1,session:{user:{id:'u'}}};
  f.storage.set('rivaya-active-owner','u');f.refresh();assert.equal(f.calls.length,1);assert.equal(f.status(),'prompt');
  f.ask();assert.equal(f.calls.length,2);
  f.answer({steps:19000},id);assert.equal(f.journey.length,0);
  f.answer({steps:4750});assert.equal(f.run('state.activity.steps'),4750);
  f.run('let copy=JSON.parse(JSON.stringify(state));copy.activity.stepGoal=9500;window.rivayaPrepareHealthState(copy);state=copy;');
  assert.equal(f.run('state.activity.stepGoal'),9500);assert.equal(f.run('state.activity.steps'),4750);
  f.context.RivayaAccounts.generation++;
  f.answer({steps:17350});assert.equal(f.journey.length,1);assert.equal(f.status(),'pending');
  f.context.rivayaEraseHealthOwner('u');assert.equal(f.storage.get('rivaya-health-workspace-v1'),'');
});
test('a stale response cannot overwrite a more recent day or access state',()=>{
  const f=fixture();f.saveOnboarding();f.answer({steps:2345});
  const id=f.calls[0].id;
  f.refresh();f.answer({steps:6089});
  f.answer({steps:7},id);assert.equal(f.run('state.activity.steps'),6089);
  f.refresh();f.answer({steps:40000,day:'1999-01-01'});assert.equal(f.journey.length,2);
  f.context.document.hidden=true;f.refresh();assert.equal(f.calls.length,3);
  f.context.document.hidden=false;f.context.rivayaHealthForeground();assert.equal(f.calls.length,4);
  f.answer({status:'unknown'});assert.equal(f.status(),'unknown');assert.equal(f.run('state.activity.steps'),0);
});
test('saves, account projection and backup serialization omit local readings',()=>{
  const f=fixture();f.saveOnboarding();f.answer({steps:9234,dailySteps:{[f.day]:9234}});
  f.run('state.activity.stepGoal=9000;save()');
  assert.deepEqual(JSON.parse(f.storage.get('rivaya-public-v1')).activity,{stepGoal:9000});
  assert.deepEqual(JSON.parse(f.run('JSON.stringify(state.activity)')),{stepGoal:9000});
  assert.ok(!f.run('JSON.stringify(RivayaSync.project(state))').includes('9234'));
  for(const data of f.storage.values())assert.ok(!data.includes('9234'));
  f.run('rvIOSSteps.forget()');assert.equal(f.status(),'prompt');assert.equal(f.refresh(),false);
});
test('Android legacy bridge requires no iOS request identifier',()=>{
  const f=fixture({ios:false});f.refresh();assert.equal(f.calls[0].type,'read');
  f.context.vektorOnNativeSteps(JSON.stringify({status:'granted',steps:8700,day:f.day}));assert.equal(f.run('activityConnected()'),true);assert.equal(f.run('state.activity.steps'),8700);
});
test('Swift contract includes read-only authorization, scoped request, no synthetic nil quantities and deep links',()=>{
  assert.match(native,/requestAuthorization\(toShare: \[\], read: \[type\]\)/);
  assert.match(native,/guard let quantity = statistics.sumQuantity\(\) else \{ return \}/);
  assert.match(native,/journeyTotal/);
  assert.match(native,/window.rivayaHealthForeground/);
  assert.match(native,/window.vektorOnNativeSteps/);
  assert.match(native,/rivaya:\/\/join\//);
  assert.match(native,/requestID/);
});
