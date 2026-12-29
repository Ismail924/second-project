/* Local, invitation-only walking groups. Links carry one signed snapshot, never a HealthKit timeline.
 * The signature binds updates to the same installation, not to an independently verified person. */
(function(root){
  'use strict';
  const prefix='rivaya://walk/';
  const fail=(condition,code='invalid')=>{if(!condition)throw Error(code)};
  const nameOK=n=>typeof n==='string'&&n===n.trim()&&n.length>0&&n.length<=28&&!/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(n);
  const isKey=k=>typeof k==='string'&&/^[\w-]{43}$/.test(k);
  const validDay=k=>typeof k==='string'&&/^20\d\d-\d\d-\d\d$/.test(k)&&Number.isFinite(Date.parse(k))&&new Date(k).toISOString().slice(0,10)===k;
  const plus=(key,n)=>new Date(Date.parse(key)+n*86400000).toISOString().slice(0,10);
  const end=r=>r.days?plus(r.start,r.days-1):null;
  const expired=(r,day)=>r.days!==0&&day>plus(end(r),7);
  const running=(r,day)=>day>=r.start&&(!r.days||day<=end(r));
  const identical=(a,b)=>a.id===b.id&&a.host===b.host&&a.start===b.start&&a.days===b.days;
  const encode=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
  const decode=s=>new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)));
  const num=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
  function roomValid(r){
    return r&&typeof r.id==='string'&&/^[a-f0-9]{32}$/.test(r.id)&&isKey(r.host)&&validDay(r.start)&&[0,7,30].includes(r.days)
  }
  function isPlayer(p,r){
    return p&&isKey(p.key)&&nameOK(p.name)&&num(p.pet,0,6)&&num(p.stamp,1,Number.MAX_SAFE_INTEGER)
      &&validDay(p.day)&&p.day>=r.start&&(!r.days||p.day<=end(r))
      &&(p.total===null||num(p.total,0,Math.max(1,r.days)*1000000))
      &&(r.days||p.total==null?p.goal===null:num(p.goal,1000,100000));
  }
  // An absent reading is never treated as walking zero steps.
  function score(r,day,values){
    if(!values||day<r.start||expired(r,day))return null;
    if(!r.days)return num(values[day],0,1000000)?values[day]:null;
    let n=0,samples=0;
    for(let i=0;i<r.days;i++){
      const k=plus(r.start,i);
      if(k>day)break;
      if(values[k]==null)continue;
      if(!num(values[k],0,1000000))return null;
      samples++;n+=values[k];
    }
    return samples?n:null;
  }
  function standings(r,me,day){
    const rows=[me,...r.peers].map(p=>({...p,total:r.days||p.day===day?p.total:null}));
    if(!r.days)return rows;
    rows.sort((a,b)=>(b.total??-1)-(a.total??-1)||a.key.localeCompare(b.key));
    rows.forEach((v,i)=>{v.rank=v.total==null?null:i>0&&v.total===rows[i-1].total?rows[i-1].rank:i+1});
    return rows;
  }
  function validateRooms(rooms){
    fail(Array.isArray(rooms)&&rooms.length<=24,'storage');
    const seen=new Set();
    for(const r of rooms){
      fail(roomValid(r)&&!seen.has(r.id)&&isKey(r.self)&&nameOK(r.name)&&Array.isArray(r.peers)&&r.peers.length<=(r.days?19:1),'storage');
      if(r.receipt)fail(r.days&&isPlayer(r.receipt,r)&&r.receipt.key===r.self,'storage');
      seen.add(r.id);
      const members=new Set([r.self]);
      for(const p of r.peers){fail(isPlayer(p,r)&&!members.has(p.key),'storage');members.add(p.key)}
      fail(members.has(r.host),'storage');
    }
    return rooms;
  }
  function pack(r,p,invite){
    fail(roomValid(r)&&isPlayer(p,r)&&p.key===r.self&&(!invite||r.self===r.host));
    return encode(JSON.stringify([1,invite?'i':'s',r.id,r.host,r.start,r.days,p.name,p.pet,p.day,p.total,p.goal,p.stamp]));
  }
  async function link(r,p,invite,sign){
    const data=pack(r,p,invite);
    const {key,signature}=await sign({room:r.id,data});
    fail(key===r.self&&/^[\w-]{86}$/.test(signature),'storage');
    return prefix+data+'.'+key+'.'+signature;
  }
  async function unpack(raw,verify,day,now){
    fail(typeof raw==='string'&&raw.length<=4000);
    const match=raw.trim().split(/\s+/).filter(v=>v.includes('://'));
    fail(match.length===1&&match[0].startsWith(prefix));
    const bits=match[0].slice(prefix.length).split('.');
    const [data,key,signature]=bits;
    fail(bits.length===3&&/^[\w-]{1,1024}$/.test(data)&&isKey(key)&&/^[\w-]{86}$/.test(signature));
    fail(await verify({data,key,signature}),'invalid');
    const fields=JSON.parse(decode(data));
    fail(Array.isArray(fields)&&fields.length===12&&encode(JSON.stringify(fields))===data);
    const [version,type,id,host,start,days,name,pet,date,total,goal,stamp]=fields;
    const r={id,host,start,days},p={key,name,pet,day:date,total,goal,stamp};
    fail(version===1&&['i','s'].includes(type)&&roomValid(r)&&isPlayer(p,r));
    fail(type!=='i'||host===key);
    fail(stamp<=now+600000&&date<=plus(day,1)&&start<=plus(day,1),'future');
    fail(!expired(r,day)&&(!days||type!=='i'||day<=end(r)),'expired');
    fail(days||date>=plus(day,-1),'expired');
    return {r,p,invite:type==='i'};
  }
  function inspect(rooms,item){
    const {r,p,invite}=item, existing=rooms.find(g=>g.id===r.id);
    if(!existing){
      fail(invite&&p.key===r.host,'invite');
      fail(rooms.length<24,'roomlimit');
      return null;
    }
    fail(identical(r,existing));
    fail(p.key!==existing.self,'self');
    const peer=existing.peers.find(m=>m.key===p.key);
    if(peer)fail(p.stamp>peer.stamp&&p.day>=peer.day,'duplicate');
    else fail(existing.peers.length<(r.days?19:1),'full');
    return existing;
  }
  function accept(rooms,item,self,name){
    const old=inspect(rooms,item),{r,p}=item;
    fail(self!==p.key,'self');
    const next=old?{...old}:{...r,self,name,peers:[]};
    fail(next.self===self,'storage');
    // Replacing a whole snapshot, rather than adding deltas, permits Health app corrections.
    const prev=next.peers.find(m=>m.key===p.key);
    const value=prev&&(r.days||prev.day===p.day)&&p.total==null?{...p,total:prev.total,goal:prev.goal}:p;
    next.peers=[...next.peers.filter(m=>m.key!==p.key),value];
    return validateRooms([next,...rooms.filter(g=>g.id!==r.id)]);
  }
  const api={score,end,expired,running,plus,standings,validateRooms,link,unpack,inspect,accept,encode,nameOK};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.RivayaWalk=api;
})(typeof globalThis==='undefined'?window:globalThis);
