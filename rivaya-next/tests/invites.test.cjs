'use strict';
// Run with node --test rivaya-next/tests/invites.test.cjs. No calls to the live service.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assets=path.resolve(process.env.RIVAYA_ASSETS||path.join(__dirname,'../app/src/main/assets'));
const {invitationCode,invitationLink,linkCode}=require(path.join(assets,'shared-service.js'));
const token='9fA2'.repeat(16).toLowerCase(),other='cd'.repeat(32),url='rivaya://join/'+token;
const fixture={id:'goal01',title:'Private shared goal',members:[{user_id:'owner',name:'Name'}],steps:[],activity:[],owner_id:'owner'};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function env({signedIn=true,ru=true,failInit=false,joinFailure=false,failDelete=false}={}){
 const calls=[],transfers=[],copies=[],erased=[],events={},observers=[],win=[];
 const register=(kind,f)=>{events[kind]=f};
 let finish,boot=new Promise((resolve,reject)=>{finish=()=>failInit?reject(Error('locked')):resolve()});
 const options={};
 class Accounts {
   constructor(opts){
    Object.assign(options,opts);
    this.owner=signedIn?'owner':'';
    this.transport={request:async (owner,where,{operation,args})=>{
      assert.equal(where,'rpc/rivaya_shared');
      calls.push({owner,operation,args:JSON.parse(JSON.stringify(args))});
      if(operation==='list')return [fixture];
      if(operation==='invite')return {token};
      if(operation==='join'){
        if(joinFailure)throw Object.assign(Error('no'),{code:'request_rejected'});
        return {id:fixture.id};
      }
      throw Error('unexpected RPC '+operation);
    }};
    this.vault={clear:async()=>{}};
   }
   init(){return boot}
   async sync(){}
   async login(){this.owner='guest2'}
   async logout(){this.owner=''}
   async deleteAccount(){if(failDelete)throw Error('rejected');this.owner=''}
   get active(){return !!this.owner}
  }
 let editing=false;
 const context={
  state:{profile:{name:'FirstName'}}, currentView:'today', esc:s=>String(s||'').replace(/</g,'&lt;').replace(/>/g,'&gt;'),captureSyncDraft(){},
  localStorage:{setItem(){throw Error('unexpected persistence')}},RIVAYA_BACKEND:{enabled:true,appleEnabled:false},
  RivayaSyncTransport:{Transport:class{}},RivayaAccountsModule:{Accounts},
  RivayaNextUI:{extensions:{},getDraft:()=>editing,t:(a,b)=>ru?a:b},
  RivayaJourney:{eraseAccount:owner=>erased.push(['journey',owner])},rivayaEraseHealthOwner:owner=>erased.push(['health',owner]),
  VektorNative:{shareText:text=>transfers.push(text)},navigator:{clipboard:{writeText:async text=>{copies.push(text)}}},
  toast:text=>win.push(text),scrollTo(){},setInterval(){},addEventListener:register,
  MutationObserver:class {constructor(cb){this.cb=cb}observe(){observers.push(this.cb)}disconnect(){}},
  document:{getElementById:()=>({}),addEventListener:register,visibilityState:'visible'},
  render(){const u=context.RivayaAccountUI;context.html=(u?.isLocked()?u.lockedView():context.RivayaNextUI.extensions[context.currentView]?.())||''}
 };
 context.window=context;
 vm.createContext(context);
 for(const f of ['shared-service.js','account-ui.js'])vm.runInContext(fs.readFileSync(path.join(assets,f),'utf8'),context,{filename:f});
 return {context,calls,transfers,copies,erased,win,
  init:async()=>{finish();await flush()},
  edit:value=>{editing=value;for(const cb of observers)cb()},
  receive:value=>context.rivayaOnInvite(value),
  press:(name,dataset={})=>context.RivayaAccountUI.action('account-'+name,{dataset}),
  field:(name,value)=>events.input({target:{value,dataset:{accountField:name}}}),
  submit:(id='shared-form')=>events.submit({target:{id},preventDefault(){}}),
  get html(){return context.html}};
}
test('accepts raw code, canonical deep link and copied messages with the same fallback code',()=>{
 assert.equal(invitationLink(token.toUpperCase()),url);
 assert.equal(linkCode(url.toUpperCase()),token);
 for(const item of [token,'  '+url+'  ','RIVAYA\n'+url+'\n\nКод\n'+token,'Код: '+token,token.toUpperCase()])assert.equal(invitationCode(item),token);
});
test('rejects invalid URLs, nonhex codes, mixed invitations and messages longer than the app limit',()=>{
 for(const bad of [url+'?next=abc',url+'#fragment',url+'/',url+'/x',url+'1','rivaya://join/'+token.slice(1),'rivaya://evil/'+token,'https://domain.invalid/'+token,'rivaya://x@join/'+token,'rivaya://join/%41'+token.slice(2),'rivaya://join/'+other+'\n'+token,'0'.repeat(63)+'x','x '.repeat(1300)+token,0,null,{}])assert.throws(()=>invitationCode(bad),/invalid_invite/);
 for(const bad of [url+'\n',token,'',url+'?',url.replace('join','JOINOTHER')])assert.throws(()=>linkCode(bad),/invalid_invite/);
});
test('owner uses real invite RPC once, shares only a link plus private fallback, copies both and can return',async()=>{
 const e=env();await e.init();
 await e.press('shared');await e.press('open-shared',{id:fixture.id});await e.press('invite');
 assert.match(e.html,/Скопировать ссылку/);assert.ok(e.html.includes(url));
 assert.deepEqual(e.calls.map(c=>c.operation),['list','invite']);assert.deepEqual(e.calls[1].args,{goal_id:fixture.id});
 await e.press('share-invite');assert.equal(e.transfers.length,1);const text=e.transfers[0];
 assert.ok(text.includes(url));assert.equal(invitationCode(text),token);
 assert.ok(!text.includes(fixture.title)&&!text.includes(fixture.id)&&!text.includes('FirstName'));
 await e.press('copy-link');await e.press('copy-invite');assert.deepEqual(e.copies,[url,token]);
 await e.press('open-shared',{id:fixture.id});assert.ok(!e.html.includes(token));
 await e.press('share-invite');assert.equal(e.transfers.length,1);
});
test('cold start queues an incoming invitation until account restoration, never auto-joins',async()=>{
 const e=env();e.receive(url);assert.equal(e.context.currentView,'today');await e.init();
 assert.equal(e.context.currentView,'shared');assert.match(e.html,/Подтверди участие/);
 assert.ok(!e.html.includes(token));assert.deepEqual(e.calls,[]);
 e.receive(url);assert.deepEqual(e.calls,[]);e.field('name','Друг');
 await e.submit();assert.deepEqual(e.calls,[{owner:'owner',operation:'join',args:{token,name:'Друг'}},{owner:'owner',operation:'list',args:{}}]);
 assert.ok(e.html.includes(fixture.title));assert.ok(!e.html.includes(token));
});
test('guest receives a login prompt, must confirm after login, can cancel without consuming any invite',async()=>{
 const e=env({signedIn:false,ru:false});await e.init();e.receive(url);assert.equal(e.context.currentView,'account');assert.match(e.html,/You have a shared goal invitation/);
 assert.ok(!e.html.includes(token));await e.submit('account-form');assert.equal(e.context.currentView,'shared');
 assert.match(e.html,/Join goal/);assert.equal(e.calls.length,0);await e.press('shared');assert.deepEqual(e.calls.map(c=>c.operation),['list']);
});
test('manual join accepts copied message and maps a rejected invitation to localized error',async()=>{
 const e=env({joinFailure:true});await e.init();await e.press('join');assert.match(e.html,/textarea[^>]+data-account-field="token"/);
 e.field('token','RIVAYA\n'+url+'\nCode\n'+token);await e.submit();assert.equal(e.calls[0].args.token,token);
 assert.match(e.html,/Приглашение не подошло/);
});
test('in-flight personal edits are preserved, malformed links are ignored',async()=>{
 const e=env();await e.init();e.receive(url+'?query');assert.equal(e.context.currentView,'today');e.edit(true);e.receive(url);assert.equal(e.context.currentView,'today');e.edit(false);
 assert.match(e.html,/Подтверди участие/);assert.equal(e.calls.length,0);
});
test('removes only the deleted account’s journey and health after confirmed success, never on logout or errors',async()=>{
 const e=env();await e.init();await e.press('delete');e.field('confirm','DELETE');await e.press('delete-confirm');assert.deepEqual(e.erased,[['journey','owner'],['health','owner']]);
 const f=env({failDelete:true});await f.init();await f.press('delete');f.field('confirm','DELETE');await f.press('delete-confirm');assert.deepEqual(f.erased,[]);await f.press('logout');assert.deepEqual(f.erased,[]);
});
