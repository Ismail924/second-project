#!/usr/bin/env node
'use strict';
// Run next to submit-review-46.cjs (authenticated transports) and upload-media-47.cjs.
// check is always read-only. prepare never submits. submit never uploads files, edits
// metadata, changes release policy, withdraws a review or replaces a linked build.
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {setTimeout:sleep}=require('node:timers/promises');
const media=require('./upload-media-47.cjs');
const repo='Ismail924/second-project', branch='release/rivaya-4.7.0-companions';
const workflow='.github/workflows/rivaya-47-testflight.yml';
const version='4.7.0', predecessor='4.6.0', app='6823716293', bundle='app.rivaya.smart01';
const root='/v1/apps/'+app;
const fields={promotionalText:170,description:4000,whatsNew:4000};
const guard=(ok,msg)=>{if(!ok)throw Error(msg)};
const id=x=>{guard(typeof x==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,159}$/.test(x),'Invalid resource ID');return x};
const rel=(type,ref)=>({data:{type,id:id(ref)}});
const status=v=>v.attributes.appVersionState||v.attributes.appStoreState;
const live=s=>['READY_FOR_DISTRIBUTION','READY_FOR_SALE'].includes(s);
const sent=s=>live(s)||['WAITING_FOR_REVIEW','IN_REVIEW','PENDING_APPLE_RELEASE','PROCESSING_FOR_DISTRIBUTION','PROCESSING_FOR_APP_STORE'].includes(s);
const draftState='PREPARE_FOR_SUBMISSION',ready='READY_FOR_REVIEW';
const resource=v=>'/v1/appStoreVersions/'+id(v);
const one=(items,pred,label)=>{
  const choices=items.filter(pred);
  guard(choices.length===1,'Missing or ambiguous '+label);
  return choices[0];
};
async function list(api,path){
  const out=[];
  for(let n=0;path;n++){
    guard(n<30,'Unexpected pagination');
    const page=await api(path);
    guard(Array.isArray(page.data),'Expected a collection');
    out.push(...page.data);
    path=page.links?.next;
  }
  return out;
}
async function waitFor(fn,msg,attempts=25,delay=5000){
  for(let n=0;n<attempts;n++){
    const answer=await fn();
    if(answer)return answer;
    if(n+1<attempts)await sleep(delay);
  }
  throw Error(msg);
}
function metadata(data){
  guard(data&&Object.keys(data).sort().join(',')===Object.keys(fields).sort().join(','),'Expected only promotionalText, description and whatsNew');
  for(const [k,max] of Object.entries(fields)){
    const value=data[k];
    guard(typeof value==='string' && value.trim().length && value.length<=max && !/[\x00-\x08\x0b-\x1f]/.test(value),'Invalid '+k);
  }
  return data;
}
function pins(env){
  const {RIVAYA_BUILD_SHA:sha,RIVAYA_RUN_ID:number,RIVAYA_BUILD_NUMBER:build}=env;
  const run=Number(number);
  guard(/^[0-9a-f]{40}$/.test(sha||'') && /^[1-9]\d*$/.test(number||'') && Number.isSafeInteger(run)
    && /^\d{5,9}$/.test(build||'') && Number(build)>47000,'Explicit RIVAYA_BUILD_SHA, RIVAYA_RUN_ID and RIVAYA_BUILD_NUMBER required');
  return {sha,run,build};
}
function checkout(env,pin,git=(...args)=>execFileSync('git',args,{cwd:__dirname,encoding:'utf8'}).trim()){
  const head=git('rev-parse','HEAD');
  guard(env.GITHUB_REPOSITORY===repo && env.GITHUB_REF==='refs/heads/'+branch && env.GITHUB_SHA===head &&
    !git('status','--porcelain','--untracked-files=no','--',':/'),'Unexpected checkout or tracked modifications');
  git('merge-base','--is-ancestor',pin.sha,head);
  const changes=git('diff','--no-renames','--name-only',pin.sha,head,'--',':/').split('\n').filter(Boolean);
  for(const f of changes){
    guard(f!==workflow && (/^rivaya-next\/ios\/(?:gallery47|store47|scripts)\//.test(f) ||
      /^\.github\/workflows\/rivaya-47-[a-zA-Z0-9_-]+\.yml$/.test(f)),
      'Unexpected non-release change after the pinned build: '+f);
  }
  return head;
}
async function verifyRun(get,pin,head){
  const ref=await get('/git/ref/heads/'+branch);
  guard(ref.object?.sha===head,'Release branch moved');
  const path='/actions/runs/'+pin.run;
  const run=await get(path);
  guard(run.id===pin.run && ['push','workflow_dispatch'].includes(run.event) && run.status==='completed' && run.conclusion==='success' &&
    run.head_branch===branch && run.head_sha===pin.sha && run.head_repository?.full_name===repo && run.path===workflow &&
    Number.isSafeInteger(run.run_number) && run.run_number>0 && String(47000+run.run_number)===pin.build,'Unverified TestFlight run or build');
  const jobs=await get(path+'/jobs?filter=latest&per_page=100');
  guard(Array.isArray(jobs.jobs)&&jobs.total_count===jobs.jobs.length,'Incomplete TestFlight jobs');
  for(const [name,step] of [['preflight-and-testflight','Sign and upload to INTERNAL TestFlight only'],['verify','Confirm processing and internal testers']]){
    const j=one(jobs.jobs,j=>j.name===name,name);
    guard(j.conclusion==='success'&&j.steps?.some(s=>s.name===step&&s.conclusion==='success'),'Unconfirmed TestFlight step: '+step);
  }
  return run;
}
async function buildId(api,pin,run){
  const application=(await api(root)).data;
  guard(application.id===app && application.attributes.bundleId===bundle,'Wrong app');
  const q=new URLSearchParams({'filter[app]':app,'filter[version]':pin.build,include:'preReleaseVersion',
    'fields[builds]':'version,processingState,expired,uploadedDate,buildAudienceType,usesNonExemptEncryption,preReleaseVersion',limit:'50'});
  const data=await api('/v1/builds?'+q);
  guard(!data.links?.next,'Ambiguous build list');
  const build=one(data.data,b=>{
    const ref=b.relationships?.preReleaseVersion?.data?.id;
    const train=data.included?.find(x=>x.type==='preReleaseVersions'&&x.id===ref);
    return b.attributes.version===pin.build && train?.attributes.platform==='IOS' && train.attributes.version===version;
  },'iOS 4.7.0 build');
  const a=build.attributes,t=Date.parse(a.uploadedDate);
  guard(a.processingState==='VALID' && a.expired===false && a.buildAudienceType==='APP_STORE_ELIGIBLE' &&
    a.usesNonExemptEncryption===false,'Build ineligible or compliance unresolved. No export declaration made.');
  guard(t>=Date.parse(run.created_at)-300000 && t<=Date.parse(run.updated_at)+300000,'Upload outside verified run');
  return id(build.id);
}
async function inventory(api,expected){
  const rows=await list(api,root+'/appStoreVersions?filter%5Bplatform%5D=IOS&limit=100');
  const is=v=>x=>x.attributes.versionString===v;
  const old=one(rows,is(predecessor),'public 4.6.0 predecessor');
  const found=rows.filter(is(version));
  guard(found.length<=1,'Ambiguous iOS 4.7.0');
  const v=found[0];
  guard(!expected||v?.id===id(expected),'Wrong draft ID');
  guard(live(status(old))||(v&&live(status(v))&&status(old)==='REPLACED_WITH_NEW_VERSION'),'Unexpected public version');
  for(const row of rows){
    guard(row.attributes.platform==='IOS','Unexpected platform');
    if(row===old||row===v)continue;
    const ver=row.attributes.versionString,s=status(row);
    guard(/^\d+(?:\.\d+){0,2}$/.test(ver)&&ver.localeCompare(predecessor,'en',{numeric:true})<0 &&
      (live(s)||['REPLACED_WITH_NEW_VERSION','REMOVED_FROM_SALE','DEVELOPER_REMOVED_FROM_SALE'].includes(s)),
      'Another iOS version needs attention');
  }
  if(v)guard(id(v.id)!==id(old.id),'Shared version IDs');
  return {old,v};
}
async function exact(api,draft,build){
  const v=(await api(resource(draft)+'?include=build')).data;
  const linked=v.relationships?.build?.data;
  guard(v.id===draft&&v.attributes.versionString===version&&v.attributes.platform==='IOS'&&v.attributes.releaseType==='AFTER_APPROVAL'&&
    (status(v)===draftState||status(v)===ready||sent(status(v))),'Wrong version, state or release policy');
  guard(linked===null||(linked?.type==='builds'&&linked.id===build),'Unknown or different linked build');
  return {state:status(v),linked:!!linked};
}
async function locale(api,v){
  const loc=await list(api,resource(v)+'/appStoreVersionLocalizations?limit=100');
  if(!loc.length)return null;
  guard(loc.length===1&&loc[0].attributes.locale==='ru','Expected a single Russian localization');
  id(loc[0].id);
  return loc[0];
}
function changes(loc,src,desired){
  guard(loc&&src&&loc.id!==src.id,'Missing or shared localization');
  const patch={};
  for(const field of Object.keys(fields)){
    const current=loc.attributes[field];
    if(current===desired[field])continue;
    guard(!current||current===src.attributes[field],'Unrecognized manual edit to '+field);
    patch[field]=desired[field];
  }
  return patch;
}
// Only a review with exactly this version can be resumed. An empty recovery
// slot additionally needs the explicit review ID logged by its creator.
async function review(api,draft,pinned){
  const rows=await list(api,root+'/reviewSubmissions?limit=100');
  const busy=rows.filter(r=>(!r.attributes.platform||r.attributes.platform==='IOS')&&!['COMPLETE','CANCELED'].includes(r.attributes.state));
  if(!busy.length){guard(!pinned,'Pinned review not found');return null}
  const r=busy[0];
  guard(draft&&busy.length===1&&r.attributes.platform==='IOS'&&r.attributes.state===ready&&(!pinned||r.id===pinned),'Another active review');
  const items=await list(api,'/v1/reviewSubmissions/'+id(r.id)+'/items?include=appStoreVersion&limit=100');
  guard((items.length===0&&pinned===r.id)||(items.length===1&&items[0].relationships?.appStoreVersion?.data?.id===draft),
    'Unrelated review or unpinned empty review. Nothing submitted.');
  return {id:r.id,item:items.length?id(items[0].id):null};
}
// Independent read-only verification works in both editable and READY_FOR_REVIEW
// states. The separate uploader is the only program allowed to alter the gallery.
async function gallery(api,loc,assets){
  const at='/v1/appStoreVersionLocalizations/'+id(loc);
  const screens=await list(api,at+'/appScreenshotSets?limit=100');
  const previews=await list(api,at+'/appPreviewSets?limit=100');
  let done=true;
  const groups=[
    ['video','IPHONE_67',previews,'appPreview','previewType'],
    ['67','APP_IPHONE_67',screens,'appScreenshot','screenshotDisplayType'],
    ['61','APP_IPHONE_61',screens,'appScreenshot','screenshotDisplayType']
  ];
  for(const [key,type,sets,kind,field] of groups){
    const set=one(sets,s=>s.attributes[field]===type,type+' media set');
    const rows=await list(api,'/v1/'+kind+'Sets/'+id(set.id)+'/'+kind+'s?limit=100');
    const target=assets.filter(x=>x.group===key);
    guard(rows.length===target.length&&target.length>0,'Missing or unexpected files in '+type);
    for(const [i,row] of rows.entries()){
      const a=row.attributes,x=target[i],sum=a.sourceFileChecksum;
      guard(a.fileName===x.remote&&+a.fileSize===x.size&&(!sum||sum.toLowerCase()===x.md5||sum===Buffer.from(x.md5,'hex').toString('base64')),
        'Media order, name, size or checksum mismatch in '+type);
      const phase=media.state(row);
      guard(['PROCESSING','COMPLETE','UPLOAD_COMPLETE'].includes(phase),'Media upload incomplete. Resume the uploader.');
      if(phase!=='COMPLETE')done=false;
    }
  }
  for(const [sets,kind,field] of [[screens,'appScreenshot','screenshotDisplayType'],[previews,'appPreview','previewType']]){
    for(const s of sets){
      if(groups.some(g=>g[1]===s.attributes[field]&&g[3]===kind))continue;
      guard(!(await list(api,'/v1/'+kind+'Sets/'+id(s.id)+'/'+kind+'s?limit=100')).length,'Unexpected additional media');
    }
  }
  return done;
}
async function release({mode,api,pin,verify,desired,draft,reviewId,assets,pause=5000,mediaDelay=15000,mediaAttempts=181,log=console.log}){
  guard(['check','prepare','submit'].includes(mode),'Expected check, prepare or submit');
  metadata(desired);
  if(draft)id(draft);
  if(reviewId)id(reviewId);
  if(mode==='submit')guard(draft&&assets?.length,'Submission needs a pinned draft and verified media');
  const build=await buildId(api,pin,await verify());
  const {old,v}=await inventory(api,draft);
  const original=await locale(api,old.id);
  guard(original,'Missing Russian public localization');
  const result=state=>{
    log('RIVAYA '+version+' build '+pin.build+' '+state+(draft?' version ID '+draft:''));
    return {draft_id:draft||'',release_state:state,media_editable:state===draftState,already_submitted:sent(state)};
  };
  if(!v){
    await review(api,null,reviewId);
    if(mode==='check')return result('NO_DRAFT');
    guard(mode==='prepare','No approved draft');
    await verify();
    const created=(await api('/v1/appStoreVersions','POST',{data:{type:'appStoreVersions',
      attributes:{platform:'IOS',versionString:version,releaseType:'AFTER_APPROVAL'},relationships:{app:rel('apps',app)}}})).data;
    guard(created.attributes.versionString===version&&created.attributes.platform==='IOS'&&created.attributes.releaseType==='AFTER_APPROVAL'&&
      status(created)===draftState&&id(created.id)!==old.id,'Unexpected new version');
    draft=created.id;
    log('Created iOS 4.7.0 version ID '+draft);
  }else draft=id(v.id);
  const current=()=>exact(api,draft,build);
  const initial=await current();
  if(sent(initial.state)){
    guard(initial.linked,'Submitted version is missing its build');
    return result(initial.state);
  }
  let pending=await review(api,draft,reviewId);
  const ru=await waitFor(()=>locale(api,draft),'Waiting for Apple to create the Russian localization',mode==='prepare'?25:1,pause);
  const patch=changes(ru,original,desired);
  const incomplete=Object.keys(patch).length>0||!initial.linked;
  const ensureMetadata=async()=>{
    const now=await locale(api,draft);
    return now?.id===ru.id&&!Object.keys(changes(now,original,desired)).length;
  };
  if(mode==='check'){
    if(incomplete)log('This draft needs prepare before media and submission.');
    if(assets)guard(await gallery(api,ru.id,assets),'Media is still processing');
    return result(initial.state);
  }
  if(mode==='prepare'){
    if(incomplete){
      guard(initial.state===draftState&&!pending,'Cannot edit a version with a review in progress');
      await verify();
      if(Object.keys(patch).length){
        guard((await current()).state===draftState,'Version no longer editable');
        const loc=await locale(api,draft);
        guard(loc?.id===ru.id&&JSON.stringify(changes(loc,original,desired))===JSON.stringify(patch),'Localization changed');
        // Contact details, demo credentials, review notes, keywords, privacy,
        // support URLs and export declarations are never written here.
        const type='appStoreVersionLocalizations';
        const updated=await api('/v1/'+type+'/'+ru.id,'PATCH',{data:{type,id:ru.id,attributes:patch}});
        guard(updated.data?.id===ru.id,'Metadata write not confirmed');
      }
      if(!initial.linked){
        const fresh=await current();
        guard(fresh.state===draftState&&!fresh.linked,'Version changed before build assignment');
        await api(resource(draft)+'/relationships/build','PATCH',rel('builds',build));
      }
    }
    await waitFor(async()=>{
      const x=await current();
      guard(x.state===initial.state,'Version state changed');
      return x.linked&&await ensureMetadata();
    },'Draft is still updating. Resume prepare after checking its state.',25,pause);
    return result(initial.state);
  }
  guard(!incomplete,'Run prepare before submitting');
  const confirm=async()=>{
    const x=await current();
    guard(x.linked&&await ensureMetadata(),'Metadata or build changed');
    return x.state;
  };
  let poll=0;
  await waitFor(async()=>{
    const ok=await gallery(api,ru.id,assets);
    if(!ok&&poll++%20===0)log('Waiting for Apple to process the gallery. No review was submitted.');
    return ok;
  },'Apple processing is pending. Re-run after media verification.',mediaAttempts,mediaDelay);
  await verify();
  guard((await confirm())===initial.state,'Version state changed during media processing');
  pending=await review(api,draft,reviewId);
  if(!pending){
    guard(initial.state===draftState,'Missing review for a non-editable version');
    const created=(await api('/v1/reviewSubmissions','POST',{data:{type:'reviewSubmissions',attributes:{platform:'IOS'},
      relationships:{app:rel('apps',app)}}})).data;
    guard(created.attributes.state===ready,'Unexpected review state');
    pending={id:id(created.id),item:null};
    log('Created review ID '+pending.id+'. To recover an empty review, pin this as RIVAYA_REVIEW_ID.');
  }
  if(!pending.item){
    guard((await confirm())===draftState,'Version no longer editable');
    const route='/v1/reviewSubmissions/'+pending.id+'/items?include=appStoreVersion&limit=100';
    guard((await list(api,route)).length===0,'Review changed before adding this version');
    const record=(await api('/v1/reviewSubmissionItems','POST',{data:{type:'reviewSubmissionItems',relationships:{
      reviewSubmission:rel('reviewSubmissions',pending.id),appStoreVersion:rel('appStoreVersions',draft)}}})).data;
    pending.item=id(record.id);
  }
  await waitFor(async()=>((await current()).state===ready),'Apple has not marked the version ready. Resume submit after checking its state.',25,pause);
  // Final checks are fresh even after a lengthy video transcode or workflow restart.
  const refreshed=await buildId(api,pin,await verify());
  guard(refreshed===build&&(await inventory(api,draft)).old.id===old.id,'Version inventory changed');
  guard(await gallery(api,ru.id,assets),'Gallery changed before review');
  guard((await confirm())===ready,'Version changed before submit');
  const reviewed=await review(api,draft,pending.id);
  guard(reviewed?.item===pending.item,'Review item changed');
  const response=await api('/v1/reviewSubmissions/'+pending.id,'PATCH',{
    data:{type:'reviewSubmissions',id:pending.id,attributes:{submitted:true}}});
  guard(response.data?.id===pending.id,'Submission response not confirmed. Inspect status.');
  return result(await waitFor(async()=>{
    const x=await current();
    return x.linked&&sent(x.state)&&x.state;
  },'Review sent but state not confirmed. Use check before retrying.',25,pause));
}
async function main(mode='check',env=process.env){
  mode=mode.replace(/^--/,'');
  const pin=pins(env),head=checkout(env,pin);
  const desired=metadata(JSON.parse(fs.readFileSync(env.RIVAYA_METADATA,'utf8')));
  const {asc,github}=require('./submit-review-46.cjs');
  const assets=mode==='submit'||(mode==='check'&&env.RIVAYA_DRAFT_ID&&env.RIVAYA_MEDIA_DIR&&env.RIVAYA_MANIFEST_SHA256)?
    media.load(env.RIVAYA_MEDIA_DIR,env.RIVAYA_MANIFEST_SHA256):null;
  const output=await release({mode,pin,desired,assets,api:asc,verify:()=>verifyRun(github,pin,head),
    draft:env.RIVAYA_DRAFT_ID,reviewId:env.RIVAYA_REVIEW_ID});
  if(env.GITHUB_OUTPUT)fs.appendFileSync(env.GITHUB_OUTPUT,Object.entries(output).map(([k,v])=>k+'='+v+'\n').join(''));
  return output;
}
if(require.main===module)main(process.argv[2]).catch(e=>{
  console.error('RIVAYA 4.7.0 stopped: '+String(e.message).replace(/https?:\S+/gi,'[redacted]').slice(0,250));
  process.exitCode=1;
});
module.exports={metadata,pins,checkout,verifyRun,buildId,inventory,gallery,release,main};
