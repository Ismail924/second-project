#!/usr/bin/env node
'use strict';
// Reuse the authenticated ASC/GitHub transport and the prior gallery verifier.
// check/swap-check: read only. withdraw: the sole cancellation path, pinned to
// the former submission. prepare: metadata + build. submit: new review only.
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {setTimeout:sleep}=require('node:timers/promises');
const {metadata,gallery}=require('./review-47.cjs');
const media=require('./review-48-media.cjs');
const previous=metadata(require('../gallery47/ru.json'));
const update=metadata(require('../gallery48/ru.json'));
const repo='Ismail924/second-project', branch='release/rivaya-4.8.0-together';
const workflow='.github/workflows/rivaya-48-testflight.yml';
const app='6823716293', bundle='app.rivaya.smart01', root='/v1/apps/'+app;
const v47='4.7.0', v48='4.8.0', oldDraft='f2cf6ce1-c5a0-4020-8cd3-c7e5eb5417ec';
const guard=(ok,msg)=>{if(!ok)throw Error(msg)};
const id=x=>{guard(typeof x==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,159}$/.test(x),'Invalid resource ID');return x};
const rel=(type,ref)=>({data:{type,id:id(ref)}});
const status=v=>v.attributes.appVersionState||v.attributes.appStoreState;
const live=s=>['READY_FOR_DISTRIBUTION','READY_FOR_SALE'].includes(s);
const sent=s=>live(s)||['WAITING_FOR_REVIEW','IN_REVIEW','PENDING_APPLE_RELEASE','PROCESSING_FOR_DISTRIBUTION','PROCESSING_FOR_APP_STORE'].includes(s);
const draftState='PREPARE_FOR_SUBMISSION',rejected='DEVELOPER_REJECTED',ready='READY_FOR_REVIEW';
const editable=(s,pin)=>s===draftState||(s===rejected&&pin.version===v47);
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
function pins(env){
  const {RIVAYA_BUILD_SHA:sha,RIVAYA_RUN_ID:number,RIVAYA_BUILD_NUMBER:build,RIVAYA_VERSION:version=v48}=env;
  const run=Number(number);
  guard(/^[0-9a-f]{40}$/.test(sha||'') && /^[1-9]\d*$/.test(number||'') && Number.isSafeInteger(run)
    && /^48\d{3}$/.test(build||'') && Number(build)>48000,'Explicit RIVAYA_BUILD_SHA, RIVAYA_RUN_ID and RIVAYA_BUILD_NUMBER required');
  guard([v47,v48].includes(version),'Unexpected marketing version');
  return {sha,run,build,version};
}
function checkout(env,pin,git=(...args)=>execFileSync('git',args,{cwd:__dirname,encoding:'utf8'}).trim()){
  const head=git('rev-parse','HEAD');
  guard(env.GITHUB_REPOSITORY===repo && env.GITHUB_REF==='refs/heads/'+branch && env.GITHUB_SHA===head &&
    !git('status','--porcelain','--untracked-files=no','--',':/'),'Unexpected checkout or tracked modifications');
  git('merge-base','--is-ancestor',pin.sha,head);
  const changes=git('diff','--no-renames','--name-only',pin.sha,head,'--',':/').split('\n').filter(Boolean);
  for(const f of changes){
    guard(f!==workflow && (/^rivaya-next\/ios\/(?:gallery48\/ru\.json|scripts\/review-48[a-zA-Z0-9._-]*\.cjs)$/.test(f) ||
      /^\.github\/workflows\/rivaya-48-[a-zA-Z0-9_-]+\.yml$/.test(f)),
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
    Number.isSafeInteger(run.run_number) && run.run_number>0 && String(48000+run.run_number)===pin.build,'Unverified TestFlight run or build');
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
    return b.attributes.version===pin.build && train?.attributes.platform==='IOS' && train.attributes.version===pin.version;
  },'iOS '+pin.version+' build');
  const a=build.attributes,t=Date.parse(a.uploadedDate);
  guard(a.processingState==='VALID' && a.expired===false && a.buildAudienceType==='APP_STORE_ELIGIBLE' &&
    a.usesNonExemptEncryption===false,'Build ineligible or compliance unresolved. No export declaration made.');
  guard(t>=Date.parse(run.created_at)-300000 && t<=Date.parse(run.updated_at)+300000,'Upload outside verified run');
  return id(build.id);
}
async function inventory(api,pin,expected){
  const rows=await list(api,root+'/appStoreVersions?filter%5Bplatform%5D=IOS&limit=100');
  const predecessor=pin.version===v47?'4.6.0':v47;
  const is=v=>x=>x.attributes.versionString===v;
  const old=one(rows,is(predecessor),'public '+predecessor+' predecessor');
  const found=rows.filter(is(pin.version));
  guard(found.length<=1,'Ambiguous iOS '+pin.version);
  const v=found[0];
  guard(!expected||v?.id===id(expected),'Wrong draft ID');
  guard((pin.version===v47?v:old)?.id===oldDraft,'Unexpected App Store 4.7 record');
  guard(live(status(old))||(v&&live(status(v))&&status(old)==='REPLACED_WITH_NEW_VERSION'),
    'Expected '+predecessor+' to be live. Current state '+status(old));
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
async function exact(api,pin,draft,build){
  const payload=await api(resource(draft)+'?include=build');
  const v=payload.data, linked=v.relationships?.build?.data, state=status(v);
  guard(v.id===draft&&v.attributes.versionString===pin.version&&v.attributes.platform==='IOS'&&v.attributes.releaseType==='AFTER_APPROVAL'&&
    (editable(state,pin)||state===ready||sent(state)),'Wrong version, state or release policy');
  let former=false;
  if(linked!==null){
    guard(linked?.type==='builds','No build details from Apple');
    if(linked.id!==build){
      const b=payload.included?.find(x=>x.type==='builds'&&x.id===linked.id);
      guard(pin.version===v47&&draft===oldDraft&&b?.attributes.version==='47002','Different linked build');
      former=true;
    }
  }
  return {state,linked:!!linked&&!former,former};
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
  for(const field of Object.keys(desired)){
    const current=loc.attributes[field];
    if(current===desired[field])continue;
    guard(!current||current===src.attributes[field],'Unrecognized manual edit to '+field);
    patch[field]=desired[field];
  }
  return patch;
}
async function active(api){
  const rows=await list(api,root+'/reviewSubmissions?limit=100');
  return rows.filter(r=>(!r.attributes.platform||r.attributes.platform==='IOS')&&!['COMPLETE','CANCELED'].includes(r.attributes.state));
}
const reviewPath=x=>'/v1/reviewSubmissions/'+id(x);
const itemsOf=(api,x)=>list(api,reviewPath(x)+'/items?include=appStoreVersion&limit=100');
async function review(api,draft,pinned){
  const busy=await active(api);
  if(!busy.length){guard(!pinned,'Pinned review not found');return null}
  const r=busy[0];
  guard(draft&&busy.length===1&&r.attributes.platform==='IOS'&&r.attributes.state===ready&&(!pinned||r.id===pinned),'Another active review');
  const items=await itemsOf(api,r.id);
  guard((items.length===0&&pinned===r.id)||(items.length===1&&items[0].relationships?.appStoreVersion?.data?.id===draft),
    'Unrelated review or unpinned empty review. Nothing submitted.');
  return {id:r.id,item:items.length?id(items[0].id):null};
}
// Never run this path as part of prepare or submit. Never cancel an active
// review-in-progress, a different build, or any bundled item.
async function swap({mode,api,pin,build,verify,draft,oldReview,authorization,pause,log,assets}){
  guard(pin.version===v47&&draft===oldDraft,'Expected 4.7.0 replacement');
  if(mode==='withdraw')guard(oldReview&&authorization==='replace-47002-with-'+pin.build,
    'Missing pinned submission ID or explicit authorization');
  const verifyTarget=async()=>{
    const now=await exact(api,pin,draft,build);
    guard(now.former&&now.state==='WAITING_FOR_REVIEW','The prior build is no longer waiting for review');
    const busy=await active(api), r=busy[0];
    guard(busy.length===1&&r.attributes.platform==='IOS'&&r.attributes.state==='WAITING_FOR_REVIEW'&&
      (!oldReview||r.id===oldReview),'Unexpected waiting submission');
    const items=await itemsOf(api,r.id);
    guard(items.length===1&&items[0].relationships?.appStoreVersion?.data?.id===oldDraft,'Not an isolated 4.7 submission');
    return id(r.id);
  };
  const submission=await verifyTarget();
  const loc=await locale(api,draft);
  guard(loc&&Object.keys(previous).every(k=>loc.attributes[k]===previous[k]),'Previously submitted text has changed');
  guard(await gallery(api,loc.id,assets),'Previously submitted media still processing');
  if(mode==='swap-check'){
    log('Eligible replacement for waiting 4.7.0 (47002), review ID '+submission+'. Read only.');
    return {draft_id:draft,old_review_id:submission,release_state:'WAITING_FOR_REVIEW'};
  }
  guard((await buildId(api,pin,await verify()))===build,'Replacement build changed');
  await inventory(api,pin,draft);
  guard((await verifyTarget())===submission,'Submission changed');
  const response=await api(reviewPath(submission),'PATCH',{data:{type:'reviewSubmissions',id:submission,attributes:{canceled:true}}});
  guard(response.data?.id===submission,'Cancellation response not confirmed. Inspect status.');
  const state=await waitFor(async()=>{
    const current=await exact(api,pin,draft,build);
    return editable(current.state,pin)&&!(await active(api)).length&&current.state;
  },'Cancellation may still be processing. Check status before continuing.',72,pause);
  log('Former submission canceled. '+pin.version+' is now '+state+'.');
  return {draft_id:draft,release_state:state};
}
async function release({mode,api,pin,verify,draft,reviewId,oldReview,authorization,
  desired=update,assets=media,pause=5000,mediaDelay=15000,mediaAttempts=30,log=console.log}){
  guard(['check','prepare','submit','swap-check','withdraw'].includes(mode),'Unrecognized release command');
  metadata(desired);
  if(draft)id(draft);
  if(reviewId)id(reviewId);
  if(pin.version===v47)guard(draft===oldDraft,'A pinned 4.7.0 draft is required');
  if(mode==='submit')guard(draft&&assets?.length,'Submission needs a pinned draft and verified media');
  const build=await buildId(api,pin,await verify());
  const {old,v}=await inventory(api,pin,draft);
  if(mode==='withdraw'||mode==='swap-check'){
    if(mode==='withdraw'||oldReview)guard(oldReview==='2495a469-9dac-4ef5-aeb2-2e8fe553fd3a','Unexpected former review ID');
    return swap({mode,api,pin,build,verify,draft,oldReview,authorization,pause,log,assets});
  }
  const original=pin.version===v47?{id:'pinned-47002',attributes:previous}:await locale(api,old.id);
  guard(original,'Missing Russian public localization');
  const result=state=>{
    log('RIVAYA '+pin.version+' build '+pin.build+' '+state+(draft?' version ID '+draft:''));
    return {draft_id:draft||'',release_state:state,already_submitted:sent(state)};
  };
  if(!v){
    await review(api,null,reviewId);
    if(mode==='check')return result('NO_DRAFT');
    guard(mode==='prepare'&&pin.version===v48,'No approved draft');
    guard(await gallery(api,original.id,assets),'Public 4.7 gallery is not complete');
    await verify();
    const created=(await api('/v1/appStoreVersions','POST',{data:{type:'appStoreVersions',
      attributes:{platform:'IOS',versionString:v48,releaseType:'AFTER_APPROVAL'},relationships:{app:rel('apps',app)}}})).data;
    guard(created.attributes.versionString===v48&&created.attributes.platform==='IOS'&&created.attributes.releaseType==='AFTER_APPROVAL'&&
      status(created)===draftState&&id(created.id)!==old.id,'Unexpected new version');
    draft=created.id;
    log('Created iOS 4.8.0 version ID '+draft);
  }else draft=id(v.id);
  const current=()=>exact(api,pin,draft,build);
  const initial=await current();
  if(sent(initial.state)){
    guard(initial.linked,'Current submission is not this build. No changes were made.');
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
    if(incomplete)log('This draft needs prepare before submission.');
    guard(await gallery(api,ru.id,assets),'Media is still processing');
    return result(initial.state);
  }
  if(mode==='prepare'){
    if(incomplete){
      guard(editable(initial.state,pin)&&!pending,'Cannot edit a version with a review in progress');
      guard(await gallery(api,ru.id,assets),'Inherited gallery incomplete. No media changes made.');
      await verify();
      if(Object.keys(patch).length){
        guard((await current()).state===initial.state,'Version no longer editable');
        const loc=await locale(api,draft);
        guard(loc?.id===ru.id&&JSON.stringify(changes(loc,original,desired))===JSON.stringify(patch),'Localization changed');
        const type='appStoreVersionLocalizations';
        const updated=await api('/v1/'+type+'/'+ru.id,'PATCH',{data:{type,id:ru.id,attributes:patch}});
        guard(updated.data?.id===ru.id,'Metadata write not confirmed');
      }
      if(!initial.linked){
        const fresh=await current();
        guard(editable(fresh.state,pin)&&!fresh.linked&&fresh.former===initial.former,'Version changed before build assignment');
        guard(!(await review(api,draft)),'Unexpected pending review');
        await api(resource(draft)+'/relationships/build','PATCH',rel('builds',build));
      }
    }
    const final=await waitFor(async()=>{
      const x=await current();
      guard(x.state===initial.state||editable(x.state,pin)&&editable(initial.state,pin),'Version state changed');
      return x.linked&&await ensureMetadata()&&x.state;
    },'Draft is still updating. Resume prepare after checking its state.',25,pause);
    return result(final);
  }
  guard(!incomplete,'Run prepare before submitting');
  const confirm=async()=>{
    const x=await current();
    guard(x.linked&&await ensureMetadata(),'Metadata or build changed');
    return x.state;
  };
  await waitFor(()=>gallery(api,ru.id,assets),'Apple media processing is pending. Re-run after verification.',mediaAttempts,mediaDelay);
  await verify();
  guard((await confirm())===initial.state,'Version state changed during media processing');
  pending=await review(api,draft,reviewId);
  if(!pending){
    guard(editable(initial.state,pin),'Missing review for a non-editable version');
    const created=(await api('/v1/reviewSubmissions','POST',{data:{type:'reviewSubmissions',attributes:{platform:'IOS'},
      relationships:{app:rel('apps',app)}}})).data;
    guard(created.attributes.state===ready,'Unexpected review state');
    pending={id:id(created.id),item:null};
    log('Created review ID '+pending.id+'. To recover an empty review, pin this as RIVAYA_REVIEW_ID.');
  }
  if(!pending.item){
    guard(editable(await confirm(),pin),'Version no longer editable');
    guard((await itemsOf(api,pending.id)).length===0,'Review changed before adding this version');
    const record=(await api('/v1/reviewSubmissionItems','POST',{data:{type:'reviewSubmissionItems',relationships:{
      reviewSubmission:rel('reviewSubmissions',pending.id),appStoreVersion:rel('appStoreVersions',draft)}}})).data;
    pending.item=id(record.id);
  }
  await waitFor(async()=>((await current()).state===ready),'Apple has not marked the version ready. Resume submit after checking its state.',25,pause);
  const refreshed=await buildId(api,pin,await verify());
  guard(refreshed===build&&(await inventory(api,pin,draft)).old.id===old.id,'Version inventory changed');
  guard(await gallery(api,ru.id,assets),'Gallery changed before review');
  guard((await confirm())===ready,'Version changed before submit');
  const reviewed=await review(api,draft,pending.id);
  guard(reviewed?.item===pending.item,'Review item changed');
  const response=await api(reviewPath(pending.id),'PATCH',{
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
  const {asc,github}=require('./submit-review-46.cjs');
  const output=await release({mode,pin,api:asc,verify:()=>verifyRun(github,pin,head),
    draft:env.RIVAYA_DRAFT_ID,reviewId:env.RIVAYA_REVIEW_ID,oldReview:env.RIVAYA_OLD_REVIEW_ID,
    authorization:env.RIVAYA_AUTHORIZE_WITHDRAW});
  if(env.GITHUB_OUTPUT)fs.appendFileSync(env.GITHUB_OUTPUT,Object.entries(output).map(([k,v])=>k+'='+v+'\n').join(''));
  return output;
}
if(require.main===module)main(process.argv[2]).catch(e=>{
  console.error('RIVAYA Together stopped: '+String(e.message).replace(/https?:\S+/gi,'[redacted]').slice(0,250));
  process.exitCode=1;
});
module.exports={metadata,pins,checkout,verifyRun,buildId,inventory,gallery,release,main};
