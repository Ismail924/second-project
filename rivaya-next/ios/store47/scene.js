(async function(){
const scene='__SCENE__';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const q=s=>document.querySelector(s);
const tap=async(sel,delay=190)=>{const a=q(sel);if(!a)throw Error('Missing '+sel+' in '+currentView);a.click();if(document.activeElement?.matches('.ik-pick,.ik-fox'))document.activeElement.blur();await wait(delay)};
const nav=(v,m)=>tap('[data-nav="'+v+'"]',m);
const pick=(i,m)=>tap('[data-ik="pick"][data-i="'+i+'"]',m);
try{
await wait(1800);if(state.activity.steps!==6480)window.rivayaHealthForeground();
for(let i=0;i<80&&state.activity.steps!==6480;i++)await wait(100);
if(typeof state==='undefined')throw Error('state undefined');
if(!q('.ik-read'))throw Error('no step button');
if(state.activity.steps!==6480)throw Error('steps '+state.activity.steps+' '+window.rivayaStepsStatus());
if(scene==='gallery'){await tap('[data-ik="open"]');await pick(2);}
if(scene==='journey'){await nav('journey',1200)}
if(scene==='activity'){await nav('activity')}
if(scene==='plan'){await nav('plan');await tap('[data-filter="goals"]')}
if(scene==='progress'){await nav('progress')}
if(scene==='all'){await nav('plan')}
if(scene==='done'){await tap('[data-nx="check"][data-id="h3"]',720)}
if(scene==='luna'){await tap('[data-ik="open"]');await pick(2);await tap('[data-ik="apply"]')}
if(scene==='journey'&&!q('.ik-here')){window.rivayaHealthForeground();await wait(2000)}
await wait(850);
document.title=(__errors.length?'ERR_':'OK_')+JSON.stringify({scene,view:currentView,w:innerWidth,h:innerHeight,dpr:devicePixelRatio,errors:__errors,text:q('#view').innerText.slice(0,440)});
}catch(e){document.title='ERR_'+JSON.stringify({error:e.message,seen:__errors,txt:q('#view')?.innerText.slice(0,100)})}
})();
