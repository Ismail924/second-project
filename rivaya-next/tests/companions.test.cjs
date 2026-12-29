'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const assets=path.join(__dirname,'../app/src/main/assets');
const engine=require(path.join(assets,'journey.js'));
const code=fs.readFileSync(path.join(assets,'iskra.js'),'utf8');
const guest='rivaya-companion-v1:guest';
function setup(store=new Map(),lang='ru'){
  const listeners={},notes=[];
  const ctx={
    Journey:engine,RIVAYA_IOS:true,currentView:'today',render(){},toast:m=>notes.push(m),
    RivayaNextUI:{extensions:{},lang:()=>lang,t:(ru,en)=>lang==='en'?en:ru},
    state:{activity:{steps:0,stepGoal:8000}},todayKey:()=> '2026-12-29',activityConnected:()=>false,
    document:{addEventListener:(type,fn)=>listeners[type]=fn},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
  };
  ctx.window=ctx;
  vm.runInNewContext(code,ctx);
  const click=(ik,i)=>listeners.click({target:{closest:()=>({dataset:{ik,i:String(i)}})},preventDefault(){},stopImmediatePropagation(){}});
  return {ctx,click,notes,store,listeners,api:ctx.RivayaJourney,...ctx.RivayaNextUI.extensions};
}
test('all seven companions are available before Health access, with reversible preview and matching pins',()=>{
  const {ctx,store,api,click,journey,companions}=setup();
  const names=['Искра','Север','Луна','Бамбу','Феникс','Снежок','Ори'];
  assert.match(api.home(1),/Искра/);
  click('open');
  assert.equal((companions().match(/data-ik="pick"/g)||[]).length,7);
  click('prev');
  assert.match(companions(),/data-i="6"[^>]+aria-pressed="true"/);
  click('next');
  assert.match(companions(),/data-i="0"[^>]+aria-pressed="true"/);
  click('pick',2);
  click('close');
  assert.equal(store.size,0);
  assert.match(api.home(1),/Искра/);
  for(const [i,name] of names.entries()){
    ctx.currentView=i%2?'journey':'today';
    const back=ctx.currentView;
    click('open');click('pick',i);
    assert.equal(ctx.currentView,'companions');
    assert.ok(companions().includes('class="ik-art" src="iskra/hero'+i+'.webp"'));
    click('apply');
    assert.equal(ctx.currentView,back);
    assert.ok(api.home(1).includes(name)&&api.home(1).includes('iskra/hero'+i+'.webp'));
    assert.ok(journey().includes(name)&&journey().includes('iskra/pin'+i+'.webp'));
    assert.equal(store.get(guest),String(i));
    assert.equal(store.size,1);
  }
  assert.match(setup(store,'en').api.home(1),/Ori/);
  assert.doesNotMatch(setup(store,'en').journey(),/[а-яё]/i);
  api.eraseCurrent();
  assert.equal(store.size,0);
  assert.match(api.home(1),/Искра/);
});
test('switches retain step history, respect profile boundaries and erase only the specified account',()=>{
  const {ctx,store,api,click,journey}=setup(new Map([[guest,'2']]));
  click('open');click('pick',3);
  const id='id/a';
  ctx.RivayaAccounts={owner:id,session:{user:{id}}};
  store.set('rivaya-active-owner',id);
  click('apply');
  assert.equal(store.size,2);
  assert.doesNotMatch(api.home(1),/Луна/);
  ctx.currentView='journey';
  ctx.activityConnected=()=>true;
  ctx.state.activity.steps=12500;
  api.onSteps({day:ctx.todayKey(),status:'granted',journeyStart:ctx.todayKey(),journeyTotal:12500});
  click('open');click('pick',4);click('apply');
  assert.match(journey(),/Феникс/);
  assert.match(journey(),/Снежные горы/);
  assert.match(journey(),/4.500 из 15.000/);
  assert.equal(store.get('rivaya-companion-v1:user:id%2Fa'),'4');
  ctx.RivayaAccounts.locked=true;
  click('open');
  assert.equal(ctx.currentView,'journey');
  assert.doesNotMatch(journey(),/Феникс/);
  api.eraseAccount(id);
  assert.deepEqual([...store.keys()],[guest,'rivaya-active-owner']);
  delete ctx.RivayaAccounts;
  store.delete('rivaya-active-owner');
  assert.match(journey(),/Луна/);
});
test('invalid saved IDs, invalid input and storage errors cannot commit an unusable companion',()=>{
  const {ctx,api,click,store,notes,companions}=setup(new Map([[guest,'../unknown']]),'en');
  assert.match(api.home(1),/Iskra/);
  click('open');click('pick',7);click('pick',1.25);
  assert.match(companions(),/data-i="0"[^>]+aria-pressed="true"/);
  click('pick',2);
  ctx.localStorage.setItem=()=>{throw new Error('Full')};
  click('apply');
  assert.equal(notes.at(-1),'Could not save your choice');
  assert.equal(ctx.currentView,'companions');
  assert.equal(store.get(guest),'../unknown');
  click('close');
  assert.equal(ctx.currentView,'today');
});
test('the map resumes an interrupted walk and honors Reduce Motion',()=>{
  const {ctx,api}=setup();
  let time=0,tick=null,reduce=false;
  const element=()=>({setAttribute(k,v){this[k]=v}});
  const path=element(),avatar=element(),pin={...element(),querySelector:()=>avatar};
  const line={isConnected:true,getTotalLength:()=>100,getPointAtLength:x=>({x,y:280})};
  const elements={'#view .ik-trail':line,'#view .ik-pin':pin,'#view .ik-walk':path};
  ctx.document.querySelector=s=>elements[s];
  ctx.requestAnimationFrame=fn=>{tick=fn;return 1};
  ctx.cancelAnimationFrame=()=>{tick=null};
  ctx.performance={now:()=>time};
  ctx.matchMedia=()=>({matches:reduce});
  ctx.activityConnected=()=>true;
  const read=n=>api.onSteps({day:ctx.todayKey(),status:'granted',journeyStart:ctx.todayKey(),journeyTotal:n});
  read(4000);
  api.paint();
  tick(time=120);
  const position=pin.transform;
  assert.ok(Number(avatar.y)<-89);
  api.paint();
  assert.equal(pin.transform,position);
  tick(time=1200);
  assert.match(pin.transform,/translate\(50 280\)/);
  assert.equal(avatar.y,'-89');
  reduce=true;
  read(6000);
  api.paint();
  assert.equal(tick,null);
  assert.match(pin.transform,/translate\(75 280\)/);
  assert.equal(avatar.y,'-89');
});
test('a horizontal swipe changes the preview, while vertical scrolling leaves it alone',()=>{
  const {click,listeners,companions}=setup();
  click('open');
  const swipe=(x,y)=>{
    listeners.touchstart({target:{closest:s=>s==='.ik-scene'},touches:[{clientX:130,clientY:100,identifier:1}]});
    listeners.touchend({touches:[],changedTouches:[{clientX:x,clientY:y,identifier:1}]});
  };
  swipe(60,220);
  assert.match(companions(),/data-i="0"[^>]+aria-pressed="true"/);
  swipe(60,102);
  assert.match(companions(),/data-i="1"[^>]+aria-pressed="true"/);
  swipe(210,94);
  assert.match(companions(),/data-i="0"[^>]+aria-pressed="true"/);
});
test('onboarding APIs validate the current workspace and expose fresh localized names',()=>{
  const {ctx,store,api}=setup();
  assert.equal(api.onboardingCompanions(),0);
  assert.equal(api.companionNames().length,7);
  assert.equal(api.companionNames()[2],'Луна');
  assert.equal(setup(store,'en').api.companionNames()[2],'Luna');
  for(const id of [null,NaN,7,-1,1.1,'1'])assert.equal(api.setOnboardingCompanion(id),false);
  assert.equal(store.size,0);
  assert.equal(api.setOnboardingCompanion(2),true);
  assert.equal(api.onboardingCompanions(),2);
  ctx.RivayaAccounts={locked:true};
  assert.equal(api.onboardingCompanions(),null);
  assert.equal(api.setOnboardingCompanion(3),false);
  assert.equal(store.get(guest),'2');
  ctx.RivayaAccounts.locked=false;
  ctx.localStorage.setItem=()=>{throw new Error('Full')};
  assert.equal(api.setOnboardingCompanion(6),false);
});
