#!/usr/bin/env node
'use strict';

// One release only. No package installation, no export answers, no edits to an
// existing version, screenshots, other drafts, review items, or signing profiles.
// Use --check for read-only inspection. --submit is the only mode that writes.
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { createPrivateKey, sign } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');

const repo = 'Ismail924/second-project';
const uploadBranch = 'release/rivaya-4.5.0-archive-testflight';
const reviewBranch = 'release/rivaya-4.6.0-iskra';
const flagPath = 'rivaya-next/ios/release-4.6.0.json';
const iosVersion = '4.6.0';
const appId = '6823716293';
const bundle = 'app.rivaya.smart01';
const ascHost = 'https://api.appstoreconnect.apple.com';
const gitHost = 'https://api.github.com';
const notes = {
  ru: 'На экране «Сегодня» появилась Искра. Шаги видны с первого запуска после разрешения на чтение из Apple Health. Откройте карту, чтобы увидеть свой путь по пяти локациям. Шаги сверх дневной цели тоже идут в зачёт. В совместную цель теперь можно пригласить по ссылке или коду.',
  en: 'Meet Iskra on the redesigned Today screen. Allow RIVAYA to read steps from Apple Health to see your count from the first launch. Open the map to explore five destinations. Steps beyond your daily goal count toward the journey too. Invite others to a shared goal with a link or a code.'
};

function requireTrue(ok, message) {
  if (!ok) throw new Error(message);
}
function env(key) {
  requireTrue(process.env[key], 'Missing environment variable ' + key);
  return process.env[key];
}
function git(...args) {
  return execFileSync('git', args, {cwd: __dirname, encoding: 'utf8'}).trim();
}
function parseFlag(raw) {
  const x = JSON.parse(raw);
  requireTrue(Object.keys(x).sort().join(',') === 'build,run_id,sha,version' &&
    x.version === iosVersion && typeof x.build === 'string' && /^[1-9]\d{4,9}$/.test(x.build) &&
    Number(x.build) > 46006 && typeof x.sha === 'string' && /^[a-f0-9]{40}$/.test(x.sha) &&
    Number.isSafeInteger(x.run_id) && x.run_id > 0, 'Invalid 4.6.0 release flag');
  return x;
}
function releaseCommit() {
  const head = git('rev-parse', 'HEAD');
  const flag = parseFlag(git('show', 'HEAD:' + flagPath));
  requireTrue(git('show', '--no-patch', '--format=%P', 'HEAD') === flag.sha,
    'The release flag must be the immediate child of the uploaded revision');
  requireTrue(git('diff', '--name-status', '--no-renames', flag.sha, head, '--', ':/') === 'A\t' + flagPath,
    'The trigger commit must only add the release flag');
  requireTrue(!git('status', '--porcelain', '--untracked-files=no', '--', ':/'), 'Local tracked edits detected');
  if (process.env.GITHUB_ACTIONS === 'true') {
    const e = JSON.parse(fs.readFileSync(env('GITHUB_EVENT_PATH'), 'utf8'));
    requireTrue(env('GITHUB_EVENT_NAME') === 'push' && env('GITHUB_REPOSITORY') === repo &&
      env('GITHUB_REF') === 'refs/heads/' + reviewBranch && env('GITHUB_SHA') === head &&
      e.before === flag.sha && e.after === head && !e.created && !e.deleted && !e.forced,
      'Unexpected release event');
  }
  return {head, flag};
}

function appleToken() {
  const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
  const key = createPrivateKey(Buffer.from(env('ASC_KEY_P8_BASE64'), 'base64'));
  const now = Math.floor(Date.now() / 1000);
  const input = b64({alg:'ES256', kid:env('ASC_KEY_ID'), typ:'JWT'}) + '.' +
    b64({iss:env('ASC_ISSUER_ID'), iat:now - 15, exp:now + 720, aud:'appstoreconnect-v1'});
  return input + '.' + sign('sha256', Buffer.from(input),
    {key, dsaEncoding:'ieee-p1363'}).toString('base64url');
}
async function request(host, path, method = 'GET', body) {
  const url = new URL(path, host);
  const apple = host === ascHost;
  requireTrue(url.origin === host && (apple ? url.pathname.startsWith('/v1/') :
    host === gitHost && url.pathname.startsWith('/repos/' + repo + '/')), 'Unexpected API endpoint');
  const token = apple ? appleToken() : env('GITHUB_TOKEN');
  const res = await fetch(url, {
    method, redirect:'error', signal:AbortSignal.timeout(45000),
    headers:{Accept:'application/json', 'Content-Type':'application/json', Authorization:'Bearer ' + token},
    body:body ? JSON.stringify(body) : undefined
  });
  const result = await res.text();
  let json;
  try { json = result ? JSON.parse(result) : {}; } catch { throw new Error('Unreadable response from ' + url.pathname); }
  if (!res.ok) {
    // Don't log arbitrary response data, request headers, payloads, or tokens.
    const codes = (json.errors || []).map(x => String(x.code || '').replace(/[^\w.-]/g, '')).join(',');
    throw new Error(method + ' ' + url.pathname + ' HTTP ' + res.status + ' ' + codes);
  }
  return json;
}
const github = path => request(gitHost, '/repos/' + repo + path);
async function verifyRun({head, flag}, get = github) {
  const branch = await get('/git/ref/heads/' + reviewBranch);
  requireTrue(branch.object?.sha === head, 'The release branch has moved');
  const r = await get('/actions/runs/' + flag.run_id);
  requireTrue(r.id === flag.run_id && r.event === 'push' && r.status === 'completed' && r.conclusion === 'success' &&
    r.head_branch === uploadBranch && r.head_sha === flag.sha && r.head_repository?.full_name === repo &&
    r.path === '.github/workflows/rivaya-45-testflight.yml' && Number.isSafeInteger(r.run_number) &&
    String(46000 + r.run_number) === flag.build, 'TestFlight workflow, source or build mismatch');
  const jobs = await get('/actions/runs/' + flag.run_id + '/jobs?filter=latest');
  const job = jobs.jobs.find(j => j.name === 'preflight-and-testflight' && j.conclusion === 'success');
  for (const step of ['Sign and upload to INTERNAL TestFlight only','Confirm processing and internal testers']) {
    requireTrue(job?.steps?.some(s => s.name === step && s.conclusion === 'success'), 'Unconfirmed step: ' + step);
  }
  console.log('Verified TestFlight run ' + r.id + ', revision ' + flag.sha + ', build ' + flag.build);
  return r;
}
const state = v => v.attributes.appVersionState || v.attributes.appStoreState;
const released = s => ['READY_FOR_DISTRIBUTION','READY_FOR_SALE'].includes(s);
const relation = (type,id) => ({data:{type,id}});
const asc = (path, method, data) => request(ascHost, path, method, data);
async function list(api, path) {
  const all = [];
  for (let count = 0; path; count++) {
    requireTrue(count < 30, 'Unexpected pagination depth');
    const page = await api(path);
    requireTrue(Array.isArray(page.data), 'Missing response list');
    all.push(...page.data);
    path = page.links?.next;
  }
  return all;
}
function checkBuild(payload, flag, run) {
  requireTrue(!payload.links?.next, 'Ambiguous build list');
  const matches = payload.data.filter(b => {
    const relationId = b.relationships?.preReleaseVersion?.data?.id;
    const train = payload.included?.find(item => item.type === 'preReleaseVersions' && item.id === relationId);
    return b.attributes.version === flag.build && train?.attributes.version === iosVersion &&
      train.attributes.platform === 'IOS';
  });
  requireTrue(matches.length === 1, 'Expected exactly one matching iOS build');
  const a = matches[0].attributes;
  requireTrue(a.processingState === 'VALID' && a.expired === false &&
    a.buildAudienceType === 'APP_STORE_ELIGIBLE', 'Build is not valid for App Store submission');
  requireTrue(a.usesNonExemptEncryption === false, 'Check export compliance in App Store Connect. No declaration submitted.');
  const uploaded = Date.parse(a.uploadedDate);
  requireTrue(uploaded >= Date.parse(run.created_at) - 5 * 60000 &&
    uploaded <= Date.parse(run.confirmedAt || run.updated_at) + 5 * 60000, 'Build upload time is outside the verified workflow');
  console.log('Apple confirms eligible VALID iOS ' + iosVersion + ' build ' + flag.build);
  return matches[0].id;
}

function publicVersion(versions) {
  // Older versions can also be marked ready for distribution. Only the exact
  // public predecessor may serve as our source of localized screenshots.
  const live = versions.filter(v => released(state(v)) && v.attributes.versionString === '4.5.0');
  for (const v of versions) {
    const s = state(v), ver = v.attributes.versionString;
    console.log('Store inventory ' + ver + ' ' + s + ' ' + (v.attributes.appStoreState || ''));
    requireTrue(v.attributes.platform === 'IOS' && ver !== iosVersion, '4.6.0 already exists or platform mismatch; leaving it untouched');
    requireTrue(released(s) || ['REPLACED_WITH_NEW_VERSION','REMOVED_FROM_SALE','DEVELOPER_REMOVED_FROM_SALE'].includes(s),
      'Existing iOS version ' + ver + ' is ' + s + '. No draft or submission changed.');
    if(ver !== '4.5.0')requireTrue(/^\d+(?:\.\d+){0,2}$/.test(ver) && ver.localeCompare('4.5.0','en',{numeric:true})<0, 'Unexpected newer version');
  }
  requireTrue(live.length === 1 && /^4\.5\.\d+$/.test(live[0].attributes.versionString),
    'Expected the current RIVAYA 4.5.x public version. Inspect App Store Connect.');
  console.log('Public iOS ' + live[0].attributes.versionString + ' ' + state(live[0]));
  return live[0];
}
async function checkReviews(api) {
  const all = await list(api, '/v1/apps/' + appId + '/reviewSubmissions?limit=100');
  const busy = all.filter(s => (!s.attributes.platform || s.attributes.platform === 'IOS') &&
    !['COMPLETE','CANCELED'].includes(s.attributes.state));
  if(busy.length)console.log('Other review states: '+busy.map(s=>s.attributes.state).join(','));
  requireTrue(!busy.length, 'Existing review or unsent review draft. Nothing will be canceled or submitted alongside it.');
}
async function screenshots(api, id) {
  const locales = await list(api, '/v1/appStoreVersions/' + id + '/appStoreVersionLocalizations?limit=100');
  const gallery = [];
  for (const l of locales) {
    const locale = l.attributes.locale;
    const sets = await list(api, '/v1/appStoreVersionLocalizations/' + l.id + '/appScreenshotSets?limit=100');
    for (const set of sets) {
      const type = set.attributes.screenshotDisplayType;
      const shots = await list(api, '/v1/appScreenshotSets/' + set.id + '/appScreenshots?limit=100');
      if (!shots.length) continue;
      const files = shots.map(({attributes:a}) => {
        requireTrue(a.assetDeliveryState?.state === 'COMPLETE' && a.fileName, 'Unready screenshot in ' + locale + ' ' + type);
        return [a.fileName,a.fileSize,a.sourceFileChecksum];
      });
      console.log(locale + ' ' + type + ' – ' + files.length + ' processed screenshots');
      gallery.push({locale,type,files});
    }
  }
  return {locales, gallery:gallery.sort((a,b) => (a.locale+a.type).localeCompare(b.locale+b.type))};
}
function readyGallery(view) {
  return view.gallery.some(s => s.type.startsWith('APP_IPHONE_')) &&
    view.locales.some(l => /^ru\b/i.test(l.attributes.locale)) &&
    view.locales.every(l => /^(ru|en)\b/i.test(l.attributes.locale));
}
function inherited(publicShots, draft) {
  const locales = x => x.locales.map(l => l.attributes.locale).sort();
  return JSON.stringify(locales(draft)) === JSON.stringify(locales(publicShots)) &&
    JSON.stringify(draft.gallery) === JSON.stringify(publicShots.gallery);
}
async function poll(fn, description, attempts = 12) {
  for (let n = 0; n < attempts; n++) {
    const result = await fn();
    if (result) return result;
    if (n + 1 < attempts) await sleep(10000);
  }
  throw new Error(description + '. Inspect App Store Connect. Do not retry writes blindly.');
}
async function submit({api,flag,run,commit,verify,write}) {
  const app = (await api('/v1/apps/' + appId)).data;
  requireTrue(app.id === appId && app.attributes.bundleId === bundle, 'Wrong RIVAYA app');
  const q = new URLSearchParams({'filter[app]':appId, 'filter[version]':flag.build, include:'preReleaseVersion',
    'fields[builds]':'version,processingState,expired,uploadedDate,buildAudienceType,usesNonExemptEncryption,preReleaseVersion', limit:'50'});
  const selected = checkBuild(await api('/v1/builds?' + q),flag,run);
  const versions = await list(api,'/v1/apps/' + appId + '/appStoreVersions?filter%5Bplatform%5D=IOS&limit=100');
  const current = publicVersion(versions);
  await checkReviews(api);
  const original = await screenshots(api,current.id);
  requireTrue(readyGallery(original), 'Verify the public iPhone screenshots and supported ru/en localizations');
  if (!write) { console.log('Read-only checks finished. No changes were made.'); return; }
  await verify(commit);

  // Every modification below is scoped to IDs returned by this invocation.
  // Never reuse, rename, delete, or withdraw someone else's version or review.
  const v = (await api('/v1/appStoreVersions','POST',{data:{type:'appStoreVersions',
    attributes:{platform:'IOS',versionString:iosVersion,releaseType:'AFTER_APPROVAL'},
    relationships:{app:relation('apps',appId)}}})).data;
  requireTrue(v?.id && v.attributes.versionString === iosVersion && v.attributes.platform === 'IOS' &&
    v.attributes.releaseType === 'AFTER_APPROVAL' && state(v) === 'PREPARE_FOR_SUBMISSION', 'Unexpected new iOS version');
  const resource = '/v1/appStoreVersions/' + v.id;
  console.log('Created iOS ' + iosVersion + ' for automatic release after approval');
  const draft = await poll(async () => {
    const d = await screenshots(api,v.id);
    return inherited(original,d) && d;
  }, 'Screenshots were not inherited intact');
  for (const loc of draft.locales) {
    const lang = loc.attributes.locale.split('-')[0].toLowerCase();
    const whatsNew = notes[lang];
    requireTrue(whatsNew, 'No localized release notes for ' + lang);
    const patched = await api('/v1/appStoreVersionLocalizations/' + loc.id,'PATCH',{
      data:{type:'appStoreVersionLocalizations',id:loc.id,attributes:{whatsNew}}
    });
    requireTrue(patched.data?.attributes?.whatsNew === whatsNew, 'Release notes were not confirmed');
  }
  await api(resource + '/relationships/build','PATCH',relation('builds',selected));
  const exactVersion = async () => {
    const item = (await api(resource + '?include=build')).data;
    requireTrue(item.id === v.id && item.attributes.releaseType === 'AFTER_APPROVAL' &&
      item.attributes.versionString === iosVersion && item.attributes.platform === 'IOS', 'The version has changed');
    const linked = item.relationships?.build?.data?.id;
    if (linked) requireTrue(linked === selected, 'Unexpected build was attached');
    return linked && state(item);
  };
  await poll(async () => (await exactVersion()) === 'PREPARE_FOR_SUBMISSION','Could not verify the attached build');
  await checkReviews(api);
  const review = (await api('/v1/reviewSubmissions','POST',{data:{type:'reviewSubmissions',
    attributes:{platform:'IOS'},relationships:{app:relation('apps',appId)}}})).data;
  requireTrue(review?.id && review.attributes.state === 'READY_FOR_REVIEW', 'Unexpected state for new review');
  const url = '/v1/reviewSubmissions/' + review.id;
  const item = (await api('/v1/reviewSubmissionItems','POST',{data:{type:'reviewSubmissionItems',
    relationships:{reviewSubmission:relation('reviewSubmissions',review.id),appStoreVersion:relation('appStoreVersions',v.id)}}})).data;
  requireTrue(item?.id,'Review item missing');
  await poll(async () => (await exactVersion()) === 'READY_FOR_REVIEW','Version is not ready for review');
  await verify(commit);
  const items = await list(api,url + '/items?include=appStoreVersion&limit=100');
  requireTrue(items.length === 1 && items[0].id === item.id && items[0].relationships?.appStoreVersion?.data?.id === v.id,
    'Unrelated review items detected. Submission stopped.');
  const result = await api(url,'PATCH',{data:{type:'reviewSubmissions',id:review.id,attributes:{submitted:true}}});
  requireTrue(result.data?.id === review.id,'Submission status not confirmed');
  const status = await poll(async () => {
    const itemState = await exactVersion();
    return ['WAITING_FOR_REVIEW','IN_REVIEW','PENDING_APPLE_RELEASE','PROCESSING_FOR_DISTRIBUTION',
      'PROCESSING_FOR_APP_STORE','READY_FOR_SALE','READY_FOR_DISTRIBUTION'].includes(itemState) && itemState;
  }, 'Review request sent, but Apple has not confirmed the version state');
  console.log('Apple status for RIVAYA ' + iosVersion + ' (' + flag.build + '): ' + status);
}
async function main(mode) {
  requireTrue(['--check','--submit','--verify-trigger'].includes(mode), 'Expected --check, --submit or --verify-trigger');
  const commit = releaseCommit();
  const run = await verifyRun(commit);
  if (mode === '--verify-trigger') return;
  await submit({api:asc,flag:commit.flag,run,commit,verify:verifyRun,write:mode === '--submit'});
}
if (require.main === module) {
  main(process.argv[2] || '--check').catch(err => {
    console.error('Release stopped. ' + err.message);
    process.exitCode = 1;
  });
}
module.exports = {asc,github,parseFlag,releaseCommit,verifyRun,checkBuild,publicVersion,submit};
