#!/usr/bin/env node
'use strict';
// RIVAYA 4.7.0. No review or version writes, no changes to published metadata.
// node upload-media-47.cjs manifest DIR > DIR/manifest.json
// node upload-media-47.cjs apply|verify DIR DRAFT_ID SHA256_OF_MANIFEST
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');
const app='6823716293',version='4.7.0';
const hash=(method,b)=>createHash(method).update(b).digest('hex');
const guard=(ok,msg)=>{if(!ok)throw Error(msg)};
const id=x=>{guard(typeof x==='string' && /^[a-zA-Z0-9._-]{1,160}$/.test(x) && !x.startsWith('.'),'Invalid resource identifier');return x};
const pick=(arr,pred,label)=>{const a=arr.filter(pred);guard(a.length===1,'Missing or ambiguous '+label);return a[0]};
const status=x=>x.attributes.appVersionState||x.attributes.appStoreState;
const specs=[
  {key:'video',type:'IPHONE_67',field:'previewType',set:'appPreviewSet',item:'appPreview'},
  ...['67','61'].map(key=>({key,type:'APP_IPHONE_'+key,field:'screenshotDisplayType',set:'appScreenshotSet',item:'appScreenshot'}))
];

function probe(file){
  return JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file','-show_streams','-show_format','-of','json',file],
    {timeout:30000,env:{PATH:process.env.PATH},stdio:['ignore','pipe','ignore']}));
}
function validateVideo(file){
  const info=probe(file);
  const v=pick(info.streams,s=>s.codec_type==='video','video stream');
  const a=pick(info.streams,s=>s.codec_type==='audio','audio stream');
  const [num,den]=v.avg_frame_rate.split('/').map(Number);
  guard(info.streams.length===2 && info.format.format_name.includes('mp4') && +info.format.duration>=15 && +info.format.duration<=30,'Preview must be 15–30 seconds');
  guard(v.width===886 && v.height===1920 && v.codec_name==='h264' && v.pix_fmt==='yuv420p' && v.level<=40 &&
    ['progressive','unknown'].includes(v.field_order) && num/den>0 && num/den<=30 && !v.side_data_list?.some(x=>x.rotation),'Wrong H.264 preview settings');
  guard(a.codec_name==='aac' && a.channels===2 && [44100,48000].includes(+a.sample_rate),'Expected AAC stereo audio');
}
function prepare(directory){
  const root=fs.realpathSync(directory);
  const local=file=>{
    const f=path.join(root,file);
    guard(fs.realpathSync(f)===f && fs.statSync(f).isFile(),'Invalid file '+file);
    return f;
  };
  const names=k=>fs.readdirSync(path.join(root,k)).filter(x=>!x.startsWith('.')).sort();
  const order=names('67');
  guard(order.length>=1 && order.length<=6 && JSON.stringify(order)===JSON.stringify(names('61')),'Both screenshot sets must have the same 1–6 files');
  order.forEach((s,i)=>guard(new RegExp('^0'+(i+1)+'[_-][a-zA-Z0-9_-]{1,48}\\.(png|jpe?g)$').test(s),'Use ordered PNG/JPEG files like 01_Today.jpg'));
  const all=[];
  for(const s of specs){
    const files=s.key==='video'?['preview.mp4']:order.map(name=>s.key+'/'+name);
    for(const file of files){
      const f=local(file), size=fs.statSync(f).size;
      guard(size>32 && size<=(s.key==='video'?500e6:10e6),'File outside supported size: '+file);
      const data=fs.readFileSync(f);
      if(s.key==='video')validateVideo(f);
      else {
        const [w,h]=s.key==='67'?[1320,2868]:[1179,2556];
        if(file.endsWith('.png')){
          guard(data.subarray(0,8).toString('hex')==='89504e470d0a1a0a' && data.readUInt32BE(16)===w && data.readUInt32BE(20)===h &&
            data[24]===8 && data[25]===2,'Expected 8-bit opaque RGB PNG '+w+'x'+h+' for '+file);
        }else{
          const info=probe(f),stream=info.streams[0];
          guard(data.readUInt16BE(0)===0xffd8 && data.readUInt16BE(size-2)===0xffd9 && info.streams.length===1 &&
            stream.codec_name==='mjpeg' && stream.width===w && stream.height===h &&
            /^yuvj?(420|422|444)p$/.test(stream.pix_fmt) && !stream.side_data_list?.some(x=>x.rotation),
            'Expected opaque JPEG '+w+'x'+h+' for '+file);
        }
      }
      const sha256=hash('sha256',data);
      all.push({group:s.key,file,size,sha256,remote:'rv470_'+s.key+'_'+sha256.slice(0,12)+'_'+path.basename(file)});
    }
  }
  return {app,version,locale:'ru',all};
}
function load(directory,expected){
  const raw=fs.readFileSync(path.join(directory,'manifest.json'));
  guard(/^[0-9a-f]{64}$/.test(expected||'') && hash('sha256',raw)===expected,'Unapproved media manifest');
  const m=prepare(directory);
  guard(JSON.stringify(m)===JSON.stringify(JSON.parse(raw)),'Media files changed');
  return m.all.map(x=>{
    const data=fs.readFileSync(path.join(directory,x.file));
    guard(hash('sha256',data)===x.sha256,'Asset changed');
    return {...x,data,md5:hash('md5',data)};
  });
}
function chunks(ops,buf){
  guard(Array.isArray(ops)&&ops.length>0,'Missing upload operations');
  let off=0;
  const parts=ops.slice().sort((x,y)=>x.offset-y.offset).map(o=>{
    const url=new URL(o.url);
    guard(url.protocol==='https:' && !url.username && !url.password && !url.port &&
      /(^|\.)(apple\.com|apple-cloudkit\.com|icloud\.com|mzstatic\.com)$/.test(url.hostname),'Unrecognized Apple upload destination');
    guard(o.method==='PUT' && o.offset===off && Number.isSafeInteger(o.length) && o.length>0,'Invalid upload ranges');
    off+=o.length;
    const headers=new Headers();
    for(const h of o.requestHeaders||[]){
      guard(!/^(authorization|proxy-authorization|cookie|host|connection|transfer-encoding)$/i.test(h.name),'Unexpected header in upload operation');
      headers.set(h.name,h.value);
    }
    return {url,method:'PUT',headers,body:buf.subarray(o.offset,off)};
  });
  guard(off===buf.length,'Incomplete upload operations');
  return parts;
}
async function transfer(ops,buf,send=fetch){
  for(const {url,...options} of chunks(ops,buf)){
    for(let i=0;i<3;i++){
      let response;
      try {
        response=await send(url,{...options,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(100000)});
        await response.body?.cancel();
      } catch{}
      if(response?.ok)break;
      guard(i<2 && (!response || response.status>=500 || response.status===429),'Apple media transfer failed '+(response?.status||'network error'));
      await sleep(2000*(i+1));
    }
  }
}
function state(x){
  const a=x.attributes;
  const phase=a.videoDeliveryState?.state||a.assetDeliveryState?.state;
  const still=a.previewFrameImage?.state;
  const poster=typeof still==='string'?still:still?.state;
  guard(![phase,poster].includes('FAILED'),'Apple media processing failed: '+a.fileName);
  return phase==='COMPLETE' && poster && poster!=='COMPLETE'? 'PROCESSING' : phase;
}
function matches(x,f){
  const a=x.attributes;
  return a.fileName===f.remote && +a.fileSize===f.size &&
    (!a.sourceFileChecksum || a.sourceFileChecksum.toLowerCase()===f.md5 ||
      a.sourceFileChecksum===Buffer.from(f.md5,'hex').toString('base64'));
}
async function sync({api,mode,draft,assets,put=transfer,delay=15000,minutes=45}){
  const write=mode==='apply';
  guard(write || mode==='verify','Unsupported media mode');
  id(draft);
  const list=async url=>{
    const response=await api(url+'?limit=100');
    guard(Array.isArray(response.data)&&!response.links?.next,'Ambiguous inventory');
    return response.data;
  };
  const appResource=(await api('/v1/apps/'+app)).data;
  guard(appResource.id===app && appResource.attributes.bundleId==='app.rivaya.smart01','Wrong app');
  const versions=await list('/v1/apps/'+app+'/appStoreVersions');
  const v=pick(versions,x=>x.attributes.platform==='IOS'&&x.attributes.versionString===version,'target version');
  const pub=pick(versions,x=>x.attributes.platform==='IOS'&&x.attributes.versionString==='4.6.0'&&['READY_FOR_DISTRIBUTION','READY_FOR_SALE'].includes(status(x)),'public 4.6.0');
  guard(v.id===draft && status(v)==='PREPARE_FOR_SUBMISSION' && v.id!==pub.id,'Draft not editable');
  async function editable(){
    const x=(await api('/v1/appStoreVersions/'+draft)).data;
    guard(x.id===draft && x.attributes.platform==='IOS' && x.attributes.versionString===version &&
      status(x)==='PREPARE_FOR_SUBMISSION','Draft changed');
  }
  const russian=async owner=>id(pick(await list('/v1/appStoreVersions/'+id(owner)+'/appStoreVersionLocalizations'),
    x=>x.attributes.locale==='ru','Russian localization').id);
  const ru=await russian(draft), old=await russian(pub.id);
  guard(ru!==old,'Shared localization');
  const sets=(loc,s)=>list('/v1/appStoreVersionLocalizations/'+loc+'/'+s.set+'s');
  const link=(s,sid)=>'/v1/'+s.set+'s/'+id(sid)+'/'+s.item+'s';
  const single=(s,rid)=>'/v1/'+s.item+'s/'+id(rid);
  const groups=[];
  for(const s of specs){
    const current=(await sets(ru,s)).filter(o=>o.attributes[s.field]===s.type);
    const previous=(await sets(old,s)).filter(o=>o.attributes[s.field]===s.type);
    guard(current.length<=1 && previous.length<=1,'Duplicate media set');
    const target=assets.filter(a=>a.group===s.key);
    guard(target.length>0,'Missing approved assets');
    const published=previous.length?await list(link(s,previous[0].id)):[];
    const c=current[0];
    const items=c?await list(link(s,c.id)):[];
    guard(!c || c.id!==previous[0]?.id,'Shared media set');
    const obsolete=[];
    for(const x of items){
      guard(!published.some(y=>y.id===x.id),'Shared media asset');
      const f=target.find(a=>a.remote===x.attributes.fileName);
      if(f){
        guard(matches(x,f)&&items.filter(y=>y.attributes.fileName===f.remote).length===1,'Unexpected item with matching name');
        state(x);continue;
      }
      const a=x.attributes;
      guard(s.key!=='video' && state(x)==='COMPLETE' && published.some(y=>{
        const b=y.attributes;
        return b.fileName===a.fileName && +b.fileSize===+a.fileSize && a.sourceFileChecksum && b.sourceFileChecksum===a.sourceFileChecksum;
      }),'Unexpected draft media, preserving it');
      obsolete.push(x.id);
    }
    guard(obsolete.length+target.length<=(s.key==='video'?3:10),'Insufficient free slots for non-destructive staging');
    if(!write)guard(c&&obsolete.length===0,'Media not ready');
    groups.push({s,sid:c?.id,items,target,obsolete});
  }
  const pending=[];
  for(const g of groups){
    const {s,target,items}=g;
    if(!g.sid){
      await editable();
      const c=(await api('/v1/'+s.set+'s','POST',{data:{type:s.set+'s',attributes:{[s.field]:s.type},
        relationships:{appStoreVersionLocalization:{data:{type:'appStoreVersionLocalizations',id:ru}}}}})).data;
      guard(c.attributes[s.field]===s.type,'Unexpected created set');
      g.sid=id(c.id);
    }
    for(const f of target){
      let x=items.find(a=>a.attributes.fileName===f.remote);
      if(!x){
        guard(write,'Missing '+f.file);
        await editable();
        const rec={data:{type:s.item+'s',attributes:{fileName:f.remote,fileSize:f.size,...(s.key==='video'?{mimeType:'video/mp4'}:{})},
          relationships:{[s.set]:{data:{type:s.set+'s',id:g.sid}}}}};
        x=(await api('/v1/'+s.item+'s','POST',rec)).data;
        guard(matches(x,f),'Unexpected upload reservation');
      }else if(state(x)==='AWAITING_UPLOAD'&&write)x=(await api(single(s,x.id))).data;
      if(write && (state(x)==='AWAITING_UPLOAD'||(!state(x)&&x.attributes.uploadOperations?.length))){
        guard(matches(x,f),'Reservation changed');
        await put(x.attributes.uploadOperations,f.data);
        await editable();
        await api(single(s,x.id),'PATCH',{data:{type:s.item+'s',id:x.id,attributes:{uploaded:true,sourceFileChecksum:f.md5}}});
        console.log('Uploaded '+f.file);
      }
      pending.push({s,f,xid:id(x.id)});
    }
  }
  const until=Date.now()+minutes*60000;
  while(pending.length){
    for(let i=pending.length-1;i>=0;i--){
      const {xid,s,f}=pending[i];
      const rec=(await api(single(s,xid))).data;
      guard(rec.id===xid && matches(rec,f),'Asset bytes or name changed');
      if(state(rec)==='COMPLETE'){
        console.log('Apple verified '+f.file+' COMPLETE');
        pending.splice(i,1);
      }
    }
    if(!pending.length)break;
    guard(write&&Date.now()<until,'Media processing pending. Existing media retained.');
    await sleep(delay);
  }
  async function inventory(g){
    const {s,sid,target}=g;
    const set=pick(await sets(ru,s),o=>o.attributes[s.field]===s.type,s.type);
    guard(set.id===sid,'Unexpected media set');
    const rows=await list(link(s,sid));
    const ordered=target.map(f=>pick(rows,r=>matches(r,f)&&state(r)==='COMPLETE',f.file));
    const extra=rows.filter(x=>!ordered.includes(x));
    guard(extra.every(x=>g.obsolete.includes(x.id)),'New draft media appeared');
    return {rows,ordered,extra};
  }
  for(const g of groups)await inventory(g);
  if(write){
    await editable();
    guard((await russian(draft))===ru,'Localization changed');
    for(const g of groups){
      const {s,sid}=g;
      for(const x of (await inventory(g)).extra){
        await editable();
        await api(single(s,x.id),'DELETE');
        console.log('Replaced one inherited '+s.type+' screenshot on draft 4.7.0 only');
      }
      const {rows,ordered,extra}=await inventory(g);
      guard(!extra.length,'Waiting for removals to propagate; recheck before submit');
      if(!rows.every((r,i)=>r.id===ordered[i].id)){
        await editable();
        await api('/v1/'+s.set+'s/'+sid+'/relationships/'+s.item+'s','PATCH',
          {data:ordered.map(x=>({type:s.item+'s',id:x.id}))});
      }
    }
  }
  await editable();
  for(const g of groups){
    const {rows,ordered,extra}=await inventory(g);
    guard(!extra.length && rows.every((x,i)=>x.id===ordered[i].id),'Unconfirmed final gallery order');
    console.log('Verified '+g.s.type+' '+ordered.length+' files in approved order');
  }
  console.log('RIVAYA 4.7.0 Russian gallery verified. No release or review action taken.');
}
async function run(mode,dir,draft,expected){
  if(mode==='manifest'){process.stdout.write(JSON.stringify(prepare(dir),null,2)+'\n');return}
  const assets=load(dir,expected);
  const {asc:api}=require('./submit-review-46.cjs');
  await sync({api,mode,draft,assets});
}
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{
  console.error('Media operation stopped: '+String(e.message).replace(/https?:\S+/gi,'[redacted]').slice(0,250));process.exitCode=1;
});
module.exports={run,sync,prepare,load,chunks,transfer,state};
