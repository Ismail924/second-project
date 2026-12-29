'use strict';
// Optional local UI smoke test. Run with Playwright and a Chromium browser installed.
// The shell, app scripts, artwork and styles come from this checkout. Only the iOS
// bridge is simulated. The mock never stores keys or results outside this process.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const assets=path.resolve(__dirname,'../app/src/main/assets');
const seed=fs.readFileSync(path.resolve(__dirname,'../ios/store47/seed.js'),'utf8');
const out=path.resolve(process.env.RIVAYA_UI_SHOTS||'scratch/e2e48');
const origin='http://127.0.0.1:4820/';
const errors=[],shots=[];
const profiles=[
 {name:'Исмаил',pet:0,steps:6480,goal:8000,width:393,height:852},
 {name:'Адам',pet:2,steps:4200,goal:6000,width:375,height:667},
 {name:'Ясмина',pet:1,steps:5740,goal:7500,width:430,height:932}
];

function vault(){
  const keys=new Map();
  let rooms='',writes=0;
  function request(raw){
    const {id,action,scope,room,data,key,signature}=JSON.parse(raw);
    assert.equal(scope,'guest');
    const reply={id,ok:true};
    switch(action){
    case 'read':reply.data=rooms;break;
    case 'write':assert(Buffer.byteLength(data)<=256*1024);rooms=data;writes++;break;
    case 'sign':{
      assert.match(room,/^[0-9a-f]{32}$/);
      if(!keys.has(room))keys.set(room,crypto.generateKeyPairSync('ed25519'));
      const pair=keys.get(room);
      reply.key=pair.publicKey.export({format:'jwk'}).x;
      reply.signature=crypto.sign(null,Buffer.from(data,'ascii'),pair.privateKey).toString('base64url');
      break;
    }
    case 'verify':{
      const publicKey=crypto.createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:key}});
      reply.ok=crypto.verify(null,Buffer.from(data,'ascii'),publicKey,Buffer.from(signature,'base64url'));
      break;
    }
    case 'clear':keys.clear();rooms='';break;
    case 'reset':keys.delete(room);break;
    default:assert.fail('Unexpected vault action '+action);
    }
    return JSON.stringify(reply);
  }
  return {request,rows:()=>JSON.parse(rooms||'[]'),writes:()=>writes};
}

function testBridge(person){
  const key='rivaya-public-v1';
  const state=JSON.parse(localStorage.getItem(key));
  state.profile.name=person.name;
  state.activity.stepGoal=person.goal;
  localStorage.setItem(key,JSON.stringify(state));
  localStorage.setItem('rivaya-companion-v1:guest',String(person.pet));
  window.testSteps=person.steps;
  window.shares=[];
  const health=(requestID,journeyStart)=>setTimeout(()=>{
    const d=new Date(),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    const steps=window.testSteps;
    window.vektorOnNativeSteps?.(steps===null?{requestID,status:'unknown',day:date}:
      {requestID,journeyStart,journeyTotal:steps,status:'granted',day:date,steps,dailySteps:{[date]:steps}});
  },35);
  Object.assign(window.VektorNative,{
    requestStepAccess:health,refreshSteps:health,
    shareText:msg=>window.shares.push(msg),
    friendsVault:raw=>window.mockVault(raw).then(result=>window.rivayaOnFriendsVault(result))
  });
}

async function device(browser,profile){
  const {width,height,name}=profile;
  const context=await browser.newContext({viewport:{width,height},locale:'ru-RU',timezoneId:'Europe/Moscow',
    isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'});
  const page=await context.newPage(),store=vault();
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(name+' '+e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(name+' '+m.text())});
  await context.route('**/*',async route=>{
    const url=route.request().url();
    const relative=url.slice(origin.length);
    if(url===origin+'favicon.ico')return route.fulfill({status:204});
    if(!url.startsWith(origin)||!/^[a-zA-Z0-9._/-]+$/.test(relative)||relative.includes('..')||
       !fs.existsSync(path.join(assets,relative))){
      errors.push(name+' Unexpected resource '+url.slice(0,100));
      return route.abort();
    }
    return route.fulfill({path:path.join(assets,relative)});
  });
  await page.exposeFunction('mockVault',store.request);
  await page.addInitScript({content:seed+'\n;('+testBridge.toString()+')('+JSON.stringify(profile)+');'});
  await page.goto(origin+'index.html');
  await ready(page);
  return {page,store,profile};
}
async function ready(page){
  await page.waitForFunction(()=>window.rivayaStepsStatus?.()==='ready'&&!document.querySelector('#rivayaSplash'));
  await page.locator('[data-fr="walk"]').waitFor();
}
const fr=(p,a)=>p.locator('[data-fr="'+a+'"]');
const visible=async(p,a)=>fr(p,a).waitFor();
async function tap(p,a){
  const button=fr(p,a);
  await button.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await button.tap();
}
async function shot(p,file){
  await p.waitForFunction(()=>Array.from(document.querySelectorAll('.fr-art,.fr-avatar')).every(el=>el.complete&&el.naturalWidth));
  await p.evaluate(()=>scrollTo(0,0));
  const escapes=await p.evaluate(()=>Array.from(document.querySelectorAll('.fr-screen,.fr-panel,.fr-btn,.fr-entry,.fr-person,.fr-copy b,.fr-copy strong'))
    .filter(el=>el.getBoundingClientRect().right>innerWidth+1||el.getBoundingClientRect().left< -1)
    .map(el=>el.className));
  assert.deepEqual(escapes,[],file+' horizontal overflow '+escapes);
  await p.screenshot({path:path.join(out,file+'.png'),animations:'disabled'});
  shots.push(file);
}
async function create(d,n){
  const p=d.page;
  await tap(p,n?'race':'walk');
  await p.locator('.fr-screen').waitFor();
  if(n){
    if(await p.locator('.fr-rows').count())await tap(p,'list');
    await p.locator('[data-fr="days"][data-n="'+n+'"]').tap();
    assert.equal(await p.locator('[data-fr="days"][aria-pressed="true"]').getAttribute('data-n'),String(n));
  }
  await visible(p,'new');
  await shot(p,n?'race-'+n:'walk-start');
  await tap(p,'new');
  assert.equal(await p.locator('[data-fr-name]').inputValue(),d.profile.name);
  await tap(p,'create');
  await visible(p,'invite');
  assert.equal(d.store.rows()[0].days,n);
  assert.equal(await p.locator('.fr-rows .fr-person').count(),1);
}
async function share(d,a){
  const p=d.page;
  const before=await p.evaluate(()=>shares.length);
  await tap(p,a);
  const link=await p.locator('[data-fr-output]').inputValue();
  assert.match(link,/^rivaya:\/\/walk\/[\w-]+\.[\w-]{43}\.[\w-]{86}$/);
  if(!shots.includes('link'))await shot(p,'link');
  assert.equal(await p.evaluate(()=>shares.length),before,'sharing must require confirmation');
  await tap(p,'send');
  const message=await p.evaluate(()=>shares.at(-1));
  assert(message.includes(link));
  assert.equal(await p.evaluate(()=>shares.length),before+1);
  await tap(p,'cancel');
  return {link,message};
}
async function paste(d,raw){
  const p=d.page;
  await tap(p,'paste');
  await p.locator('[data-fr-link]').fill(raw);
  await tap(p,'parse');
}
async function receive(d,sent,{manual=false,joining=false}={}){
  const {page:p,store}=d,initial=store.writes();
  if(manual)await paste(d,sent.message);
  else await p.evaluate(link=>window.rivayaOnWalk(link),sent.link);
  await visible(p,'accept');
  assert.equal(await p.locator('[data-fr-name]').count(),Number(joining));
  if(!shots.includes('accept-'+joining))await shot(p,'accept-'+joining);
  assert.equal(store.writes(),initial,'preview must not save');
  await tap(p,'accept');
  await visible(p,'result');
  assert.equal(store.writes(),initial+1);
}
async function replay(d,sent){
  const {page:p,store}=d,initial=store.writes();
  await p.evaluate(link=>window.rivayaOnWalk(link),sent.link);
  await p.locator('#toast.show').filter({hasText:'уже учтён'}).waitFor();
  assert.equal(store.writes(),initial);
  assert.equal(await fr(p,'accept').count(),0);
}
async function rows(d){
  return d.page.locator('.fr-rows .fr-person').evaluateAll(items=>items.map(row=>[
    row.querySelector('strong').textContent,row.querySelector('b').textContent.replace(/\s/g,''),
    row.querySelector('.fr-place')?.textContent??''
  ]));
}
async function walk(a,b){
  await shot(a.page,'today');
  await create(a,0);
  await shot(a.page,'walk-invite');
  const invitation=await share(a,'invite');
  await tap(b.page,'walk');
  await receive(b,invitation,{manual:true,joining:true});
  await shot(b.page,'walk-guest-se');
  const reply=await share(b,'result');
  await receive(a,reply);
  await shot(a.page,'walk-joined');
  assert.deepEqual(await rows(a),[['Исмаил','6480из8000',''],['Адам','4200из6000','']]);
  assert.equal(await a.page.locator('.fr-progress b').innerText(),'75%');
  assert.equal(await fr(a.page,'invite').count(),0);
  await replay(a,reply);
  assert.equal(a.store.rows()[0].peers.length,1);
  await b.page.evaluate(()=>{window.testSteps=9100;window.rivayaHealthForeground()});
  await b.page.waitForFunction(()=>state.activity.steps===9100);
  const newer=await share(b,'result');
  await receive(a,newer,{manual:true});
  assert.equal((await rows(a))[1][1],'9100из6000');
  assert.equal(await a.page.locator('.fr-progress b').innerText(),'90%');
  assert.equal(a.store.rows()[0].peers.length,1);
  await replay(a,reply);
  assert.deepEqual(await a.page.evaluate(()=>window.__errors),[]);
  await a.page.reload();
  await ready(a.page);
  await tap(a.page,'walk');
  await visible(a.page,'result');
  assert.equal((await rows(a))[1][1],'9100из6000');
  await Promise.all([a,b].map(d=>tap(d.page,'exit')));
  console.log('PASS walk invite, full pasted message, confirmation, direct result link, replay, refresh, cap and restart');
}
async function race(a,b,c,days){
  await create(a,days);
  const invitation=await share(a,'invite');
  await Promise.all([b,c].map(d=>receive(d,invitation,{joining:true})));
  const players=[a,b,c];
  const reports=await Promise.all(players.map(d=>share(d,'result')));
  for(let i=0;i<players.length;i++){
    const player=players[i];
    for(let j=0;j<players.length;j++)if(i!==j)await receive(player,reports[j]);
    assert.deepEqual(await rows(player),[['Адам','9100','1'],['Исмаил','6480','2'],['Ясмина','5740','3']]);
    assert.equal(player.store.rows()[0].peers.length,2);
    await shot(player.page,'standings-'+days+'-'+player.profile.width);
    await replay(player,reports[(i+1)%3]);
    assert.equal(player.store.rows()[0].peers.length,2);
    await tap(player.page,'exit');
  }
  console.log('PASS '+days+'-day challenge, identical leaderboards on all three devices and no repeat results');
}
async function unavailable(d){
  const {page:p,store}=d;
  const count=store.writes();
  await p.evaluate(()=>{window.testSteps=null;window.rivayaHealthForeground()});
  await p.waitForFunction(()=>window.rivayaStepsStatus()==='unknown');
  await tap(p,'walk');
  await p.locator('.fr-rows').waitFor();
  assert.equal((await rows(d))[0][1],'—');
  assert.equal(await fr(p,'result').count(),0);
  assert.equal(await p.locator('.fr-progress').count(),0);
  assert.equal(store.writes(),count);
  await shot(p,'walk-no-access');
  await tap(p,'exit');
  console.log('PASS denied access neither sends a score nor displays a false zero');
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const executablePath=process.env.CHROMIUM_PATH||(fs.existsSync('/usr/lib/chromium/chromium')?'/usr/bin/chromium':undefined);
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const [a,b,c]=await Promise.all(profiles.map(profile=>device(browser,profile)));
    await walk(a,b);
    await race(a,b,c,7);
    await race(a,b,c,30);
    await unavailable(a);
    for(const d of [a,b,c])errors.push(...await d.page.evaluate(()=>window.__errors));
    assert.deepEqual(errors,[]);
    console.log('PASS no JavaScript errors or unexpected network requests. '+shots.length+' screenshots saved to '+out);
  }catch(error){
    console.error(errors);
    for(const [i,p] of browser.contexts().flatMap(c=>c.pages()).entries()){
      console.error(i,await p.locator('body').innerText().then(s=>s.slice(0,800)).catch(()=>'-'));
      await p.screenshot({path:path.join(out,'failure-'+i+'.png')}).catch(()=>{});
    }
    throw error;
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
