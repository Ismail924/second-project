'use strict';
// This driver and the fixtures next to it live outside all application targets.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync,spawn}=require('node:child_process');
const {setTimeout:sleep}=require('node:timers/promises');
const check=(condition,detail)=>{if(!condition)throw Error(detail)};
const scenes=['today','gallery','journey','activity','plan','progress'];
const bundle='app.rivaya.smart01';
function replaceOnce(src,needle,replacement){
  check(src.split(needle).length===2,'Unexpected injection point '+needle.slice(0,55));
  return src.replace(needle,()=>replacement);
}
function prepare(temp,fixtures=__dirname){
  check(fs.existsSync(path.join(temp,'.simulator-copy')) && path.basename(temp)==='rivaya-next','Isolated copy required');
  const swift=path.join(temp,'ios/Sources/App.swift'), assets=path.join(temp,'app/src/main/assets');
  const file=path.join(assets,'index.html');
  const text=f=>fs.readFileSync(f,'utf8');
  let s=text(swift),doc=text(file);
  const marker='    private var web: WKWebView!';
  s=replaceOnce(s,marker,marker+`
    #if !targetEnvironment(simulator)
    #error("Capture fixture must never be built for a device")
    #endif
    private var captureDir: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    }
    private func awaitCaptureStart(_ remaining: Int) {
        guard remaining > 0 else { return }
        if FileManager.default.fileExists(atPath: captureDir.appendingPathComponent("rv-go").path) {
            web.evaluateJavaScript("window.rvCaptureGo(); void 0", completionHandler: nil)
        } else {
            DispatchQueue.main.asyncAfter(deadline: .now()+0.05) { [weak self] in
                self?.awaitCaptureStart(remaining - 1)
            }
        }
    }`);
  s=replaceOnce(s,'configuration.websiteDataStore = .default()',`configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.add(self, name: "rvCapture")
        let which = ProcessInfo.processInfo.environment["RIVAYA_CAPTURE_SCENE"] ?? UserDefaults.standard.string(forKey: "rvCaptureScene") ?? ""
        guard ["today","gallery","journey","activity","plan","progress","movie"].contains(which) else { return }
        let setup = "window.rvCaptureScene='" + which + "';"
        configuration.userContentController.addUserScript(WKUserScript(source: setup, injectionTime: .atDocumentStart, forMainFrameOnly: true))`);
  const method='    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {';
  s=replaceOnce(s,method,method+`
        // Dedicated fresh simulator. No application services, HealthKit, remote or device writes.
        guard message.name == "rvCapture", message.frameInfo.isMainFrame,
              web.url?.isFileURL == true,
              let info = message.body as? [String: String], let stage = info["stage"],
              ["error","ready","armed","recording","done"].contains(stage),
              let data = try? JSONSerialization.data(withJSONObject: info) else { return }
        try? data.write(to: captureDir.appendingPathComponent("rv-" + stage + ".json"), options: .atomic)
        if stage == "armed" { awaitCaptureStart(1200) }
        return
        #if !targetEnvironment(simulator)`);
  const close='        switch action {';
  const start=s.indexOf(close);
  check(start>0,'Missing bridge switch');
  // Keep the original non-simulator handler syntactically complete in the excluded branch.
  const next=s.indexOf('\n    }',start);
  check(next>start,'No handler boundary');
  s=s.slice(0,next)+'\n        #endif'+s.slice(next);
  const seed=text(path.join(fixtures,'seed.js'));
  const still=replaceOnce(text(path.join(fixtures,'scene.js')),"'__SCENE__'",'window.rvCaptureScene');
  const movie=replaceOnce(text(path.join(fixtures,'movie.js')),"document.title='ROLL';",`
    await new Promise(resolve=>{window.rvCaptureGo=resolve; cue('armed')});
    cue('recording');
    document.title='ROLL';`);
  const code=`(()=>{
    'use strict';
    const cue=(stage,info='')=>window.webkit.messageHandlers.rvCapture.postMessage({stage,info:String(info).slice(0,640),scene:window.rvCaptureScene,ts:String(Date.now())});
    try{
      const timer=setInterval(()=>{
        const title=document.title;
        if(title.startsWith('ERR_')||window.__errors?.length){clearInterval(timer);cue('error',title+' '+JSON.stringify(window.__errors));}
        else if(title.startsWith('OK_')){clearInterval(timer);cue('ready',title)}
        else if(window.rvFinished){clearInterval(timer);cue('done')}
      },50);
      if(window.rvCaptureScene==='movie'){
        ${movie}
      } else {
        ${still}
      }
    }catch(error){cue('error',error.message)}
  })();`;
  new Function(code);
  new Function(seed);
  // Seed the real document after the WKWebView bridge is installed, before app bootstrap.
  doc=replaceOnce(doc,'<head>','<head>\n  <script src="rv-sim-seed.js"></script>');
  doc=replaceOnce(doc,'</body>','<script src="rv-sim-driver.js"></script>\n</body>');
  fs.writeFileSync(swift,s);
  fs.writeFileSync(file,doc);
  fs.writeFileSync(path.join(assets,'rv-sim-seed.js'),seed);
  fs.writeFileSync(path.join(assets,'rv-sim-driver.js'),code);
}
function sim(...args){
  return execFileSync('xcrun',['simctl',...args],{encoding:'utf8',timeout:90000,maxBuffer:16000000}).trim();
}
function create(){
  const {devicetypes,runtimes}=JSON.parse(sim('list','-j'));
  const ios=runtimes.filter(x=>x.isAvailable && x.identifier.includes('.iOS-') && parseInt(x.version)===18)
    .sort((a,b)=>b.version.localeCompare(a.version,'en',{numeric:true}));
  for(const runtime of ios){
    for(const device of ['iPhone 16 Pro Max','iPhone 17 Pro Max']){
      const type=devicetypes.find(t=>t.name===device);
      if(!type)continue;
      try{
        const udid=sim('create','RIVAYA-Capture-'+process.pid,type.identifier,runtime.identifier);
        console.error('Selected '+device+' iOS '+runtime.version);
        return udid;
      }catch{}
    }
  }
  throw Error('Installed iOS 18 runtime did not support iPhone 16 Pro Max');
}
function videoInfo(file){
  return JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file],{encoding:'utf8'}));
}
function encode(raw,file,elapsed){
  const info=videoInfo(raw),v=info.streams.find(x=>x.codec_type==='video');
  const duration=+info.format.duration;
  check(v && +v.width/+v.height>0.44 && +v.width/+v.height<0.49 && duration>=21 && duration<60,'Invalid raw capture: '+duration);
  // Discard recorder startup time, measured from the end of the app-controlled sequence.
  const trim=Math.max(0,duration-elapsed);
  console.log('Recording '+duration+' s. Discarding '+trim.toFixed(3)+' s of startup.');
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',raw,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo',
    '-map','0:v:0','-map','1:a:0','-map_metadata','-1','-vf','setpts=PTS-STARTPTS,trim=start='+trim.toFixed(4)+
    ',setpts=PTS-STARTPTS,fps=30,scale=886:1920:flags=lanczos,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=3',
    '-c:v','libx264','-preset','medium','-profile:v','high','-level:v','4.0','-refs','3','-g','60',
    '-b:v','11M','-maxrate','11M','-minrate','11M','-bufsize','22M','-x264-params','nal-hrd=cbr:force-cfr=1',
    '-c:a','aac','-b:a','256k','-ac','2','-ar','48000','-movflags','+faststart','-t','23',file],{stdio:'inherit',timeout:360000});
  const result=videoInfo(file);
  const out=result.streams.find(x=>x.codec_type==='video'),a=result.streams.find(x=>x.codec_type==='audio');
  check(out.width===886&&out.height===1920&&out.level<=40&&out.codec_name==='h264'&&
    +out.nb_frames===690&&out.avg_frame_rate==='30/1'&&+result.format.duration>=22.98&&+result.format.duration<23.1&&
    a.codec_name==='aac'&&a.channels===2&&+a.sample_rate===48000,'Preview encode verification failed');
  console.log('Verified preview.mp4 at '+out.bit_rate+' bps, 690 frames, AAC stereo.');
}
async function capture(udid,tmp,out){
  check(/^[A-Fa-f0-9-]{36}$/.test(udid),'Missing simulator UDID');
  const docs=path.join(sim('get_app_container',udid,bundle,'data'),'Documents');
  fs.mkdirSync(docs,{recursive:true});
  const marker=stage=>path.join(docs,'rv-'+stage+'.json');
  const go=path.join(docs,'rv-go');
  const targets=scenes.map((s,i)=>'0'+(i+1)+'-'+s+'.png');
  for(const name of [...targets,'preview.mp4'])check(!fs.existsSync(path.join(out,name)),'Use a fresh output directory');
  const start=scene=>{
    for(const f of [go,...['ready','armed','recording','done','error'].map(marker)])fs.rmSync(f,{force:true});
    console.log('Starting '+scene);
    process.env.SIMCTL_CHILD_RIVAYA_CAPTURE_SCENE=scene;
    try{sim('launch',udid,bundle,'-AppleLanguages','(ru)','-AppleLocale','ru_RU','-rvCaptureScene',scene)}
    finally{delete process.env.SIMCTL_CHILD_RIVAYA_CAPTURE_SCENE}
  };
  const wait=async(scene,stage,seconds=70)=>{
    const deadline=Date.now()+seconds*1000;
    while(Date.now()<deadline){
      if(fs.existsSync(marker('error'))){
        const err=JSON.parse(fs.readFileSync(marker('error'),'utf8'));
        throw Error('App error in '+scene+': '+String(err.info).slice(0,320));
      }
      if(fs.existsSync(marker(stage))){
        const ack=JSON.parse(fs.readFileSync(marker(stage),'utf8'));
        check(ack.scene===scene&&ack.stage===stage,'Mismatched simulator cue');
        return ack;
      }
      await sleep(100);
    }
    throw Error('Timed out waiting for '+scene+' '+stage);
  };
  const hashes=new Set();
  for(let i=0;i<scenes.length;i++){
    const name=targets[i],scene=scenes[i];
    start(scene);
    const ack=await wait(scene,'ready');
    console.log('Ready '+scene+': '+ack.info.slice(0,160).replaceAll('\n',' '));
    await sleep(550);
    const file=path.join(out,name);
    sim('io',udid,'screenshot','--type=png','--mask=ignored',file);
    const b=fs.readFileSync(file);
    check(b.length>50000 && b.readUInt32BE(16)===1320 && b.readUInt32BE(20)===2868,'Unexpected screenshot '+name);
    const digest=require('node:crypto').createHash('sha256').update(b).digest('hex');
    check(!hashes.has(digest),'Repeated screenshot '+name);
    hashes.add(digest);
    sim('terminate',udid,bundle);
    await sleep(300);
  }
  start('movie');
  await wait('movie','armed');
  const raw=path.join(tmp,'sim.mov');
  const recorder=spawn('xcrun',['simctl','io',udid,'recordVideo','--codec=h264','--mask=ignored',raw],
    {stdio:['ignore','pipe','pipe']});
  let log='';
  for(const pipe of [recorder.stdout,recorder.stderr])pipe.on('data',d=>{log=(log+d).slice(-4096)});
  const exited=new Promise((resolve,reject)=>{recorder.once('error',reject);recorder.once('close',resolve)});
  let elapsed=0;
  try {
    for(let i=0;i<40&&!/Recording started|Recording to/i.test(log)&&recorder.exitCode===null;i++)await sleep(100);
    check(recorder.exitCode===null && !recorder.signalCode,'Recorder stopped: '+log);
    await sleep(1250);
    fs.writeFileSync(go,'begin',{flag:'wx'});
    const began=await wait('movie','recording',10);
    const done=await wait('movie','done',38);
    const span=(Number(done.ts)-Number(began.ts))/1000;
    check(span>=22.4&&span<=24.5,'Simulator missed timing cues: '+span);
    await sleep(800);
    elapsed=(Date.now()-Number(began.ts))/1000;
    check(elapsed>=23 && elapsed<26,'Unexpected host clock drift');
  } finally {
    if(recorder.exitCode===null)recorder.kill('SIGINT');
    const timer=setTimeout(()=>recorder.kill('SIGKILL'),30000);
    try{await exited}finally{clearTimeout(timer)}
  }
  check(fs.existsSync(raw)&&fs.statSync(raw).size>50000,'Simulator recording failed: '+log);
  sim('terminate',udid,bundle);
  fs.copyFileSync(raw,path.join(out,'sim.mov'));fs.writeFileSync(path.join(out,'elapsed.txt'),String(elapsed));
}
async function main(mode,...args){
  if(mode==='prepare')return prepare(...args);
  if(mode==='create'){console.log(create());return}
  if(mode==='capture')return capture(...args);
  throw Error('Unknown simulator driver command');
}
module.exports={prepare,encode};
if(require.main===module)main(...process.argv.slice(2)).catch(e=>{console.error(e.message.slice(0,2000));process.exitCode=1});
