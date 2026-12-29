/* Choose a companion at first launch. Changing the preview never writes a preference. */
(function(root){
  'use strict';
  const trip=root.RivayaJourney, U=root.RivayaNextUI;
  if(!root.RIVAYA_IOS||!trip||!U)return;
  const t=U.t;
  let commit=null;
  root.rvWelcome47=function(){
    const initial=trip.onboardingCompanions(),names=trip.companionNames();
    const modal=document.getElementById('onboardingModal');
    const card=modal?.querySelector('.onboarding-card');
    if(!card||initial==null||!names.length)return;
    const mount=card.querySelector('.onboarding-logo');
    if(!mount)return;
    const owner=localStorage.getItem('rivaya-active-owner');
    card.classList.add('welcome47');
    const hero=document.createElement('div');
    hero.className='rv47-select';
    hero.innerHTML=`<div class="rv47-land"><b>RIVAYA</b><div><span>${t('Твой спутник','Your companion')}</span><strong aria-live="polite"></strong></div></div>
       <div role="group" class="rv47-faces" aria-label="${t('Выбери спутника','Choose a companion')}">${names.map((name,i)=>`<button type="button" aria-label="${name}"><img src="iskra/hero${i}.webp" alt=""></button>`).join('')}</div>`;
    mount.hidden=true;
    card.querySelector('.rv47-select')?.remove();
    mount.after(hero);
    let picked=initial;
    const buttons=hero.querySelectorAll('button');
    function show(i){
      picked=i;
      hero.querySelector('.rv47-land').style.backgroundImage=`linear-gradient(90deg,rgba(5,9,30,.66),transparent 75%),url('iskra/hero${i}.webp')`;
      hero.querySelector('strong').textContent=names[i];
      buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
    }
    buttons.forEach((b,i)=>b.onclick=()=>{show(i);root.VektorNative?.haptic?.('light')});
    show(initial);
    const target=document.getElementById('onboardingStepGoal');
    target.inputMode='numeric';
    const name=document.getElementById('onboardingName');
    if(name.value==='Пользователь')name.value='';
    name.placeholder=t('Имя · по желанию','Name · optional');
    const info=document.getElementById('rv-step-intro');
    if(info)info.textContent=t('После «Начать» iPhone предложит доступ к шагам из «Здоровья». Это необязательно. RIVAYA только читает шаги.','Tap Start to review step access in Apple Health. It’s optional. RIVAYA only reads steps.');
    const prev=card.querySelector('.rv47-goals');
    if(prev)prev.remove();
    const options=document.createElement('div');
    options.className='rv47-goals';
    options.setAttribute('role','group');
    options.setAttribute('aria-label',t('Быстрый выбор цели','Quick step goals'));
    [5000,8000,10000,12000].forEach(n=>{
      const b=document.createElement('button');
      b.type='button';
      b.textContent=new Intl.NumberFormat(U.lang()).format(n);
      b.dataset.n=n;
      b.onclick=()=>{target.value=n;highlight()};
      options.appendChild(b);
    });
    function highlight(){options.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.n===+target.value)))}
    target.oninput=highlight;target.closest('label').after(options);highlight();
    commit=()=>{
      if(picked!==initial&&owner===localStorage.getItem('rivaya-active-owner')&&!trip.setOnboardingCompanion(picked)){
        toast(t('Спутника можно выбрать на главной','Choose your companion on Today'));
      }
    };
  };
  root.rvCommitWelcome47=()=>{const save=commit;commit=null;save?.()};
})(window);
