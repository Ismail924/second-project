'use strict';
// In-memory GitHub and App Store responses. Never loads the authenticated transports.
const test=require('node:test');
const assert=require('node:assert/strict');
const {metadata,pins,checkout,verifyRun,release}=require('./review-48.cjs');
const desired={description:'Описание новой версии',promotionalText:'Спутники для прогулок',whatsNew:'Выбор спутника'};
const version47='f2cf6ce1-c5a0-4020-8cd3-c7e5eb5417ec';
const review47='2495a469-9dac-4ef5-aeb2-2e8fe553fd3a';
const text47=require('../gallery47/ru.json');
const head='f'.repeat(40);
const env={RIVAYA_BUILD_SHA:'a'.repeat(40),RIVAYA_RUN_ID:'123456789',RIVAYA_BUILD_NUMBER:'48001'};
const pin=pins(env);
const action={id:pin.run,event:'push',status:'completed',conclusion:'success',head_sha:pin.sha,run_number:1,
  head_repository:{full_name:'Ismail924/second-project'},head_branch:'release/rivaya-4.8.0-together',path:'.github/workflows/rivaya-48-testflight.yml',
  created_at:'2026-12-29T11:00:00Z',updated_at:'2026-12-29T11:22:00Z'};
const jobs={total_count:2,jobs:[['preflight-and-testflight','Sign and upload to INTERNAL TestFlight only'],['verify','Confirm processing and internal testers']]
  .map(([name,label])=>({name,conclusion:'success',steps:[{name:label,conclusion:'success'}]}))};
const run=(a=action,j=jobs,h=head)=>verifyRun(async path=>path.startsWith('/git/ref/')?{object:{sha:h}}:path.includes('/jobs?')?j:a,pin,head);
test('only publication tooling may differ from the build revision',()=>{
  const e={GITHUB_SHA:head,GITHUB_REF:'refs/heads/'+action.head_branch,GITHUB_REPOSITORY:action.head_repository.full_name};
  const local=file=>checkout(e,pin,cmd=>cmd==='rev-parse'?head:cmd==='diff'?file:'');
  assert.equal(local(['rivaya-next/ios/gallery48/ru.json','rivaya-next/ios/scripts/review-48-media.cjs','rivaya-next/ios/scripts/review-48.cjs',
    '.github/workflows/rivaya-48-submit.yml'].join('\n')),head);
  for(const f of [action.path,'rivaya-next/ios/Sources/App.swift','rivaya-next/app/src/main/assets/index.html','.github/workflows/other.yml'])
    assert.throws(()=>local(f));
});
test('run is pinned to the RIVAYA repository, branch, revision, build, workflow, both jobs and steps',async()=>{
  assert.equal((await run()).id,pin.run);
  for(const delta of [{conclusion:'failure'},{head_sha:head},{head_repository:{full_name:'other'}},{run_number:3},{head_branch:'main'},{path:'other.yml'}])
    await assert.rejects(run({...action,...delta}));
  await assert.rejects(run(action,jobs,'0'.repeat(40)));
  await assert.rejects(run(action,{jobs:jobs.jobs.slice(0,1),total_count:1}));
  const failed=structuredClone(jobs);failed.jobs[1].steps[0].conclusion='failure';
  await assert.rejects(run(action,failed));
  for(const key of Object.keys(env))assert.throws(()=>pins({...env,[key]:''}));
  for(const delta of [{description:''},{whatsNew:' '.repeat(5)},{promotionalText:'x'.repeat(171)},{keywords:'extra'}])
    assert.throws(()=>metadata({...desired,...delta}));
});
function fixture(replace=false){
  const pub=(id,versionString)=>({id,attributes:{versionString,platform:'IOS',appVersionState:'READY_FOR_DISTRIBUTION'}});
  const old=replace?pub('old','4.6.0'):pub(version47,'4.7.0'),versions=[old,pub('legacy','4.5.0')];
  const loc={id:'old-ru',attributes:{locale:'ru',keywords:'retain',supportUrl:'https://example.test',promotionalText:'old',description:'original',whatsNew:'previous'}};
  const source=structuredClone({old,loc});
  const draft={id:'draft',attributes:{platform:'IOS',appVersionState:'PREPARE_FOR_SUBMISSION',versionString:'4.8.0',releaseType:'AFTER_APPROVAL'},
    relationships:{build:{data:null}}};
  const ru=structuredClone(loc);ru.id='draft-ru';
  const builds={data:[{id:'build1',attributes:{version:'48001',processingState:'VALID',expired:false,usesNonExemptEncryption:false,
    uploadedDate:'2026-12-29T11:12:34Z',buildAudienceType:'APP_STORE_ELIGIBLE'},relationships:{preReleaseVersion:{data:{id:'train'}}}}],
    included:[{type:'preReleaseVersions',id:'train',attributes:{platform:'IOS',version:'4.8.0'}}]};
  const assets=[],sets=[],shots={},video={state:'COMPLETE'},poster={state:'COMPLETE'};
  for(const group of ['video','67','61']){
    const movie=group==='video';
    sets.push({id:'s'+group,attributes:movie?{previewType:'IPHONE_67'}:{screenshotDisplayType:'APP_IPHONE_'+group}});
    shots['s'+group]=Array.from({length:movie?1:6},(_,i)=>{
      const x={group,size:500,remote:'rv470_'+group+'_'+i,md5:'0123456789abcdef0123456789abcdef'};
      assets.push(x);
      return {id:group+'_'+i,attributes:{fileName:x.remote,fileSize:500,sourceFileChecksum:x.md5,
        ...movie?{videoDeliveryState:video,previewFrameImage:{state:poster}}:{assetDeliveryState:{state:'COMPLETE'}}}};
    });
  }
  const writes=[],reviews=[],items=[],opts={};
  let polls=0;
  if(replace){
    builds.included[0].attributes.version='4.7.0';
    draft.attributes.versionString='4.7.0';draft.id=version47;
    versions.push(draft);
    draft.attributes.appVersionState='WAITING_FOR_REVIEW';
    draft.relationships.build.data={type:'builds',id:'former'};
    reviews.push({id:review47,attributes:{platform:'IOS',state:'WAITING_FOR_REVIEW'}});
    Object.assign(ru.attributes,text47);
    items.push({id:'older',relationships:{appStoreVersion:{data:{id:draft.id}}}});
  }
  async function api(url,method='GET',body){
    const path=url.split('?')[0],parts=path.split('/'),group=parts[2],id=parts[3],rel=parts[4];
    const ok=data=>({data:structuredClone(data)});
    if(method==='GET'){
      if(group==='apps'&&rel==='appStoreVersions')return ok(versions);
      if(group==='apps'&&rel==='reviewSubmissions')return ok(reviews);
      if(group==='apps')return ok({id:'6823716293',attributes:{bundleId:'app.rivaya.smart01'}});
      if(group==='builds')return structuredClone(builds);
      if(group==='appStoreVersions'&&rel==='appStoreVersionLocalizations')return ok([id===old.id?loc:ru]);
      if(group==='appStoreVersions'){assert.equal(id,draft.id);return {...ok(draft),included:[{type:'builds',id:'former',attributes:{version:opts.tamperOld?'99999':'47002'}}]}}
      if(group==='appStoreVersionLocalizations'){
        assert.ok(id==='draft-ru'||id==='old-ru');
        return ok(sets.filter(s=>rel==='appScreenshotSets'?s.attributes.screenshotDisplayType:s.attributes.previewType));
      }
      if(group==='appPreviewSets'){
        if(++polls===opts.finishAt)video.state='COMPLETE';
        return ok(shots[id]);
      }
      if(group==='appScreenshotSets')return ok(shots[id]);
      if(group==='reviewSubmissions'&&rel==='items')return ok(items);
      throw Error('Unexpected read '+path);
    }
    assert.ok(!path.includes('old')&&!path.includes('legacy'));
    const payload=body.data;
    const cmd=method+' '+path;
    writes.push(cmd);
    if(cmd==='PATCH /v1/reviewSubmissions/'+review47){
      assert.deepEqual(payload.attributes,{canceled:true});
      reviews[0].attributes.state='CANCELED';
      items.length=0;
      draft.attributes.appVersionState='DEVELOPER_REJECTED';
      return ok(reviews[0]);
    }
    if(cmd==='POST /v1/appStoreVersions'){
      assert.equal(versions.length,2);
      assert.equal(payload.relationships.app.data.id,'6823716293');assert.equal(payload.attributes.releaseType,'AFTER_APPROVAL');
      versions.push(draft);
      return ok(draft);
    }
    if(cmd==='PATCH /v1/appStoreVersionLocalizations/draft-ru'){
      assert.deepEqual(payload.attributes,desired);
      Object.assign(ru.attributes,payload.attributes);
      if(opts.breakMetadata)throw Error('Network interrupted');
      return ok(ru);
    }
    if(cmd==='PATCH /v1/appStoreVersions/'+draft.id+'/relationships/build'){
      assert.equal(payload.id,'build1');if(opts.autoMove)draft.attributes.appVersionState='PREPARE_FOR_SUBMISSION';
      draft.relationships.build.data=payload;
      return ok(null);
    }
    if(cmd==='POST /v1/reviewSubmissions'){
      assert.ok(reviews.every(x=>x.attributes.state==='CANCELED'));
      reviews.push({id:'review1',attributes:{platform:'IOS',state:'READY_FOR_REVIEW'}});
      return ok(reviews.at(-1));
    }
    if(cmd==='POST /v1/reviewSubmissionItems'){
      assert.equal(items.length,0);
      assert.equal(payload.relationships.appStoreVersion.data.id,draft.id);
      assert.equal(payload.relationships.reviewSubmission.data.id,'review1');
      if(opts.breakAttach)throw Error('Stopped before attach');
      items.push({id:'item',relationships:payload.relationships});
      draft.attributes.appVersionState='READY_FOR_REVIEW';
      if(opts.postAttach)opts.postAttach();
      if(opts.breakItem)throw Error('Connection lost after attach');
      return ok(items[0]);
    }
    if(cmd==='PATCH /v1/reviewSubmissions/review1'){
      assert.equal(items.length,1);assert.deepEqual(payload.attributes,{submitted:true});
      reviews.at(-1).attributes.state=draft.attributes.appVersionState='WAITING_FOR_REVIEW';
      if(opts.breakAck)throw Error('No acknowledgment');
      return ok(reviews.at(-1));
    }
    throw Error('Unexpected mutation '+cmd);
  }
  const step=(mode,extra={})=>release({mode,api,pin,desired,verify:()=>run(),log:()=>{},pause:0,mediaDelay:0,mediaAttempts:3,
    assets,...(mode==='submit'?{draft:draft.id}:{}),...(replace?{pin:{...pin,version:'4.7.0'},draft:version47,oldReview:review47}:{}),...extra});
  return {step,writes,versions,source,old,loc,ru,builds,video,poster,opts,shots,draft,reviews,items};
}
test('read-only preflight, automatic release, idempotent prepare and submit, no edits to predecessor or unrelated fields',async()=>{
  const f=fixture();
  assert.equal((await f.step('check')).release_state,'NO_DRAFT');assert.deepEqual(f.writes,[]);
  assert.deepEqual(await f.step('prepare'),{draft_id:'draft',release_state:'PREPARE_FOR_SUBMISSION',already_submitted:false});
  assert.equal(f.writes.length,3);
  assert.equal(f.ru.attributes.keywords,'retain');assert.equal(f.ru.attributes.supportUrl,f.loc.attributes.supportUrl);
  await f.step('check');await f.step('prepare');
  assert.equal(f.writes.length,3);
  assert.equal((await f.step('submit')).release_state,'WAITING_FOR_REVIEW');
  for(const mode of ['check','prepare','submit'])assert.equal((await f.step(mode)).already_submitted,true);
  assert.equal(f.writes.length,6);
  assert.deepEqual({old:f.old,loc:f.loc},f.source);
});
test('resume partial metadata changes and long video processing without duplicate writes',async()=>{
  const f=fixture();
  f.opts.breakMetadata=true;
  await assert.rejects(f.step('prepare'),/interrupted/);
  await f.step('prepare');assert.equal(f.writes.length,3);
  f.video.state='PROCESSING';
  await assert.rejects(f.step('submit'),/processing is pending/);
  await f.step('prepare');assert.equal(f.writes.length,3);
  f.opts.finishAt=7;
  assert.equal((await f.step('submit')).already_submitted,true);
  assert.equal(f.writes.length,6);
});
test('failed upload, pending poster, unexpected order, mismatched checksum or missing file cannot create any review',async()=>{
  for(const tamper of [f=>f.video.state='FAILED',f=>f.poster.state='PROCESSING',f=>f.shots.s67.reverse(),
    f=>f.shots.s61[0].attributes.sourceFileChecksum='wrong',f=>f.shots.svideo.pop()]){
    const f=fixture();await f.step('prepare');tamper(f);
    await assert.rejects(f.step('submit'));
    assert.equal(f.writes.length,3);
  }
});
test('preflight leaves other versions, reviews, non-eligible builds and manually edited drafts alone',async()=>{
  for(const tamper of [f=>f.versions.push({id:'extra',attributes:{platform:'IOS',versionString:'4.9.0',appVersionState:'PREPARE_FOR_SUBMISSION'}}),
    f=>f.builds.data[0].attributes.usesNonExemptEncryption=null,f=>f.builds.data[0].attributes.expired=true,
    f=>f.builds.data[0].attributes.uploadedDate='2025-01-01T00:00:00Z',f=>f.reviews.push({id:'busy',attributes:{platform:'IOS',state:'IN_REVIEW'}}),
    f=>{f.versions.push(f.draft);f.ru.attributes.description='other'},
    f=>{f.versions.push(f.draft);f.draft.attributes.releaseType='MANUAL'},
    f=>{f.versions.push(f.draft);f.draft.relationships.build.data={type:'builds',id:'someone-else'}}]){
    const f=fixture();tamper(f);
    await assert.rejects(f.step('prepare'));assert.deepEqual(f.writes,[]);
  }
});
test('an empty review needs explicit recovery, a linked review and lost submit response resume automatically',async()=>{
  const f=fixture();await f.step('prepare');
  f.opts.breakAttach=true;
  await assert.rejects(f.step('submit'),/Stopped before/);
  f.opts.breakAttach=false;
  await assert.rejects(f.step('submit'),/unpinned/);
  await assert.rejects(f.step('submit',{reviewId:'wrong'}));
  f.opts.breakItem=true;
  await assert.rejects(f.step('submit',{reviewId:'review1'}),/Connection lost/);
  assert.equal((await f.step('prepare')).release_state,'READY_FOR_REVIEW');
  f.opts.breakAck=true;
  await assert.rejects(f.step('submit'),/acknowledgment/);
  assert.equal((await f.step('submit')).already_submitted,true);
  assert.equal(f.reviews.length,1);
  assert.equal(f.writes.filter(x=>x.startsWith('PATCH /v1/reviewSubmissions')).length,1);
});
test('version, media or review drift after item attachment blocks the final submission',async()=>{
  for(const tamper of [f=>f.items.push({id:'extra'}),f=>f.ru.attributes.whatsNew='other',f=>f.shots.s61.reverse(),
    f=>f.draft.attributes.releaseType='MANUAL',f=>f.builds.data[0].attributes.expired=true]){
    const f=fixture();await f.step('prepare');
    f.opts.postAttach=()=>tamper(f);
    await assert.rejects(f.step('submit'));
    assert.ok(!f.writes.some(x=>x.startsWith('PATCH /v1/reviewSubmissions')));
  }
});
const authorize={authorization:'replace-47002-with-48001'};
test('switch waiting 47002 only in separate authorized withdrawal, preserve media and replace on the same record',async()=>{
  for(const moving of [false,true]){
    const f=fixture(true);
    f.opts.autoMove=moving;
    const before=structuredClone(f.shots);
    assert.equal((await f.step('swap-check')).old_review_id,review47);
    for(const mode of ['check','prepare','submit'])await assert.rejects(f.step(mode,authorize));
    assert.deepEqual(f.writes,[]);
    assert.equal((await f.step('withdraw',authorize)).release_state,'DEVELOPER_REJECTED');
    await assert.rejects(f.step('withdraw',authorize));
    assert.equal(f.writes.length,1);
    await f.step('prepare');
    await f.step('prepare');
    assert.equal(f.writes.length,3);
    assert.equal(f.draft.relationships.build.data.id,'build1');
    assert.equal((await f.step('submit')).release_state,'WAITING_FOR_REVIEW');
    assert.equal((await f.step('check')).already_submitted,true);
    assert.equal((await f.step('submit')).already_submitted,true);
    assert.equal(f.reviews[0].attributes.state,'CANCELED');
    assert.equal(f.reviews[1].attributes.state,'WAITING_FOR_REVIEW');
    assert.deepEqual(f.shots,before);
    assert.deepEqual(f.writes,[
      'PATCH /v1/reviewSubmissions/'+review47,
      'PATCH /v1/appStoreVersionLocalizations/draft-ru',
      'PATCH /v1/appStoreVersions/'+version47+'/relationships/build',
      'POST /v1/reviewSubmissions','POST /v1/reviewSubmissionItems','PATCH /v1/reviewSubmissions/review1'
    ]);
  }
});
test('withdrawal requires exact opt-in, exact version, eligible replacement, unchanged gallery, and one isolated waiting review',async()=>{
  for(const extra of [{authorization:null},{authorization:'replace-47002-with-48002'},{draft:null},{draft:'foreign'},{pin},{oldReview:'other'},{oldReview:''}]){
    const f=fixture(true);
    await assert.rejects(f.step('withdraw',{...authorize,...extra}));
    assert.deepEqual(f.writes,[]);
  }
  for(const tamper of [f=>f.opts.tamperOld=true,f=>f.draft.attributes.appVersionState='IN_REVIEW',
    f=>f.draft.attributes.releaseType='MANUAL',f=>f.reviews[0].attributes.state='IN_REVIEW',
    f=>f.items.push({id:'unrelated'}),f=>f.items[0].relationships.appStoreVersion.data.id='other',
    f=>f.builds.data[0].attributes.processingState='PROCESSING',f=>f.video.state='FAILED',
    f=>f.shots.s67.reverse(),f=>f.ru.attributes.description='other',f=>f.draft.relationships.build.data=null,
    f=>f.builds.included[0].attributes.version='4.8.0',f=>f.reviews[0].id='other']){
    const f=fixture(true);tamper(f);
    await assert.rejects(f.step('withdraw',authorize));
    assert.deepEqual(f.writes,[]);
  }
});
test('4.8 creation waits for 4.7 to be live and blocks if an old gallery is incomplete',async()=>{
  for(const tamper of [f=>f.old.attributes.appVersionState='WAITING_FOR_REVIEW',f=>f.video.state='PROCESSING',
    f=>f.shots.s67.pop(),f=>f.old.id='unrecognized']){
    const f=fixture();tamper(f);
    await assert.rejects(f.step('prepare'));
    assert.deepEqual(f.writes,[]);
  }
});
test('metadata and previous gallery facts are complete',()=>{
  metadata(require('../gallery48/ru.json'));
  const targets=require('./review-48-media.cjs');
  assert.equal(targets.length,13);
  assert.deepEqual(['video','67','61'].map(k=>targets.filter(s=>s.group===k).length),[1,6,6]);
  for(const row of targets)assert.ok(/^rv470_/.test(row.remote)&&row.size>0&&/^[a-f0-9]{32}$/.test(row.md5));
});
