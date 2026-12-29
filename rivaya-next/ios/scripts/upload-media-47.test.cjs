'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {chunks,transfer,state,sync}=require('./upload-media-47.cjs');
const md5='0123456789abcdef0123456789abcdef', data=Buffer.from('test');
const op={url:'https://store-upload.apple.com/test?reservation=yes',method:'PUT',offset:0,length:4,requestHeaders:[{name:'Content-Type',value:'video/mp4'}]};
test('parts fully cover the file; no redirects, bearer tokens or unrelated hosts',async()=>{
  for(const delta of [{url:'http://store-upload.apple.com/x'},{url:'https://apple.com.fake.test/x'},{length:2},{offset:2},{method:'POST'},{requestHeaders:[{name:'Authorization',value:'Bearer bad'}]}]){
    assert.throws(()=>chunks([{...op,...delta}],data));
  }
  const seen=[];
  await transfer([{...op,length:2,offset:2},{...op,length:2}],data,async(url,r)=>{
    assert.equal(r.redirect,'error');assert.equal(r.credentials,'omit');assert.equal(r.headers.has('authorization'),false);
    assert.equal(r.headers.get('content-type'),'video/mp4');seen.push(r.body.toString());return {ok:true};
  });
  assert.deepEqual(seen,['te','st']);
});
test('video and poster states must both finish',()=>{
  const rec={attributes:{videoDeliveryState:{state:'COMPLETE'},previewFrameImage:{state:{state:'PROCESSING'}}}};
  assert.equal(state(rec),'PROCESSING');rec.attributes.previewFrameImage.state.state='FAILED';
  assert.throws(()=>state(rec));rec.attributes.previewFrameImage.state.state='COMPLETE';
  assert.equal(state(rec),'COMPLETE');
});
function mock(opts={}){
  const artists=['video','67','61'].flatMap(group=>Array.from({length:group==='video'?1:6},(_,i)=>({group,file:group+i,size:4,data,md5,remote:'rv470_'+group+'_'+i})));
  const writes=[], old={id:'old',attributes:{versionString:'4.6.0',platform:'IOS',appVersionState:'READY_FOR_DISTRIBUTION'}};
  const draft={id:'draft',attributes:{versionString:'4.7.0',platform:'IOS',appVersionState:opts.draft||'PREPARE_FOR_SUBMISSION'}};
  const next=()=>({id:'asset'+(++seq),attributes:{}});
  let seq=0,transfers=0;
  const sets={old:[],draft:[]},rows={};
  for(const type of ['67','61']){
    for(const v of ['old','draft']){
      const id=v+type;
      sets[v].push({id,attributes:{screenshotDisplayType:'APP_IPHONE_'+type}});
      rows[id]=Array.from({length:4},(_,i)=>({id:id+'-'+i,attributes:{fileName:'inherited'+i+'.png',sourceFileChecksum:'sum'+i,fileSize:123,assetDeliveryState:{state:'COMPLETE'}}}));
    }
  }
  if(opts.foreign)rows.draft61[2].attributes.fileName='someone-else.png';
  if(opts.shared)rows.draft61[0].id=rows.old61[0].id;
  const total=()=>Object.values(rows).flat();
  const api=async(url,method='GET',body={})=>{
    const p=url.split('?')[0],parts=p.split('/'),group=parts[2],id=parts[3],rel=parts[4];
    const record=total().find(x=>x.id===id);
    const ok=data=>({data:structuredClone(data)});
    if(method==='GET'){
      if(group==='apps' && rel==='appStoreVersions')return ok([old,draft]);
      if(group==='apps')return ok({id:'6823716293',attributes:{bundleId:'app.rivaya.smart01'}});
      if(group==='appStoreVersions' && rel)return ok([{id:id+'ru',attributes:{locale:'ru'}}]);
      if(group==='appStoreVersions')return ok(draft);
      if(group==='appStoreVersionLocalizations')return ok(sets[id.slice(0,-2)].filter(x=>rel==='appPreviewSets'?x.attributes.previewType:x.attributes.screenshotDisplayType));
      if(group.endsWith('Sets'))return ok(rows[id]);
      assert(record);
      return ok(record);
    }
    writes.push(method+' '+url);
    assert(!p.includes('old'));
    if(method==='POST' && group==='appPreviewSets'){
      assert.equal(body.data.relationships.appStoreVersionLocalization.data.id,'draftru');
      const set={id:'previewset',attributes:{...body.data.attributes}};
      sets.draft.push(set);rows[set.id]=[];return ok(set);
    }
    if(method==='POST'){
      const preview=group==='appPreviews';
      if(preview)assert.equal(body.data.attributes.mimeType,'video/mp4');
      const sid=Object.values(body.data.relationships)[0].data.id;
      const obj=next();
      obj.attributes={...body.data.attributes,uploadOperations:[op],[preview?'videoDeliveryState':'assetDeliveryState']:{state:'AWAITING_UPLOAD'}};
      rows[sid].unshift(obj);
      return ok(obj);
    }
    if(method==='PATCH' && group.endsWith('Sets')){
      rows[id]=body.data.map(d=>rows[id].find(x=>x.id===d.id));return ok(null);
    }
    if(method==='PATCH'){
      assert.equal(body.data.attributes.uploaded,true);
      assert.equal(body.data.attributes.sourceFileChecksum,md5);
      const a=record.attributes;
      a.sourceFileChecksum=md5;
      (a.videoDeliveryState||a.assetDeliveryState).state=opts.fail&&a.videoDeliveryState?'FAILED':opts.pending&&a.videoDeliveryState?'PROCESSING':'COMPLETE';
      if(opts.drift && a.fileName==='rv470_61_5')draft.attributes.appVersionState='IN_REVIEW';
      return ok(record);
    }
    if(method==='DELETE'){
      assert.equal(transfers,13);assert(record.attributes.fileName.startsWith('inherited'));
      const sid=id.split('-')[0];
      rows[sid]=rows[sid].filter(x=>x.id!==id);return ok(null);
    }
    throw Error('unexpected API');
  };
  return {cfg:{api,draft:'draft',mode:'apply',assets:artists,minutes:0,put:async()=>{transfers++}},writes,rows};
}
test('stage all 13 files, remove only 8 inherited draft screenshots, order and verify; rerun is idempotent',async()=>{
  const {cfg,writes,rows}=mock();
  await sync(cfg);assert.equal(writes.filter(x=>x.startsWith('DELETE')).length,8);
  assert.equal(rows.old67.length,4);assert.equal(rows.draft67.length,6);
  assert.deepEqual(rows.draft67.map(x=>x.attributes.fileName),cfg.assets.filter(x=>x.group==='67').map(x=>x.remote));
  const n=writes.length;
  await sync(cfg);await sync({...cfg,mode:'verify'});assert.equal(writes.length,n);
});
test('protect in-review versions, unknown draft images, live IDs, wrong draft ID',async()=>{
  for(const opts of [{draft:'IN_REVIEW'},{foreign:true},{shared:true},{other:true}]){
    const {cfg,writes}=mock(opts);if(opts.other)cfg.draft='another';
    await assert.rejects(sync(cfg));assert.deepEqual(writes,[]);
  }
});
test('keep inherited images untouched if processing pending, failed or version changed',async()=>{
  for(const opts of [{pending:true},{fail:true},{drift:true}]){
    const {cfg,writes}=mock(opts);await assert.rejects(sync(cfg));
    assert(!writes.some(x=>x.startsWith('DELETE')));
  }
});
test('verify never writes',async()=>{const {cfg,writes}=mock();await assert.rejects(sync({...cfg,mode:'verify'}));assert.deepEqual(writes,[])});
