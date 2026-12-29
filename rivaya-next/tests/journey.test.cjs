'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'), assert=require('node:assert/strict');
const assets=path.join(__dirname,'../app/src/main/assets');
const engine=require(path.join(assets,'journey.js'));
const code=fs.readFileSync(path.join(assets,'iskra.js'),'utf8');
test('all stage transitions preserve excess steps, including full laps',()=>{
 assert.equal(engine.cycleLength,133000);
 for(const [total,cycle,stage,inWorld] of [[0,1,1,0],[7999,1,1,7999],[8000,1,2,0],[12000,1,2,4000],[23000,1,3,0],[30000,1,3,7000],[48000,1,4,0],[83000,1,5,0],[132999,1,5,49999],[133000,2,1,0],[267000,3,1,1000]]){
   const p=engine.position(total);assert.deepEqual([p.cycle,p.worldIndex+1,p.inWorld],[cycle,stage,inWorld]);
   assert.equal(p.length-p.inWorld,p.remaining);
 }
 for(const v of [-1,1.3,NaN,null,undefined,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>engine.position(v));
 assert(!engine.validDay('2026-02-29'));assert(engine.validDay('2028-02-29'));
});
function setup(){
 let now='2026-12-29',available=true,ws=new Map();
 const ctx={window:null,Journey:engine,RIVAYA_IOS:true,
   RivayaNextUI:{extensions:{},lang:()=>'ru',t:ru=>ru},state:{activity:{steps:12000,stepGoal:8000}},
   todayKey:()=>now,activityConnected:()=>available,localStorage:{getItem:k=>ws.get(k)??null,setItem:(k,v)=>ws.set(k,v),removeItem:k=>ws.delete(k)}};
 ctx.window=ctx;vm.runInNewContext(code,ctx);
 const api=ctx.RivayaJourney,read=(n,start=api.startDay())=>api.onSteps({day:now,status:'granted',journeyStart:start,journeyTotal:n});
 return {ctx,api,ws,read,advance:()=>now='2026-12-30',deny:()=>available=false};
}
const clean=s=>s.replace(/\s+/g,' ');
test('repeated reads, corrected counts, next day, permission loss and private storage',()=>{
 const {api,read,ws,ctx,advance,deny}=setup();
 read(12000);read(12000);
 assert.match(clean(api.card()),/4 000 из 15 000/);assert.equal(api.percent(),150);
 ctx.state.activity.stepGoal=12000;assert.equal(api.percent(),100);assert.match(api.card(),/Снежные/);
 read(7999);assert.match(api.card(),/Долина/);
 read(30000);advance();assert.equal(api.startDay(),'2026-12-29');
 ctx.state.activity.steps=0;read(30000);
 assert.equal(api.percent(),0);assert.match(clean(api.card()),/7 000 из 25 000/);
 assert.deepEqual([...ws.values()],['2026-12-29']);deny();assert.doesNotMatch(api.card(),/7.000 из/);
 api.eraseCurrent();assert.equal(ws.size,0);
});
test('switching profile, locked workspace and failed cumulative read cannot leak position',()=>{
 const {api,ctx,read,ws}=setup();
 read(12000);ctx.RivayaAccounts={owner:'u',session:{user:{id:'u'}}};
 assert.doesNotMatch(api.card(),/Снежные/);
 ws.set('rivaya-active-owner','u');read(30000);
 assert.match(api.card(),/Затерянный/);
 ctx.RivayaAccounts.locked=true;assert.doesNotMatch(api.card(),/Затерянный/);
 ctx.RivayaAccounts.locked=false;read(undefined);assert.doesNotMatch(api.card(),/Затерянный/);
 api.eraseAccount('u');assert.deepEqual([...ws.keys()].sort(),['rivaya-active-owner','rivaya-iskra-start-v1:guest']);
});
