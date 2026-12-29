'use strict';
// In-memory fixtures only. Sign the actual UTF-8 bytes consumed by FriendsVault.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const path=require('node:path');
const W=require(path.join(process.env.RIVAYA_ASSETS||path.join(__dirname,'../app/src/main/assets'),'friends-core.js'));
const day='2026-12-30',now=Date.parse(day+'T15:00:00Z'),prefix='rivaya://walk/';
const minute=60_000,oneDay=86_400_000;

function friend(name,pet){
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const key=publicKey.export({format:'jwk'}).x;
  const sign=async({room,data})=>{
    assert.match(room,/^[0-9a-f]{32}$/);
    assert.match(data,/^[\w-]{1,1024}$/);
    const signature=crypto.sign(null,Buffer.from(data,'ascii'),privateKey).toString('base64url');
    return {key,signature};
  };
  return {key,name,pet,sign};
}
const a=friend('Исмаил',0),b=friend('Адам',2),c=friend('Ясмина 🦊',6);
async function verify({data,key,signature}){
  const pub=crypto.createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:key}});
  return crypto.verify(null,Buffer.from(data,'ascii'),pub,Buffer.from(signature,'base64url'));
}
const room=(days=0,start=day)=>({
  id:'0123456789abcdef'.repeat(2),host:a.key,self:a.key,name:a.name,peers:[],days,start
});
const player=(who,total=null,goal=null,at=day,stamp=now)=>({
  key:who.key,name:who.name,pet:who.pet,total,goal,day:at,stamp
});
const open=(raw,date=day,time=now)=>W.unpack(raw,verify,date,time);
const make=(r,who,p=player(who),invite=false)=>W.link(r,p,invite,who.sign);
const fieldsOf=raw=>JSON.parse(Buffer.from(raw.slice(prefix.length).split('.')[0],'base64url'));
async function envelope(fields,author=a){
  const data=Buffer.from(JSON.stringify(fields)).toString('base64url');
  const {key,signature}=await author.sign({room:room().id,data});
  return prefix+data+'.'+key+'.'+signature;
}

test('one signed invitation can be previewed, declined or accepted without mutating earlier rooms',async()=>{
  const r=room(),p=player(a);
  const url=await make(r,a,p,true);
  assert.deepEqual(fieldsOf(url),[1,'i',r.id,a.key,day,0,a.name,0,day,null,null,now]);
  const item=await open('RIVAYA\nПойдём вместе!\n'+url+'\n');
  const before=[];
  assert.equal(W.inspect(before,item),null);
  assert.equal(item.invite,true);
  assert.deepEqual(item.p,p);
  const [joined]=W.accept(before,item,b.key,b.name);
  assert.deepEqual(before,[]);
  assert.deepEqual(joined,{...r,self:b.key,name:b.name,peers:[p]});
  assert.throws(()=>W.accept([],item,a.key,a.name),/self/);
  assert.throws(()=>W.inspect([joined],item),/duplicate/);
  await assert.rejects(make(joined,b,player(b),true),/invalid/);
});

test('two walkers keep their own targets, replace totals after corrections, and start fresh tomorrow',async()=>{
  const host=room();
  const [other]=W.accept([],await open(await make(host,a,player(a,6480,8000),true)),b.key,b.name);
  const first=await open(await make(other,b,player(b,4200,6000)));
  assert.throws(()=>W.inspect([],first),/invite/);
  const [r]=W.accept([host],first,a.key,a.name);
  const me=player(a,6480,8000);
  assert.deepEqual(W.standings(r,me,day).map(p=>[p.name,p.total,p.goal]),
    [[a.name,6480,8000],[b.name,4200,6000]]);
  const update=await open(await make(other,b,player(b,4000,6000,day,now+1)));
  const [next]=W.accept([r],update,a.key,a.name);
  assert.equal(r.peers[0].total,4200);
  assert.equal(next.peers[0].total,4000);
  assert.throws(()=>W.inspect([next],first),/duplicate/);
  const unknown=await open(await make(other,b,player(b,null,null,day,now+2)));
  const [last]=W.accept([next],unknown,a.key,a.name);
  assert.equal(last.peers[0].total,4000);
  assert.equal(last.peers[0].goal,6000);
  assert.deepEqual(W.standings(last,me,W.plus(day,1)).map(p=>p.total),[null,null]);
  const third=await open(await make({...other,self:c.key},c,player(c,777,2000)));
  assert.throws(()=>W.inspect([last],third),/full/);
});

for(const weeks of [7,30])test(weeks+' days, three independent devices exchange actual signatures and agree on standings',async()=>{
  const owner=room(weeks);
  const invite=await open(await make(owner,a,player(a,8240),true));
  const peer=(f)=>W.accept([],invite,f.key,f.name)[0];
  const rooms=[owner,peer(b),peer(c)];
  const members=[a,b,c];
  const players=members.map((f,i)=>player(f,[9260,8800,9100][i],null,day,now+1));
  const messages=await Promise.all(rooms.map(async(r,i)=>open(await make(r,members[i],players[i]))));
  for(let i=0;i<3;i++){
    let r=rooms[i];
    for(let j=0;j<3;j++){
      if(i===j){assert.throws(()=>W.inspect([r],messages[j]),/self/);continue}
      [r]=W.accept([r],messages[j],members[i].key,members[i].name);
    }
    assert.equal(r.peers.length,2);
    const rows=W.standings(r,players[i],day);
    assert.deepEqual(rows.map(p=>[p.name,p.rank,p.total]),[[a.name,1,9260],[c.name,2,9100],[b.name,3,8800]]);
    assert.deepEqual(W.validateRooms(JSON.parse(JSON.stringify([r]))),[r]);
  }
});

test('rank ties share medals, unknown totals are unranked, and zero is a reading',()=>{
  const r={...room(7),peers:[player(b,4300),player(c,0)]};
  const standings=me=>W.standings(r,me,day).map(p=>[p.total,p.rank]);
  assert.deepEqual(standings(player(a,4300)),[[4300,1],[4300,1],[0,3]]);
  assert.deepEqual(standings(player(a)),[[4300,1],[0,2],[null,null]]);
  assert.equal(r.peers[0].rank,undefined);
});

test('a message contains a single aggregate, never the health timeline or other members',async()=>{
  const r={...room(30),peers:[player(c,1200)]};
  const me={...player(a,4200),dailySteps:{[day]:4200},history:[100,4100],email:'not-for-sharing',account:'private-owner'};
  const raw=await make(r,a,me);
  assert.deepEqual(fieldsOf(raw),[1,'s',r.id,a.key,day,30,a.name,a.pet,day,4200,null,now]);
  assert.deepEqual((await open(raw)).p,player(a,4200));
});

test('day boundaries, leap days, 30 days plus seven days for final reports',()=>{
  const r=room(30,'2026-11-24');
  assert.equal(W.plus('2028-02-28',1),'2028-02-29');
  assert.equal(W.plus(day,2),'2027-01-01');
  assert.equal(W.end(room()),null);
  assert.equal(W.end(room(7)),'2027-01-05');
  assert.equal(W.end(r),'2026-12-23');
  assert.equal(W.running(r,'2026-11-23'),false);
  assert.equal(W.running(r,r.start),true);
  assert.equal(W.running(r,W.end(r)),true);
  assert.equal(W.running(r,day),false);
  assert.equal(W.expired(r,day),false);
  assert.equal(W.expired(r,'2026-12-31'),true);
  const values=Object.fromEntries(Array.from({length:37},(_,i)=>[W.plus(r.start,i),i+1]));
  values['2026-11-23']=9_999;
  assert.equal(W.score(r,day,values),465);
  assert.equal(W.score(r,'2026-12-31',values),null);
  assert.equal(W.score(r,W.plus(r.start,1),values),3);
  assert.equal(W.score(r,'2026-11-23',values),null);
  assert.equal(W.score(room(),day,values),37);
});

test('unknown, denied and invalid readings cannot masquerade as zero or inflate scores',()=>{
  for(const days of [0,7,30]){
    const r=room(days);
    for(const n of [undefined,null,-1,0.5,NaN,'16',Infinity,1_000_001])assert.equal(W.score(r,day,{[day]:n}),null);
    assert.equal(W.score(r,day,null),null);
    assert.equal(W.score(r,day,{}),null);
    assert.equal(W.score(r,day,{[day]:0}),0);
    assert.equal(W.score(r,day,{[day]:10240}),10240);
  }
});

test('rejects mixed links, edited scores, signatures for other messages and a mismatched native signer',async()=>{
  const r=room(),p=player(a,1234,8000),url=await make(r,a,p,true);
  const other=await make(r,a,{...p,total:2500},true);
  const [data,key,signature]=url.slice(prefix.length).split('.');
  for(const invalid of [null,{},'https://example.invalid '+url,url+'\n'+other,url+'?x',url+'#x',url+'/',url+'.x',
      'x'.repeat(4001)+url,url.replace('walk','join'),url.replace(key,b.key),
      prefix+data+'.'+key+'.'+other.split('.')[2],prefix+other.slice(prefix.length).split('.')[0]+'.'+key+'.'+signature]){
    await assert.rejects(open(invalid),/invalid/);
  }
  await assert.rejects(W.link(r,p,true,b.sign),/storage/);
  await assert.rejects(W.link(r,p,true,async()=>({key:a.key,signature:'!'})),/storage/);
  await assert.rejects(W.unpack(url,async()=>false,day,now),/invalid/);
});

test('signature alone cannot authorize invalid dates, names, forged invitations or unsupported room types',async()=>{
  const valid=fieldsOf(await make(room(),a,player(a,1000,8000),true));
  for(const [index,value] of [[0,2],[1,'x'],[2,'../'],[3,b.key],[4,'2026-02-30'],[5,14],
      [6,''],[6,'x'.repeat(29)],[6,'x\ny'],[6,'x\u202e'],[7,7],[7,-1],[8,'2026-12-29'],
      [9,-2],[9,0.2],[9,'5'],[9,1_000_001],[10,null],[10,999],[10,100001],[11,0],[12,'unexpected']]){
    const fields=valid.slice();fields[index]=value;
    await assert.rejects(open(await envelope(fields)),/invalid/);
  }
  await assert.rejects(open(await envelope(valid,b)),/invalid/);
  await assert.rejects(make(room(7),a,player(a,2000,8000)),/invalid/);
  await assert.rejects(make(room(),a,player(a,null,8000)),/invalid/);
});

test('clock skew, old trip links and late competition messages respect their separate windows',async()=>{
  const host=room();
  const walk=await make(host,a,player(a),true);
  await open(walk,W.plus(day,1),now+oneDay);
  await assert.rejects(open(walk,W.plus(day,2),now+2*oneDay),/expired/);
  await open(walk,day,now-10*minute);
  await assert.rejects(open(walk,day,now-10*minute-1),/future/);
  const r=room(7),last=player(a,22_000,null,W.end(r),now+6*oneDay);
  const final=await make(r,a,last),invite=await make(r,a,last,true);
  await open(invite,W.end(r),now+6*oneDay);
  await assert.rejects(open(invite,W.plus(day,7),now+7*oneDay),/expired/);
  await open(final,W.plus(day,13),now+13*oneDay);
  await assert.rejects(open(final,W.plus(day,14),now+14*oneDay),/expired/);
});

test('a signed update cannot silently change room duration, owner, or the local identity',async()=>{
  const r=room(7),other={...r,self:b.key,name:b.name};
  const update=await open(await make(other,b,player(b,1800)));
  assert.throws(()=>W.inspect([{...r,days:30}],update),/invalid/);
  assert.throws(()=>W.inspect([{...r,host:c.key}],update),/invalid/);
  assert.throws(()=>W.inspect([{...r,start:'2026-12-29'}],update),/invalid/);
  assert.throws(()=>W.accept([r],update,c.key,c.name),/storage/);
});

test('storage rejects duplicate members, missing hosts, overfull rooms and repeated IDs',async()=>{
  const r=room(7);
  const rooms=Array.from({length:24},(_,i)=>({...r,id:i.toString(16).padStart(32,'0')}));
  const invite=await open(await make(r,a,player(a),true));
  assert.deepEqual(W.validateRooms(rooms),rooms);
  assert.throws(()=>W.inspect(rooms,invite),/roomlimit/);
  const peers=Array.from({length:19},(_,i)=>player(friend('Игрок '+i,i%7),100));
  const full={...r,peers};
  W.validateRooms([full]);
  const outsider=await open(await make({...r,self:b.key},b,player(b,125)));
  assert.throws(()=>W.inspect([full],outsider),/full/);
  for(const invalid of [null,[r,r],[...rooms,r],[{...r,self:b.key}],[{...r,peers:[player(a)]}],
      [{...r,peers:[player(b),player(b)]}],[{...r,peers:[...peers,player(b)]}],[{...room(),peers:[player(b),player(c)]}]]){
    assert.throws(()=>W.validateRooms(invalid),/storage/);
  }
});
