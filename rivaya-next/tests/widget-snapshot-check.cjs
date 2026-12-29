const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/widget-sync.js'),'utf8');
const sent=[],now=new Date(),k=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const state={habits:[
 {id:'water',name:'Вода',freq:'daily',createdAt:k,quantity:8,emoji:'💧'},
 {id:'read',name:'Чтение',freq:'daily',createdAt:k,emoji:'📖'},
 {id:'future',name:'Будущая привычка',createdAt:'9999-01-01',emoji:'🗓️'}
],checks:{[k+'_read']:true},profile:{}};
const window={RIVAYA_IOS:true,VektorNative:{publishWidgetSnapshot:v=>sent.push(JSON.parse(v))},RivayaNextCore:{
 numeric:h=>h.id==='water',
 entry:h=>({value:5,target:8,unit:'стаканов'}),
 dayCredit:(_,h)=>h.id==='water'?5/8:h.id==='read'?1:0
},RivayaV5:{streaks:()=>({current:2})},addEventListener:()=>{}};
const context={window,state,dateKey:d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),
 habitScheduledOnDate:(h,d)=>h.createdAt<=k,
 doneToday:id=>!!state.checks[k+'_'+id],
 save:()=>{},document:{addEventListener:()=>{}},
 setTimeout:fn=>{fn();return 1},setInterval:()=>{},console,Date,JSON,Math,String,Number};
vm.runInNewContext(source,context,{filename:'widget-sync.js'});
assert.equal(sent.length,1);
const s=sent[0];
assert.equal(s.schema,1);assert.equal(s.date,k);assert.equal(s.total,2);assert.equal(s.completed,1);
assert.equal(s.percent,81);assert.equal(s.streak,2);assert.equal(s.habits.length,2);
assert.equal(s.habits[0].value,5);assert.equal(s.habits[0].target,8);assert.equal(s.habits[1].done,true);
assert(!JSON.stringify(s).includes('9999-01-01'));
console.log('PASS widget snapshot: real count, partial progress, streak, schedule and privacy');

assert.equal(s.companion,0);
assert.equal(s.language,'ru');
state.activity={steps:6729,history:{[k]:6729}};
state.profile={name:'private-name',email:'private-email'};
window.RivayaNextUI={lang:()=>'en'};
let companion=5;
window.RivayaJourney={onboardingCompanions:()=>companion};
context.save();
const english=sent.at(-1);
assert.equal(english.companion,5);
assert.equal(english.language,'en');
assert.equal(sent.length,2);
assert.doesNotMatch(JSON.stringify(english),/private-name|private-email|"steps"|6729/);
window.rivayaPublishWidget();
assert.equal(sent.length,2,'unchanged summary must not consume reload budget');
window.RivayaAccountUI={isLocked:()=>true};
companion=3;
window.rivayaPublishWidget();
assert.equal(sent.length,2,'never publish an in-flight workspace');
window.RivayaAccountUI.isLocked=()=>false;
window.rivayaPublishWidget();
assert.equal(sent.at(-1).companion,3);
companion=7;
state.habits=Array.from({length:34},(_,i)=>({id:'h'+i,name:'я'.repeat(99)+'🦊',createdAt:k}));
context.save();
assert.equal(sent.at(-1).companion,0);
assert.equal(sent.at(-1).habits.length,30);
assert.equal(sent.at(-1).total,34);
assert.equal(sent.at(-1).habits[0].name,'я'.repeat(99));
state.habits=[];
context.save();
assert.equal(sent.at(-1).total,0);
assert.equal(sent.at(-1).percent,0);
console.log('PASS widget workspace transitions, companion, app language, privacy and reload deduplication');

const ios=path.join(__dirname,'../ios');
const widgets=fs.readFileSync(path.join(ios,'Widgets/RivayaWidgets.swift'),'utf8');
const bridge=fs.readFileSync(path.join(ios,'Sources/RivayaWidgetBridge.swift'),'utf8');
for(const kind of ['RivayaProgressWidget','RivayaTodayWidget','RivayaCompanionWidget']){
  assert(widgets.includes('let kind = "'+kind+'"')&&widgets.includes(kind+'()'));
  assert(bridge.includes('reloadTimelines(ofKind: "'+kind+'")'));
}
for(const phase of ['morning','day','night']){
  const jpg=path.join(ios,'Widgets/Art','iskra-'+phase+'.jpg');
  assert.equal(fs.readFileSync(jpg).readUInt16BE(),0xffd8);
}
for (let i=1;i<=6;i++){
  const image=path.join(__dirname,'../app/src/main/assets/iskra','hero'+i+'.webp');
  assert.equal(fs.readFileSync(image).toString('ascii',8,12),'WEBP');
}
console.log('PASS all widget registrations and companion resources');

if(process.platform==='darwin'){
  // Compile the actual Swift model in the same process as its checks on macOS.
  // Feed it a real snapshot from the JS bridge and the v1 shape from before this update.
  const legacy={...s};
  delete legacy.companion;
  delete legacy.language;
  const serialized=[legacy,english].map(v=>Buffer.from(JSON.stringify(v)).toString('base64'));
  const model=fs.readFileSync(path.join(ios,'Widgets/CompanionDay.swift'),'utf8');
  const swiftTests=fs.readFileSync(path.join(__dirname,'widget-day.swift'),'utf8');
  require('node:child_process').execFileSync('xcrun',['swift','-'],{
    input:model+'\nlet samples = '+JSON.stringify(serialized)+'\n'+swiftTests,
    stdio:['pipe','inherit','inherit'],timeout:120_000
  });
}
