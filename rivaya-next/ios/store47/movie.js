// Real app controls, seeded sample data. Run in the main document *after* bootstrap.
// 690 progressive frames at 30 fps. Poster at 5s = Luna in the seven-companion gallery.
(async function(){
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const q=s=>document.querySelector(s);
 const assert=(test,description)=>{if(!test)throw new Error(description)};
 try{
  await wait(1900);if(state.activity.steps!==6480)window.rivayaHealthForeground();
  for(let i=0;i<80&&state.activity.steps!==6480;i++)await wait(100);
  assert(state.activity.steps===6480&&q('.ik-read'),'No sample data');
  assert(!__errors.length,JSON.stringify(__errors));
  const warm=Array.from(new Set(['hero','hero0','hero1','hero2','hero3','hero4','hero5','hero6','pin2','map0','wide0']));
  await Promise.all(warm.map(name=>{const img=new Image();img.src='iskra/'+name+'.webp';return img.decode().catch(()=>{})}));
  await document.fonts.ready;
  await wait(100);
  document.title='ROLL';
  window.rvStart=performance.now();
  const at=async(ms)=>{await wait(Math.max(0,ms+window.rvStart-performance.now()))};
  const tap=async(ms,sel,idx=0)=>{
   await at(ms);
   const item=document.querySelectorAll(sel)[idx];
   assert(item,'Missing '+sel+' in '+currentView);
   const r=item.getBoundingClientRect();
   assert(r.width&&r.height&&r.top<innerHeight&&r.bottom>0,'Invisible '+sel);
   item.click();
   if(document.activeElement?.matches(".ik-pick,.ik-fox"))document.activeElement.blur();
   console.log('tap',ms,sel,currentView);
  };
  await tap(2300,'[data-ik="open"]');
  await tap(3250,'[data-ik="pick"][data-i="1"]');
  await tap(4250,'[data-ik="pick"][data-i="2"]');
  await tap(6000,'[data-ik="apply"]');
  await tap(7650,'[data-nav="journey"]');
  await tap(10900,'[data-nav="activity"]');
  await tap(12600,'[data-nx="step-day"]',3);
  await tap(14100,'.nav-item[data-nav="today"]');
  await tap(15200,'[data-nx="check"][data-id="h3"]');
  await tap(17500,'.nav-item[data-nav="plan"]');
  await tap(18500,'[data-filter="goals"]');
  await tap(20600,'.nav-item[data-nav="progress"]');
  await at(22600);
  assert(!__errors.length,JSON.stringify(__errors));
  assert(currentView==='progress','Wrong final view');
  window.rvFinished=true;
 }catch(e){document.title='ERR_'+JSON.stringify({error:e.message,seen:__errors,txt:q('#view')?.innerText.slice(0,100)})}
})();
