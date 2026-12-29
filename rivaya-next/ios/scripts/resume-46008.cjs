'use strict';
// Continue a single verified IPA upload after the original 20-minute polling timeout.
// No build or upload commands. Only read until Apple's own processing and eligibility checks pass.
const {execFileSync}=require('node:child_process');
const {setTimeout: sleep}=require('node:timers/promises');
const {asc,github,checkBuild,submit}=require('./submit-review-46.cjs');
const assert=require('node:assert/strict');
const flag=Object.freeze({version:'4.6.0',build:'46008',sha:'8565b7775adf7a725a8ce819ca8520d84c807bae',run_id:52509815073});
const branch='release/rivaya-4.6.0-iskra', upload='release/rivaya-4.5.0-archive-testflight';
const prefix='/v1/apps/6823716293';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
function checkFiles(){
  const head=git('rev-parse','HEAD');
  assert.equal(head,process.env.GITHUB_SHA);
  assert.equal(process.env.GITHUB_REF,'refs/heads/'+branch);
  assert.equal(process.env.GITHUB_REPOSITORY,'Ismail924/second-project');
  assert.equal(process.env.GITHUB_EVENT_NAME,'push');
  git('merge-base','--is-ancestor',flag.sha,head);
  const allow=['.github/workflows/rivaya-46-resume.yml','rivaya-next/ios/scripts/submit-review-46.cjs','rivaya-next/ios/scripts/resume-46008.cjs'];
  assert(git('diff','--name-only',flag.sha,head).split('\n').every(p=>allow.includes(p)),'Unexpected differences with the signed revision');
  assert(!git('status','--porcelain','--untracked-files=no'),'Dirty release checkout');
  return head;
}
async function verify({head},get=github){
  assert.equal((await get('/git/ref/heads/'+branch)).object.sha,head);
  assert.equal((await get('/git/ref/heads/'+upload)).object.sha,flag.sha);
  const r=await get('/actions/runs/'+flag.run_id);
  assert(r.id===flag.run_id && r.run_number===8 && r.run_attempt===1 && r.event==='push' && r.head_sha===flag.sha &&
    r.path==='.github/workflows/rivaya-45-testflight.yml' && r.head_branch===upload &&
    r.head_repository?.full_name==='Ismail924/second-project' && r.status==='completed' && r.conclusion==='failure','Unexpected upload run');
  const j=(await get('/actions/runs/'+r.id+'/jobs?filter=latest')).jobs.find(x=>x.id===162452466545);
  assert(j && j.name==='preflight-and-testflight' && j.conclusion==='failure','Unknown job');
  assert.deepEqual(j.steps.filter(s=>s.conclusion==='failure').map(s=>s.name),['Confirm processing and internal testers']);
  for(const name of ['JavaScript and existing data safety checks','Compile unsigned simulator app before signing','Prepare App Group provisioning profiles','Sign and upload to INTERNAL TestFlight only']){
    assert(j.steps.some(s=>s.name===name && s.conclusion==='success'),'Missing successful step '+name);
  }
  console.log('Verified signed upload 46008 and matching source. Only post-upload confirmation timed out.');
  // Apple first exposed the exact, eligible build during this read-only follow-up.
  // Limit the observation window to the completed check, never the current time.
  const follow=await get('/actions/runs/52515003814');
  assert(follow.id===52515003814 && follow.run_attempt===1 && follow.head_branch===branch &&
    follow.head_sha==='e253ddc3ea94afb5c57cd6099f4fcd00013029dc' &&
    follow.path==='.github/workflows/rivaya-46-resume.yml' && follow.status==='completed' &&
    follow.head_repository?.full_name==='Ismail924/second-project','Unexpected confirmation run');
  const observed=(await get('/actions/runs/52515003814/jobs?filter=latest')).jobs;
  const check=observed.find(o=>o.id===162470001477 && o.name==='confirm');
  assert(observed.some(o=>o.id===162469876851 && o.name==='inspect' && o.conclusion==='success') &&
    check && check.completed_at && observed.some(o=>o.name==='submit' && o.conclusion==='skipped'));
  assert(Date.parse(check.completed_at)>Date.parse(r.updated_at) && Date.parse(check.completed_at)<=Date.parse('2026-12-29T12:02:00Z'));
  return {...r,confirmedAt:check.completed_at};
}
async function inspect(run,api=asc){
  const app=(await api(prefix)).data;
  assert.equal(app.attributes.bundleId,'app.rivaya.smart01');
  assert.equal(app.id,'6823716293');
  const p=await api('/v1/builds?filter%5Bapp%5D=6823716293&filter%5Bversion%5D=46008&include=preReleaseVersion&limit=50');
  assert(!p.links?.next);
  const rows=p.data.filter(b=>b.attributes.version===flag.build && p.included?.some(v=>v.type==='preReleaseVersions' &&
    v.id===b.relationships?.preReleaseVersion?.data?.id && v.attributes.version===flag.version && v.attributes.platform==='IOS'));
  if(!rows.length) {
    console.log('Waiting for exact 4.6.0 build 46008. Records with this build number: '+p.data.length);
    let uploads;
    try{uploads=await api(prefix+'/buildUploads?limit=100')}catch(e){console.log('Optional upload status is unavailable: '+e.message)}
    for(const {attributes:a} of uploads?.data||[]){
      if(String(a.cfBundleVersion)!==flag.build || a.cfBundleShortVersionString!==flag.version)continue;
      const state=a.state?.state||a.state;
      const messages=(a.state?.errors||[]).map(e=>String(e.code||'').replace(/[^a-zA-Z0-9._-]/g,'')).join(',');
      console.log('Build upload 46008: '+(typeof state==='string'?state:'pending')+' '+messages);
      assert(!['FAILED','INVALID'].includes(state),'Apple build upload failed');
    }
    return false;
  }
  assert.equal(rows.length,1);
  const a=rows[0].attributes;
  console.log('Apple status 4.6.0 (46008): '+a.processingState+' '+a.buildAudienceType+' expired='+a.expired+' exportFlag='+a.usesNonExemptEncryption);
  if(a.processingState==='PROCESSING')return false;
  console.log('Apple reported uploadedDate='+a.uploadedDate+' verified interval '+run.created_at+' through '+run.confirmedAt);
  checkBuild(p,flag,run);
  return true;
}
async function main(mode){
  assert(['inspect','wait','submit'].includes(mode));
  const commit={head:checkFiles(),flag};
  const run=await verify(commit);
  if(mode==='inspect'){await inspect(run);return}
  for(let n=0;!(await inspect(run));n++){
    assert(mode==='wait' && n<60,'Processing has not finished; no submission');
    await sleep(45000);
  }
  await verify(commit);
  if(mode==='submit'){
    const jobs=await github('/actions/runs/'+Number(process.env.GITHUB_RUN_ID)+'/jobs?filter=latest');
    assert(jobs.jobs.some(j=>j.name==='confirm' && j.conclusion==='success' && j.steps.some(s=>s.name==='Confirm processing and internal testers' && s.conclusion==='success')),'Missing successful recheck');
  }
  console.log('Checking 4.5.0 store listing and 4.6.0 eligibility');
  await submit({api:asc,flag,run,commit,verify,write:mode==='submit'});
}
module.exports={flag,verify,inspect};
if(require.main===module)main(process.argv[2]).catch(e=>{console.error('Release stopped: '+e.message.slice(0,320));process.exitCode=1});
