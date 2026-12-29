#!/bin/bash
# Smoke-test the compiled native bridge in a disposable simulator. Only modify a copy.
set -euo pipefail
test -z "${ASC_KEY_P8_BASE64:-}"
app="$RUNNER_TEMP/Walk.app"
ditto rivaya-next/ios/build/Build/Products/Debug-iphonesimulator/Rivaya.app "$app"
test -f "$app/assets/friends.js"
for part in morning day night; do find "$app/PlugIns" -name "iskra-$part.jpg" | grep -q .
done
for i in 1 2 3 4 5 6; do find "$app/PlugIns" -name "hero$i.webp" | grep -q .
done
node - "$app/assets" <<'NODE'
const fs=require('node:fs'),path=process.argv[2]+'/';
const index=path+'index.html',seed=fs.readFileSync('rivaya-next/ios/store47/seed.js','utf8');
fs.writeFileSync(path+'seed-sim.js','const realVault=VektorNative.friendsVault;\n'+seed+'\nVektorNative.friendsVault=realVault;');
fs.writeFileSync(index,fs.readFileSync(index,'utf8').replace('<script src="sync-core.js">','<script src="seed-sim.js"></script><script src="sync-core.js">').replace('</body>','<script src="test-sim.js"></script></body>'));
NODE
cat > "$app/assets/test-sim.js" <<'JS'
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 async function wait(fn){
   for(let i=0;i<200;i++){if(fn())return;await pause(150)}
   throw Error('Simulator timeout '+String(fn).slice(0,95));
 }
 async function tap(name){
   const el=()=>document.querySelector('[data-fr="'+name+'"]');
   await wait(el);el().click();await pause(350);
 }
 await wait(()=>window.rivayaStepsStatus?.()==='ready');
 await tap('walk');await tap('new');await tap('create');await tap('invite');
 await wait(()=>document.querySelector('[data-fr-output]')?.value?.startsWith('rivaya://walk/'));
 const url=document.querySelector('[data-fr-output]').value;
 const verify=params=>new Promise(resolve=>{
    const f=window.rivayaOnFriendsVault;
    window.rivayaOnFriendsVault=raw=>{
      const r=JSON.parse(raw);
      if(r.id!==937001)return f(raw);
      window.rivayaOnFriendsVault=f;resolve(r.ok);
    };
    VektorNative.friendsVault(JSON.stringify({id:937001,action:'verify',scope:'guest',...params}));
 });
 const item=await RivayaWalk.unpack(url,verify,todayKey(),Date.now());
 if(item.p.total!==6480||item.r.days!==0||!item.invite)throw Error('Incorrect native invite');
 await tap('exit');await tap('race');
 const month=document.querySelector('[data-fr="days"][data-n="30"]');
 if(!month)throw Error('Missing calendar');month.click();
 await tap('new');await tap('create');await tap('result');
 await wait(()=>document.querySelector('[data-fr-output]'));
 const result=await RivayaWalk.unpack(document.querySelector('[data-fr-output]').value,verify,todayKey(),Date.now());
 if(result.p.total!==6480||result.r.days!==30||result.invite||window.__errors.length)throw Error('Incorrect total or runtime errors');
 VektorNative.friendsVault(JSON.stringify({id:937002,scope:'user:11223344-1122-1122-1122-112233445566',action:'write',data:'PASS: native WKWebView, isolated walking groups, 30 days, signed receipts'}));
})().catch(err=>window.webkit.messageHandlers.rivaya.postMessage({action:'debug',text:'Simulator failure '+err.message}));
JS
runtime=$(xcrun simctl list runtimes -j | node -e "const list=JSON.parse(require('fs').readFileSync(0,'utf8')).runtimes.filter(x=>x.isAvailable&&x.identifier.includes('.iOS-')&&parseInt(x.version)>=18).sort((a,b)=>b.version.localeCompare(a.version,'en',{numeric:true})); if(!list[0])throw Error('Missing iOS simulator runtime');console.log(list[0].identifier)")
echo "Testing walking links on $runtime"
udid=$(xcrun simctl create RV-Friends com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro-Max "$runtime")
trap 'xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true; xcrun simctl delete "$udid" || true' EXIT
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
f=$(xcrun simctl get_app_container "$udid" app.rivaya.smart01 data)
xcrun simctl launch "$udid" app.rivaya.smart01
proof="$f/Library/Application Support/RivayaFriends.v1/11223344-1122-1122-1122-112233445566/sessions.json"
for i in {1..150}; do
  if [[ -f "$proof" ]] && grep -q '^PASS:' "$proof"; then cat "$proof"; echo; exit 0; fi
  sleep 2
done
xcrun simctl spawn "$udid" log show --last 5m --style compact --predicate 'eventMessage CONTAINS "RIVAYA diagnostic:"' | tail -20 || true
echo "WKWebView integration test did not finish" >&2
exit 1
