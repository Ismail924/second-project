const vm=require('vm'),fs=require('fs'),assert=require('assert'),path=require('path');
const map=new Map(),els={};const el=()=>({value:'',style:{},dataset:{},classList:{add(){},remove(){},contains(){return false},toggle(){}},addEventListener(){},setAttribute(){},querySelectorAll(){return[]},querySelector(){return el()},options:[{text:'Каждый день'}],selectedIndex:0});
const ctx={console,setTimeout(){},clearTimeout(){},setInterval(){},Date,Intl,JSON,Math,Number,String,Array,Object,Set,Map,Blob,URL,navigator:{language:'ru',userAgent:'iPhone'},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},document:{documentElement:el(),getElementById:id=>els[id]||(els[id]=el()),querySelectorAll:()=>[],querySelector:()=>el(),addEventListener(){},body:el()},window:{RIVAYA_IOS:true,addEventListener(){},scrollTo(){}},confirm:()=>true};
vm.createContext(ctx);const run=s=>vm.runInContext(s,ctx),dir=path.join(__dirname,'../app/src/main/assets');
for(const file of ['sync-core.js','app-rivaya.js','next-core.js','next-ui.js']){run(fs.readFileSync(path.join(dir,file),'utf8'));if(file==='sync-core.js')ctx.window.RivayaSync=ctx.RivayaSync;if(file==='next-core.js')ctx.window.RivayaNextCore=ctx.RivayaNextCore}
const evals=s=>JSON.parse(JSON.stringify(run(s)));
run("state.habits=[{id:'old',name:'Legacy',createdAt:todayKey(),freq:'Каждый день',reminderEnabled:true,reminderTime:'12:00'}];state.reminders.quietEnabled=false;state.checks[todayKey()+'_old']=true;save()");
assert.equal(run('collectSmartReminderItems().length'),1);
assert.deepEqual(evals('window.RivayaNextCore.times(state.habits[0])'),['12:00']);
assert.deepEqual(evals('collectSmartReminderItems()[0].skipDates'),[run('todayKey()')]);
run("window.RivayaNextUI.openEditor('habit','old');Object.assign(window.RivayaNextUI.getDraft(),{tracking:'count',target:100,unit:'раз',times:['10:00','15:00','20:00'],stopWhenDone:true});window.RivayaNextUI.commit()");
assert.equal(run('state.habits.length'),1);assert.equal(run('state.habits[0].counts[todayKey()].value'),100,'legacy completed record preserved');
run("window.RivayaNextCore.changeCount(state,'old',todayKey(),30);save()");
assert.equal(run('doneToday("old")'),false);
assert.equal(run('collectSmartReminderItems().length'),3);
assert.deepEqual(evals('collectSmartReminderItems().map(x=>x.time)'),['10:00','15:00','20:00']);
assert(run('collectSmartReminderItems().every(x=>x.skipDates.length===0)'));
run("window.RivayaNextCore.changeCount(state,'old','2026-01-01',80);window.RivayaNextUI.openEditor('habit','old');window.RivayaNextUI.getDraft().target=200;window.RivayaNextUI.commit()");
assert.equal(run('state.habits[0].counts["2026-01-01"].target'),100,'past target immutable');
assert.equal(run('state.habits[0].counts[todayKey()].target'),200);
run("window.RivayaNextCore.changeCount(state,'old',todayKey(),200);save()");assert(run('doneToday("old")'));
assert(run('collectSmartReminderItems().every(x=>x.skipDates.includes(todayKey()))'));
run('const saved=backupText();state.habits=[];restoreBackupText(saved)');
assert.equal(run('state.habits[0].counts[todayKey()].value'),200);
const before=run('JSON.stringify(state)');assert.throws(()=>run("restoreBackupText(JSON.stringify({...state,habits:[{...state.habits[0],counts:{bad:{value:-1}}}]}))"));assert.equal(run('JSON.stringify(state)'),before);
run("state=loadState();currentView='habit'");assert.equal(run('state.habits[0].reminderTimes.length'),3);
run("window.RivayaNextUI.openEditor('task');Object.assign(window.RivayaNextUI.getDraft(),{name:'Once',deadline:'2026-12-01',reminderEnabled:true,reminderTime:'10:00'});window.RivayaNextUI.commit()");
assert(run('collectSmartReminderItems().some(x=>x.startDate==="2026-12-01"&&x.endDate==="2026-12-01")'));
run("window.RivayaNextUI.openEditor('language');window.RivayaNextUI.getDraft().language='en';window.RivayaNextUI.commit()");assert.equal(run('window.RivayaNextUI.lang()'),'en');
assert.equal(ctx.document.documentElement.lang,'en');
console.log('PASS: legacy migration, numeric targets/history, multiple reminders, daily suppression, next-day schedule, task dates, atomic restore, restart and language persistence');
// Report regression: partial quantities, historical targets and unfinished goal stages.
run("state.habits=[{id:'partial',name:'Ничего',tracking:'count',target:100,unit:'раз',createdAt:todayKey(),freq:'Каждый день'}];state.checks={};state.activity.access='not_requested';state.profile.language='ru';state.goals=[{id:'g',name:'Большая цель',type:'regular',status:'active',steps:[{id:'a',done:true},{id:'b',done:true},{id:'c',done:false},{id:'d',done:false},{id:'e',done:false}]}];window.RivayaNextCore.changeCount(state,'partial',todayKey(),44)");
assert.equal(run('habitStats(state.habits[0],7).p'),44);
assert.equal(run('doneToday("partial")'),false,'partial result is not a full completion');
assert.equal(run('goalPct(state.goals[0])'),40);
run("currentView='progress';render()");
assert(els.view.innerHTML.includes('44%'));
assert(els.view.innerHTML.includes('2 / 5'));
assert(els.view.innerHTML.includes('Apple Health'));
assert(els.view.innerHTML.includes('Разрешить доступ'),'missing access remains visible');
run("state.habits[0].target=200");assert.equal(run('habitStats(state.habits[0],7).p'),44,'stored target determines historical credit');
run("window.RivayaNextCore.changeCount(state,'partial',todayKey(),140)");assert.equal(run('habitStats(state.habits[0],7).p'),100,'overcompletion is capped');
run("state.habits[0].freq='3 раза в неделю';window.RivayaNextCore.changeCount(state,'partial',todayKey(),44)");assert.equal(run('habitStats(state.habits[0],7).p'),44,'weekly schedules retain partial credit');
// Feed the same authenticated request/response path as the iOS bridge.
run(`state.activity.stepGoal=10000;
  window.VektorNative={
    refreshSteps(){},
    requestStepAccess(requestID,journeyStart){
      window.vektorOnNativeSteps({status:'granted',requestID,day:todayKey(),steps:6280,dailySteps:{[todayKey()]:6280},journeyStart,journeyTotal:6280})
    }
  };
  requestNativeHealthAccess();recordDailySnapshots();render()`);
assert.equal(run('window.rivayaStepsStatus()'),'ready');
assert.equal(run("JSON.stringify(state.activity)"),'{"stepGoal":10000}');
assert(els.view.innerHTML.includes('6 280'),'native steps included in selected period');
console.log('PASS: report partial quantities, unfinished stages, stored targets, weekly schedules and native step rings');

run("state.goals.push({id:'finished-today',name:'Проверить готовое дело',type:'task',status:'active',createdAt:todayKey(),steps:[{id:'t',name:'Дело',done:false}]});currentView='today';render()");
assert(els.view.innerHTML.includes('Проверить готовое дело'));
run("state.goals.find(g=>g.id==='finished-today').steps[0].done=true;syncGoalStatus(state.goals.find(g=>g.id==='finished-today'));render()");
assert(!els.view.innerHTML.includes('Проверить готовое дело'),'completed task removed from Today');
run("currentView='plan';render()");assert(els.view.innerHTML.includes('Проверить готовое дело'),'completed task retained in Plan');
run("window.RivayaNextUI.openEditor('habit')");
assert.equal(run('window.RivayaNextUI.getDraft().target'),100);assert.equal(run('window.RivayaNextUI.getDraft().unit'),'раз');
run("window.RivayaNextUI.openEditor('habit','partial')");assert(els.view.innerHTML.includes('Что считаем?'));assert(!els.view.innerHTML.includes('Единица: раз'));
console.log('PASS: Today task completion preserves history; count habits default to 100 reps with a unit picker');
run("window.RivayaNextUI.openEditor('habit');Object.assign(window.RivayaNextUI.getDraft(),{name:'Push-ups',tracking:'count',target:100,unit:'раз',increment:10});window.RivayaNextUI.commit();state.habits.at(-1).id='increments'");
assert.equal(run('window.RivayaNextCore.increment(state.habits.at(-1))'),10);
run("window.RivayaNextCore.addCount(state,'increments',todayKey());window.RivayaNextCore.addCount(state,'increments',todayKey())");
assert.equal(run('window.RivayaNextCore.entry(state.habits.at(-1),todayKey()).value'),20);
run("window.RivayaNextUI.openEditor('increment','increments');window.RivayaNextUI.getDraft().increment=20;window.RivayaNextUI.commit()");
assert.equal(run('window.RivayaNextCore.entry(state.habits.at(-1),todayKey()).value'),20,'changing the button keeps the actual count');
run("window.RivayaNextCore.addCount(state,'increments',todayKey());window.RivayaNextCore.addCount(state,'increments',todayKey(),1);save();state=loadState()");
assert.equal(run('state.habits.at(-1).increment'),20);assert.equal(run('window.RivayaNextCore.entry(state.habits.at(-1),todayKey()).value'),41);
assert.equal(run('window.RivayaNextCore.increment({})'),1,'legacy button remains +1');
assert.throws(()=>run('window.RivayaNextCore.validation({habits:[{increment:0}]})'));
run("window.RivayaNextUI.openEditor('increment','increments');window.RivayaNextUI.getDraft().increment=0");assert.throws(()=>run('window.RivayaNextUI.commit()'));assert.equal(run('state.habits.at(-1).increment'),20);
run("window.RivayaNextUI.getDraft().increment=0.1;window.RivayaNextUI.commit();window.RivayaNextCore.changeCount(state,'increments',todayKey(),0);for(let i=0;i<3;i++)window.RivayaNextCore.addCount(state,'increments',todayKey())");assert.equal(run('window.RivayaNextCore.entry(state.habits.at(-1),todayKey()).value'),0.3);
run("window.RivayaNextCore.changeCount(state,'increments',todayKey(),1000000000)");assert.throws(()=>run("window.RivayaNextCore.addCount(state,'increments',todayKey())"));assert.equal(run('window.RivayaNextCore.entry(state.habits.at(-1),todayKey()).value'),1000000000);
console.log('PASS: custom increments, +1 override, restart, immutable result when editing step, decimal sums and invalid increment rejection');

// Quantity goals retain values and history through local reload, restore and cloud projection.
run("window.RivayaNextUI.openEditor('goal');Object.assign(window.RivayaNextUI.getDraft(),{name:'Read 300 pages',type:'quantity',targetValue:300,currentValue:60,unit:'pages'});window.RivayaNextUI.commit();state.goals.at(-1).id='pages'");
assert.equal(run('goalPct(state.goals.at(-1))'),20);
run("window.RivayaNextUI.openEditor('quantity-add','pages');window.RivayaNextUI.getDraft().value=20;window.RivayaNextUI.commit();save();state=loadState()");
assert.equal(run("state.goals.find(g=>g.id==='pages').currentValue"),80);
assert.equal(run("state.goals.find(g=>g.id==='pages').entries.length"),2);
assert.equal(run("goalPct(state.goals.find(g=>g.id==='pages'))"),26);
run("state.goals.forEach(g=>g.steps.forEach(s=>s.name=s.name||s.id));const qbackup=backupText();state.goals=[];restoreBackupText(qbackup)");
assert.equal(run("state.goals.find(g=>g.id==='pages').currentValue"),80);
run("window.RivayaNextUI.openEditor('quantity-add','pages');window.RivayaNextUI.getDraft().value=-1");assert.throws(()=>run('window.RivayaNextUI.commit()'));
assert.equal(run("state.goals.find(g=>g.id==='pages').currentValue"),80);
run("window.RivayaNextUI.getDraft().value=220;window.RivayaNextUI.commit()");assert.equal(run("state.goals.find(g=>g.id==='pages').status"),'completed');
run("window.RivayaNextUI.openEditor('goal','pages');window.RivayaNextUI.getDraft().targetValue=400;window.RivayaNextUI.commit()");assert.equal(run("state.goals.find(g=>g.id==='pages').status"),'active');
run("window.RivayaNextUI.openEditor('goal','pages');window.RivayaNextUI.getDraft().unit='km'");assert.throws(()=>run('window.RivayaNextUI.commit()'));
assert.equal(run("state.goals.find(g=>g.id==='pages').unit"),'pages');
console.log('PASS: quantity goal increments, immutable units/history, restart, backup, negative values, completion and target extension');
