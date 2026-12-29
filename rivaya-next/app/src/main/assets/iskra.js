/* RIVAYA iOS • Only the start date and companion ID go into Web Storage.
   HealthKit totals stay in memory and never enter sync or widgets. */
(function (root) {
  'use strict';
  const J=root.Journey, U=root.RivayaNextUI;
  if (!J || !U || !root.RIVAYA_IOS) return;
  const t=U.t;
  const prefix='rivaya-iskra-start-v1:';
  const keyFor=id=>prefix+'user:'+encodeURIComponent(id);
  const number=n=>new Intl.NumberFormat(U.lang()==='en'?'en-US':'ru-RU').format(n);
  const title=i=>t(J.worlds[i].name,['Valley of Lights','Snowy Mountains','Lost Island','Golden Desert','Sky Kingdom'][i]);
  const stage=p=>t('Этап ','Stage ')+(p.worldIndex+1)+t(' из ',' of ')+J.worlds.length;
  const count=n=>number(n)+' '+t(n%100>=11&&n%100<=14?'шагов':n%10===1?'шаг':n%10>=2&&n%10<=4?'шага':'шагов',n===1?'step':'steps');
  const progress=f=>`<div class="ik-track" aria-hidden="true"><i style="width:${Math.max(0,Math.min(1,f))*100}%"></i></div>`;
  let reading=null;
  function scope(){
    try{
      const a=root.RivayaAccounts, id=localStorage.getItem('rivaya-active-owner');
      if(root.RivayaAccountUI?.isLocked?.() || a?.locked || (root.RIVAYA_BACKEND?.enabled&&!a))return null;
      if(!a?.owner)return !id&&!a?.session?prefix+'guest':null;
      return id===a.owner&&id===a.session?.user?.id?keyFor(id):null;
    }catch{return null}
  }
  const friends=[
    ['Искра','Iskra','Лисёнок','Fox cub'],
    ['Север','Sever','Волчонок','Wolf pup'],
    ['Луна','Luna','Котёнок','Kitten'],
    ['Бамбу','Bambu','Панда','Panda cub'],
    ['Феникс','Phoenix','Дракончик','Baby dragon'],
    ['Снежок','Snowball','Белый медвежонок','Polar bear cub'],
    ['Ори','Ori','Совёнок','Owlet']
  ];
  const nameOf=i=>t(friends[i][0],friends[i][1]);
  const typeOf=i=>t(friends[i][2],friends[i][3]);
  const friendKey=key=>'rivaya-companion-v1:'+key.slice(prefix.length);
  const valid=i=>Number.isInteger(i)&&i>=0&&i<friends.length;
  const imageOf=i=>'iskra/hero'+i+'.webp';
  let preview=null;
  function chosen(key=scope()){
    if(key)try{
      const saved=localStorage.getItem(friendKey(key));
      if(valid(Number(saved))&&String(Number(saved))===saved)return Number(saved);
    }catch{}
    return 0;
  }
  function onboardingCompanions(){
    const key=scope();
    return key?chosen(key):null;
  }
  function setOnboardingCompanion(i){
    const key=scope();
    if(!key||!valid(i))return false;
    try{localStorage.setItem(friendKey(key),String(i));root.rivayaPublishWidget?.();return true}
    catch{return false}
  }
  const companionNames=()=>friends.map((_,i)=>nameOf(i));
  // Preview is an uncommitted draft tied to the active local workspace.
  function picker(){
    last=null;
    const key=scope();
    if(!preview||preview.key!==key)preview={key,i:chosen(key),back:'today'};
    const i=preview.i;
    const cards=friends.map((_,k)=>`<button class="ik-pick" data-ik="pick" data-i="${k}" aria-label="${nameOf(k)}, ${typeOf(k)}" aria-pressed="${i===k}">
      <span class="ik-photo"><img alt="" src="${imageOf(k)}"><span class="ik-tick" aria-hidden="true">✓</span></span><b>${nameOf(k)}</b>
    </button>`).join('');
    return `<section class="v5 ik-picker">
      <div class="ik-scene">
        <img class="ik-art" src="${imageOf(i)}" alt="">
        <div class="ik-brand">RIVAYA</div>
        <button data-ik="close" class="ik-close" aria-label="${t('Закрыть без изменений','Close without saving')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18L18 6"/></svg></button>
        <div class="ik-intro" aria-live="polite" aria-atomic="true"><b>${nameOf(i)}</b><span>${typeOf(i)}</span></div>
        <div class="ik-arrows">
          <button data-ik="prev" aria-label="${t('Предыдущий спутник','Previous companion')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
          <span>${i+1} / ${friends.length}</span>
          <button data-ik="next" aria-label="${t('Следующий спутник','Next companion')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        </div>
      </div>
      <h1>${t('Выбери спутника','Choose a companion')}</h1>
      <div class="ik-options" role="group" aria-label="${t('Спутники','Companions')}">${cards}</div>
      <button class="ik-apply" data-ik="apply">${t('Пойдём вместе','Let’s go')}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17M13 5l7 7-7 7"/></svg></button>
    </section>`;
  }
  function pick(i){
    if(currentView!=='companions'||!preview||preview.key!==scope()||!valid(i)||i===preview.i)return;
    preview.i=i;
    // Keep VoiceOver focus on the pressed button when the illustration changes.
    const panel=root.document.querySelector?.('#view .ik-picker');
    if(!panel){render();return}
    const art=panel.querySelector('.ik-art');
    art.src=imageOf(i);
    if(!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      art.animate?.([{opacity:.76,transform:'scale(1.02)'},{opacity:1,transform:'scale(1)'}],{duration:270,easing:'ease-out'});
    panel.querySelector('.ik-intro b').textContent=nameOf(i);
    panel.querySelector('.ik-intro span').textContent=typeOf(i);
    panel.querySelector('.ik-arrows span').textContent=(i+1)+' / '+friends.length;
    panel.querySelectorAll('.ik-pick').forEach((btn,k)=>btn.setAttribute('aria-pressed',String(i===k)));
  }
  function change(action,k){
    const key=scope();
    if(action==='open'&&['today','journey'].includes(currentView)){
      preview={key,i:chosen(key),back:currentView};
      currentView='companions';
    }else{
      if(currentView!=='companions'||!preview||!key||key!==preview.key)return;
      if(action==='pick')return pick(k);
      if(action==='next'||action==='prev')return pick((preview.i+(action==='next'?1:-1)+friends.length)%friends.length);
      if(action==='apply'){
        if(!setOnboardingCompanion(preview.i)){toast(t('Не удалось сохранить выбор','Could not save your choice'));return}
        root.VektorNative?.haptic?.('light');
      }else if(action!=='close')return;
      currentView=preview.back;
      preview=null;
    }
    render();root.scrollTo?.(0,0);
    const target=action==='open'?'.ik-pick[aria-pressed="true"]':'[data-ik="open"]';
    root.document.querySelector?.('#view '+target)?.focus?.({preventScroll:true});
  }
  root.document?.addEventListener?.('click',e=>{
    const btn=e.target.closest?.('[data-ik]');
    if(!btn)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!scope()){toast(t('Профиль пока недоступен','Profile unavailable'));return}
    change(btn.dataset.ik,Number(btn.dataset.i));
  },true);
  root.document?.addEventListener?.('keydown',e=>{
    if(currentView!=='companions'||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented||!e.target.closest?.('.ik-picker'))return;
    const action={Escape:'close',ArrowLeft:'prev',ArrowRight:'next'}[e.key];
    if(action){e.preventDefault();change(action)}
  });
  let swipe=null;
  root.document?.addEventListener?.('touchstart',e=>{
    swipe=e.touches.length===1&&e.target.closest?.('.ik-scene')&&!e.target.closest('button')?e.touches[0]:null;
  },{passive:true});
  root.document?.addEventListener?.('touchend',e=>{
    const first=swipe;swipe=null;
    if(!first||currentView!=='companions'||e.touches.length||e.changedTouches[0]?.identifier!==first.identifier)return;
    const dx=e.changedTouches[0].clientX-first.clientX,dy=e.changedTouches[0].clientY-first.clientY;
    if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.6)change(dx<0?'next':'prev');
  },{passive:true});
  function startDay(){
    const key=scope();
    if(key)try{
      const saved=localStorage.getItem(key);
      if(J.validDay(saved))return saved;
    }catch{}
    return todayKey();
  }
  function erase(key){
    if(!key)return;
    root.RivayaFriends?.erase(key.slice(prefix.length));
    if(reading?.key===key)reading=null;
    if(preview?.key===key)preview=null;
    try{localStorage.removeItem(key);localStorage.removeItem(friendKey(key))}
    catch{toast(t('Не удалось удалить настройки пути','Could not remove the journey settings'))}
  }
  function onSteps(data){
    const key=scope(),day=todayKey(),start=startDay();
    if(!key||data?.status!=='granted'||data.day!==day){reading=null;return}
    if(data.journeyStart!==start || !Number.isSafeInteger(data.journeyTotal) || data.journeyTotal<0){reading=null;return}
    if(start>day)return;
    try{localStorage.setItem(key,start)}catch{return}
    reading={key,start,day,route:J.position(data.journeyTotal)};
  }
  function route(){
    return reading&&reading.key===scope()&&reading.start===startDay()&&reading.day===todayKey()&&activityConnected()?reading.route:null;
  }
  function status(){
    return root.rivayaStepsStatus?.() || (activityConnected()?'ready':'prompt');
  }
  function info(s){
    const items={
      pending:[t('Получаем шаги…','Reading steps…'),'',''],
      ready:[t('Обновляется автоматически','Updates automatically'),'',''],
      noToday:[t('За сегодня ещё нет показаний','No readings today yet'),'health-refresh',t('Обновить','Refresh')],
      unsupported:[t('На устройстве нет Apple Health','Apple Health is unavailable on this device'),'',''],
      unavailable:[t('Сейчас нет доступа к Apple Health','Apple Health is currently unavailable'),'health-refresh',t('Обновить','Refresh')],
      error:[t('Не удалось прочитать шаги','Could not read steps'),'health-refresh',t('Повторить','Try again')],
      unknown:[t('Нет показаний или доступа к шагам','No readings or step access'),'health-access',t('Проверить доступ','Check access')],
      prompt:[t('Показывать шаги из Apple Health','See steps from Apple Health'),'health-access',t('Разрешить доступ','Allow access')]
    };
    return items[s]||items.prompt;
  }
  function accessPanel(){
    const [note,action,cta]=info(status());
    if(status()==='ready')return '';
    return `<section class="nx-panel ik-access"><p>${note}</p>${action?`<button class="nx-button nx-primary" data-nx="${action}">${cta}</button>`:''}</section>`;
  }
  function percent(){
    const n=state.activity.steps, g=state.activity.stepGoal;
    return n<g?Math.min(99,Math.round(n*100/g)):Math.round(n*100/g);
  }
  function card(){
    const p=route(),i=p?.worldIndex||0;
    return `<button class="ik-world" data-nav="journey" style="--land:url('iskra/wide${i}.webp')">
      <span class="ik-world-text"><b>${title(i)}</b>
        <small>${p?number(p.inWorld)+t(' из ',' of ')+count(p.length):t('Открыть путешествие','Open journey')}</small>${p?progress(p.ratio):''}</span>
      <span aria-hidden="true" class="ik-more">›</span></button>`;
  }
  function home(streak){
    last=null;
    const who=chosen();
    const s=status(),[note,action,cta]=info(s),ok=s==='ready',goal=state.activity.stepGoal;
    const date=new Intl.DateTimeFormat(U.lang()==='en'?'en-US':'ru-RU',{weekday:'long',day:'numeric',month:'long'}).format(new Date());
    return `<div class="ik-top">
      <div class="ik-hero" style="--ik-cover:url('${imageOf(who)}')">
        <div class="ik-brand">RIVAYA <button data-nav="progress" aria-label="${t('Серия дней','Day streak')} ${number(streak)}"><span aria-hidden="true">🔥</span> ${number(streak)}</button></div>
        <h1>${t('Сегодня','Today')}</h1><p>${date}</p>
        <button data-ik="open" class="ik-fox"><b>${nameOf(who)}</b><span>${t('Сменить спутника','Change companion')} ›</span></button>
      </div>
      <div class="ik-steps">
        <button class="ik-read" data-nav="activity">
          <span class="ik-label"><span class="ik-shoe"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16v-2.4C4 11.5 3 10.5 3 8c0-3 1.5-6 4.5-6S11 6 9 10.5L8 16a2 2 0 1 1-4 0Zm16 4v-2.4c0-2.1 1-3.1 1-5.6 0-3-1.5-6-4.5-6S13 10 15 14.5l1 5.5a2 2 0 1 0 4 0ZM4 13h4m8 4h4"/></svg></span>${t('Шаги сегодня','Steps today')}<span class="ik-more" aria-hidden="true">›</span></span>
          <span class="ik-values"><b>${ok?number(state.activity.steps):'—'}</b><span>${t('из ','of ')+number(goal)}</span>${ok?`<strong>${number(percent())}%</strong>`:''}</span>
          ${progress(ok?state.activity.steps/goal:0)}
        </button>
        <div class="ik-source">
          <button data-open="healthInfoModal" aria-label="${t('Как работает Apple Health','About Apple Health')}">Apple Health ⓘ</button>
          ${ok?`<button data-nx="step-target">${t('Изменить цель','Edit goal')} ›</button>`:cta?`<button class="ik-allow" data-nx="${action}">${cta} ›</button>`:`<small>${note}</small>`}
        </div>
        ${!ok&&cta&&s!=='prompt'?`<p class="ik-note">${note}</p>`:''}
      </div>${card()}${root.RivayaFriends?.entry()||''}
    </div>`;
  }
  // Geometry taken from the approved offline prototype. Movement follows
  // a fixed path through the scene; points are not geographic coordinates.
  const trail='M88 310 Q104 297 152 283 S303 246 288 225 C280 207 206 205 216 192 C225 174 334 179 315 154 C304 142 246 142 315 127';
  const paths=[
    'M109 306 C154 293 205 302 238 283 S347 274 329 248 C309 217 239 223 194 219 C156 216 163 194 205 177 C236 164 160 148 219 125 S283 121 304 96',
    'M61 310 C110 298 170 320 218 290 C275 257 145 258 174 244 C197 229 322 237 319 218 C317 191 117 198 118 175 C120 151 230 166 190 153 C167 143 270 146 301 130',
    trail,trail,trail
  ];
  function journey(){
    const who=chosen();
    const p=route(),i=p?.worldIndex||0;
    const steps=J.worlds.map((w,k)=>{
      const done=p&&k<i,here=p&&k===i;
      return `<li class="ik-leg ${here?'ik-here':''}"><span class="ik-index">${done?'✓':k+1}</span><div><b>${title(k)}</b>
        <small>${here?number(p.inWorld)+t(' из ',' of '):done?t('Пройдено · ','Complete · '):''}${count(w.length)}</small>
        ${here?progress(p.ratio):''}</div></li>`
    }).join('');
    return `<section class="v5 ik-trip">
      <div class="ik-trip-head"><button class="v5-btn small" data-nav="today">‹ ${t('Сегодня','Today')}</button><strong>${t('Путешествие','Journey')}</strong></div>
      <div class="ik-map" style="background-image:url('iskra/map${i}.webp')">
        <svg viewBox="0 0 400 400" aria-hidden="true">
          <path d="${paths[i]}" stroke="#071536" stroke-width="5.6" opacity=".58" stroke-dasharray="2 10"/>
          <path d="${paths[i]}" stroke="#fff" stroke-width="3.2" stroke-dasharray="2 10" class="ik-trail"/>
          <path d="${paths[i]}" stroke="#80ffea" stroke-width="4" class="ik-walk" stroke-opacity="0"/>
          <g class="ik-pin" opacity="0"><ellipse rx="23" ry="6" stroke="#90ffee" stroke-width="3" fill="#47eccc44"/><image href="iskra/pin${who}.webp" x="-45" y="-89" width="90" height="90"/></g>
        </svg>
        <div class="ik-caption"><small>${p?stage(p):t('Путешествие','Journey')}</small><h1>${title(i)}</h1></div>
      </div>
      <section class="v5-card ik-readout">${p?`<b>${number(p.inWorld)+t(' из ',' of ')+count(p.length)}</b>
        ${progress(p.ratio)}<small>${t('Дальше','Up next')} · ${i+1<J.worlds.length?title(i+1):t('Круг ','Lap ')+(p.cycle+1)} · ${count(p.remaining)}</small>`:
        `<b>${t('Первый этап','First stage')} · ${count(J.worlds[0].length)}</b><small>${status()==='ready'?t('Обнови данные маршрута','Refresh the journey'):info(status())[0]}</small>`}
        <button data-nav="activity">${t('Шаги сегодня','Steps today')} · ${status()==='ready'?number(state.activity.steps):'—'} ›</button>
      </section>
      ${root.RivayaFriends?.entry()||''}
      <button class="ik-switch" data-ik="open"><img src="${imageOf(who)}" alt=""><b>${nameOf(who)}</b><span>${t('Сменить спутника','Change companion')} ›</span></button>
      ${status()!=='ready'?accessPanel():!p?`<button class="nx-button" data-nx="health-refresh">${t('Обновить','Refresh')}</button>`:''}
      <div class="ik-route-head"><h2>${t('Весь маршрут','Your route')}</h2>${p?`<span>${t('Круг ','Lap ')+p.cycle}</span>`:''}</div>
      <ol class="v5-card ik-legs">${steps}</ol>
      <section class="v5-card ik-info">
        ${p?`<b>${t('В пути с ','Since ')}${new Intl.DateTimeFormat(U.lang()==='en'?'en-US':'ru-RU',{year:'numeric',month:'short',day:'numeric'}).format(new Date(reading.start+'T12:00:00'))} · ${count(p.total)}</b>`:''}
        <p>${nameOf(who)} ${t('идёт вместе с тобой. В путь засчитываются все шаги из Apple Health со дня старта, даже сверх дневной цели. Спутника можно менять без потери прогресса. После пяти этапов начинается новый круг.','walks with you. All available Apple Health steps from the day you start count, even beyond your daily goal. Switch companions without losing progress. A new lap begins after five stages.')}</p>
        <small>${t('Маршрут доступен только на этом устройстве. После исправлений в «Здоровье» он пересчитывается.','Your route stays on this device. Edits to Health readings can change your progress.')}</small>
      </section>
    </section>`;
  }
  let frame=0,last=null;
  function paint(){
    if(frame)cancelAnimationFrame(frame);
    const line=document.querySelector('#view .ik-trail'),p=route();
    if(!line){last=null;return}
    const path=document.querySelector('#view .ik-walk'),pin=document.querySelector('#view .ik-pin'),len=line.getTotalLength(),ratio=p?.ratio||0;
    const avatar=pin.querySelector('image'),key=scope();
    const match=last&&last.key===key&&last.done===p?.completed;
    const from=match?last.ratio:Math.max(0,ratio-.12);
    const reduce=root.matchMedia?.('(prefers-reduced-motion: reduce)').matches||from===ratio;
    const tick=(ts)=>{
      if(!line.isConnected)return;
      const f=reduce?1:Math.max(0,Math.min(1,(ts-start)/950));
      // Health reads can replace the DOM mid-walk. Resume at the last visible point.
      last={key,done:p?.completed,ratio:f===1?ratio:from+(ratio-from)*(1-(1-f)**3)};
      const d=last.ratio*len,xy=line.getPointAtLength(d);
      path.setAttribute('stroke-dasharray',d+' '+(len+2));
      path.setAttribute('stroke-opacity',d>0?'1':'0');
      pin.setAttribute('opacity','1');
      pin.setAttribute('transform',`translate(${xy.x} ${xy.y}) scale(${Math.max(.57,Math.min(1,xy.y/245))})`);
      const lift=f===1?0:Math.min(4,Math.abs(ratio-from)*80)*Math.sin(f*Math.PI*4)**2;
      avatar.setAttribute('y',String(-89-lift));
      if(f<1)frame=requestAnimationFrame(tick);
    };
    const start=performance.now();
    tick(start);
  }
  root.RivayaJourney={home,card,status,percent,accessPanel,startDay,onSteps,paint,
    onboardingCompanions,setOnboardingCompanion,companionNames,
    eraseCurrent:()=>erase(scope()),eraseAccount:id=>{if(typeof id==='string'&&id)erase(keyFor(id))}};
  U.extensions.journey=journey;
  U.extensions.companions=picker;
})(window);
