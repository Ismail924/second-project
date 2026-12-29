/* Walking links are independent of accounts and Shared Goals. No background transfers. */
(function(w){
  'use strict';
  const C=w.RivayaWalk,U=w.RivayaNextUI,J=w.RivayaJourney;
  if(!w.RIVAYA_IOS||!U||!J||!C||!w.VektorNative?.friendsVault)return;
  const t=U.t,fmt=n=>new Intl.NumberFormat(U.lang()==='en'?'en-US':'ru-RU').format(n);
  const date=d=>new Intl.DateTimeFormat(U.lang()==='en'?'en-GB':'ru-RU',{day:'numeric',month:'short'}).format(new Date(d+'T12:00:00'));
  const icon=path=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
  const chain=icon('M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7L12 5M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7L12 19');
  const cup=icon('M6 3h12v5a6 6 0 01-12 0V3ZM6 5H2q0 7 6 7M18 5h4q0 7-6 7M12 14v6m-5 1h10');
  const people=icon('M15 20v-1a5 5 0 00-5-5H7a5 5 0 00-5 5v1M12 7a3.5 3.5 0 11-7 0 3.5 3.5 0 017 0ZM16 4a3.5 3.5 0 010 7m1 3q5 1 5 6');
  const pending=new Map();
  let seq=0,session=null,rooms=[],active='',mode='',days=0,rev=0,back='today',busy=false,incoming=null,outgoing=null,queued='',waiting=false;
  const trip=()=>t('Вместе в путь','Walk together'),race=()=>t('Соревнования','Challenges');
  const title=n=>n?race():trip();
  const duration=n=>n?n+t(' дней',' days'):t('Маяк на скале','Cliffside lighthouse');
  const label=r=>r.days?duration(r.days)+' · '+date(r.start)+' – '+date(C.end(r)):duration(0);
  const group=()=>rooms.find(v=>v.id===active);
  const scope=()=>{const owner=w.RivayaAccounts?.owner;return J.onboardingCompanions()==null?null:owner?'user:'+owner:'guest'};
  const nickname=()=>{const name=(state.profile?.name||'').trim();return C.nameOK(name)&&!['Пользователь','User'].includes(name)?name:J.companionNames()[J.onboardingCompanions()||0]};
  function failure(code){
    return ({
      storage:t('Не удалось открыть или сохранить данные на iPhone. Попробуй ещё раз.','Could not open or save on this iPhone. Try again.'),
      future:t('Проверь дату и время на iPhone.','Check the date and time on your iPhone.'),
      expired:t('Ссылка устарела. Попроси прислать новую.','Link expired. Request a new one.'),
      duplicate:t('Этот результат уже учтён или есть более свежий.','Already received this result or a newer one.'),
      roomlimit:t('Сначала удали одно из старых событий.','Remove an old event first.'),
      full:t('В этой группе нет свободных мест.','This group is full.'),
      self:t('Это твоя ссылка. Отправь её другу.','This is your own link. Send it to a friend.'),
      name:t('Укажи имя до 28 символов.','Enter a name up to 28 characters long.'),
      invite:t('Сначала открой приглашение организатора.','Open the organiser’s invitation first.'),
      missing:t('Для этого периода нет данных о шагах.','No step data for this period.'),
      old:t('Обнови результат перед отправкой.','Refresh your result before sending.')
    })[code]||t('Не удалось проверить ссылку. Вставь одно сообщение RIVAYA целиком.','Could not verify the link. Paste one complete RIVAYA message.');
  }
  w.rivayaOnFriendsVault=text=>{
    let x;try{x=JSON.parse(text)}catch{return}
    const p=pending.get(x?.id);
    if(!p)return;
    pending.delete(x.id);clearTimeout(p.timer);
    x.ok?p.resolve(x):p.reject(Error(p.error));
  };
  function native(owner,action,args={}){
    return new Promise((resolve,reject)=>{
      const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('storage'))},7000);
      pending.set(id,{resolve,reject,timer,error:action==='verify'?'invalid':'storage'});
      try{w.VektorNative.friendsVault(JSON.stringify({id,scope:owner,action,...args}))}
      catch{clearTimeout(timer);pending.delete(id);reject(Error('storage'))}
    });
  }
  const check=id=>{if(!id||session!==id||id.owner!==scope())throw Error('cancelled')};
  async function call(id,op,args){
    check(id);const x=await native(id.owner,op,args);check(id);return x;
  }
  function forget(){session=null;rooms=[];active='';incoming=outgoing=null;mode='';days=0;rev++}
  function erase(owner){
    if(session?.owner===owner)forget();
    native(owner,'clear').catch(()=>toast(failure('storage')));
  }
  async function open(){
    const owner=scope();if(!owner)throw Error('cancelled');
    if(session?.owner!==owner)forget();
    if(!session){
      const id={owner};session=id;
      try{const x=await call(id,'read');rooms=C.validateRooms(JSON.parse(x.data||'[]'))}
      catch(e){if(session===id)forget();throw Error('storage')}
    }
    return session;
  }
  async function saveRooms(id,updated){
    const data=JSON.stringify(C.validateRooms(updated));
    await call(id,'write',{data});check(id);rooms=updated;
  }
  const button=(what,text,style='',attrs='')=>`<button type="button" class="fr-btn ${style}" data-fr="${what}" ${attrs}>${text}</button>`;
  const plain=(what,text)=>button(what,text,'fr-plain');
  const hint=text=>`<p class="fr-note">${text}</p>`;
  const portrait=i=>`<img class="fr-avatar" src="iskra/hero${i}.webp" alt="">`;
  function entry(){
    return `<div class="fr-entry">${button('walk',people+trip())}${button('race',cup+race())}</div>`
  }
  function me(r){
    const now=todayKey(),values=w.rivayaEventDays?.();
    const day=r.days&&now>C.end(r)?C.end(r):now;
    const total=C.score(r,now,values);
    if(r.days&&C.expired(r,now)&&r.receipt)return r.receipt;
    return {key:r.self,name:r.name,pet:J.onboardingCompanions()||0,day,total,goal:!r.days&&total!=null?state.activity.stepGoal:null,stamp:Date.now()};
  }
  function row(p,self,n){
    const medal=p.rank>0&&p.rank<4;
    const steps=p.total==null?'—':fmt(p.total)+(n?'':t(' из ',' of ')+fmt(p.goal));
    const time=new Intl.DateTimeFormat(U.lang()==='en'?'en-GB':'ru-RU',{hour:'2-digit',minute:'2-digit'}).format(p.stamp);
    const sub=self?t('Ты','You'):date(p.day)+' · '+time;
    const meter=!n&&p.total!=null?`<div class="fr-meter"><i style="width:${Math.min(100,p.total*100/p.goal)}%"></i></div>`:'';
    return `<div class="fr-person ${self?'mine':''}">${n?`<span class="fr-place ${medal?'winner'+p.rank:''}">${p.rank||'·'}</span>`:''}${portrait(p.pet)}
      <div class="fr-copy"><div><strong>${esc(p.name)}</strong><b>${steps}</b></div>${meter}<small>${sub}</small></div></div>`;
  }
  function summary(r){
    const now=todayKey(),self=me(r),list=C.standings(r,self,now),ended=!!r.days&&now>C.end(r),closed=C.expired(r,now);
    const all=list.every(p=>p.total!=null);
    const fraction=list.reduce((s,p)=>s+(p.total==null?0:Math.min(1,p.total/p.goal)),0)/2;
    const joint=!r.days&&all&&list.length===2?`<div class="fr-progress"><div><span>${t('Путь к маяку','To the lighthouse')}</span><b>${fraction===1?'100':Math.floor(fraction*100)}%</b></div><div class="fr-meter"><i style="width:${100*fraction}%"></i></div></div>`:'';
    const fresh=!ended&&r.self===r.host&&r.peers.length<(r.days?19:1);
    const noReading=!closed&&self.total===null;
    const instruction=r.days?t('Для рейтинга откройте в общем чате ссылку каждого участника. При равном счёте место общее.','Open each person’s result link in your group chat. Equal totals share a place.'):t('Чтобы дойти до маяка, каждый выполняет свою цель. Новый путь начинается каждое утро.','Reach the lighthouse by meeting both personal goals. A new walk starts every morning.');
    return `<h2>${r.days?(ended?t('Итоги','Results'):t('Шаги','Steps'))+' · '+duration(r.days):duration(0)}</h2>
      ${r.days?hint(date(r.start)+' – '+date(C.end(r))+(closed?t(' · Архив',' · Archive'):'')):''}
      ${joint}<div class="fr-rows">${list.map(p=>row(p,p.key===r.self,r.days)).join('')}</div>
      ${fresh?button('invite',chain+t('Пригласить по ссылке','Invite by link'),!r.peers.length?'fr-main':''):''}
      ${!closed&&self.total!=null?button('result',t('Поделиться результатом','Share my result'),r.peers.length||!fresh?'fr-main':''):''}
      ${noReading?J.accessPanel()||hint(failure('missing')):''}
      ${!closed?button('paste',t('Вставить ссылку','Paste a link')):''}
      ${hint(instruction)}
      ${hint(closed?t('Показаны последние отправленные результаты. Приём завершён.','Showing the last shared scores. Results closed.'):t('Данные друзей меняются, когда ты открываешь их новые ссылки.','Friends’ scores update when you open their new links.'))}
      ${r.days?hint(t('Считаем доступные шаги со дня старта включительно. После финиша есть 7 дней для обмена итогами.','Available steps count from the first day. You have 7 days after the finish to exchange totals.')):''}
      ${plain('list',t('Все события','All events'))}${button('remove',t('Удалить у себя','Remove from this iPhone'),'fr-warn')}`;
  }
  function formName(){
    return `<label>${t('Твоё имя для друзей','Your name for friends')}<input data-fr-name autocomplete="off" maxlength="28" value="${esc(nickname())}"></label>`;
  }
  const info=()=>hint(t('Обмен по ссылке без регистрации. Ты сам выбираешь, когда отправить результат.','Share by link without an account. You decide when to send your score.'));
  function start(){
    const available=rooms.filter(g=>!!g.days===!!days);
    const choose=days?`<div class="fr-days">${[7,30].map(n=>button('days',duration(n),'',`data-n="${n}" aria-pressed="${days===n}"`)).join('')}</div>`:'';
    return choose+(days?hint(t('Шаги за ','Steps from ')+date(todayKey())+' – '+date(C.end({start:todayKey(),days}))):`<h2>${duration(0)}</h2>`)+
      hint(days?t('Кто пройдёт больше шагов за выбранные дни? Пригласи до 19 друзей.','Who can walk the most steps? Invite up to 19 friends.'):t('Идите к маяку вдвоём. У каждого своя цель по шагам и половина пути.','Walk to the lighthouse together. Each person has their own step goal and half the trail.'))+
      button('new',days?t('Создать соревнование','Create challenge'):t('Начать путешествие','Start a journey'),'fr-main')+
      button('paste',chain+t('Вставить ссылку','Paste a link'))+
      available.map(r=>button('select',`<span>${label(r)}<small>${[r.name,...r.peers.map(p=>p.name)].map(esc).join(' · ')}</small></span>›`,'fr-item',`data-id="${r.id}"`)).join('')+info();
  }
  function body(){
    const r=group();
    if(mode==='new')return `<h2>${duration(days)}</h2>${formName()}${info()}${button('create',t('Создать','Create'),'fr-main')}`;
    if(mode==='paste')return `<label>${t('Ссылка от друга','A friend’s link')}<textarea maxlength="4000" autocapitalize="off" spellcheck="false" placeholder="rivaya://walk/…" data-fr-link></textarea></label>${button('parse',t('Проверить ссылку','Review link'),'fr-main')}`;
    if(mode==='accept'&&incoming){
      const {p,r:event}=incoming;
      const join=!rooms.some(g=>g.id===event.id);
      return `<h2>${label(event)}</h2>${row(p,false,event.days)}
        ${join?formName():''}
        ${hint(t('Добавляй только знакомых. Проверь отправителя в чате. Результат сохранится на этом iPhone.','Only add people you know. Check the sender in your chat. Their result will be saved on this iPhone.'))}
        ${button('accept',join?t('Присоединиться','Join'):t('Принять результат','Accept result'),'fr-main')}`;
    }
    if(mode==='share'&&outgoing){
      return `<h2>${outgoing.invite?t('Приглашение','Invitation'):t('Твой результат','Your score')}</h2>
      ${row(outgoing.p,true,r.days)}
      ${hint(t('Все, у кого есть ссылка, увидят имя, спутника и даты','Anyone with the link can see your name, companion and dates')+
        (outgoing.p.total==null?'.':r.days?t(' и сумму шагов.',' and step total.'):t(', шаги за день и цель.',', daily steps and goal.')))}
      ${hint(t('Делись только с друзьями. Каждый новый итог отправляй отдельно.','Only share with friends. Send each new result separately.'))}
      ${button('send',chain+t('Поделиться','Share'),'fr-main')}
      <label>${t('Ссылка для копирования','Link to copy')}<textarea readonly data-fr-output spellcheck="false">${esc(outgoing.link)}</textarea></label>
      ${button('copy',t('Скопировать ссылку','Copy link'))}`;
    }
    return r?summary(r):start();
  }
  function page(){
    if(!session||session.owner!==scope())return button('exit',t('К началу','Back to Today'),'fr-main');
    const n=mode==='accept'?incoming.r.days:days;
    const compact=['new','share','paste','accept'].includes(mode);
    return `<section class="fr-screen ${compact?'compact':''}">
      <div class="fr-scene">
        <div class="fr-head"><span>RIVAYA</span>${button('exit',icon('M6 6l12 12M6 18L18 6'),'fr-close',`aria-label="${t('Закрыть','Close')}"`)}</div>
        <h1>${title(n)}</h1>
        <img alt="" class="fr-art" src="iskra/${n?'challenge':'together'}.webp">
      </div>
      <div class="fr-panel">${body()}${compact?plain('cancel',t('Назад','Back')):''}</div>
    </section>`;
  }
  function show(next='',id=active){
    incoming=next==='accept'?incoming:null;outgoing=next==='share'?outgoing:null;
    active=id;mode=next;rev++;currentView='friends';render();w.scrollTo(0,0);
  }
  function exit(){
    const target=back;forget();currentView=target;render();w.scrollTo(0,0);
  }
  function getName(){
    const n=document.querySelector('[data-fr-name]')?.value?.trim();
    if(!C.nameOK(n))throw Error('name');return n;
  }
  async function identity(id,room){
    return (await call(id,'sign',{room,data:C.encode('RIVAYA walking identity '+room)})).key;
  }
  async function parse(id,raw){
    const value=await C.unpack(raw,async args=>(await call(id,'verify',args)).ok,todayKey(),Date.now());
    C.inspect(rooms,value);
    incoming=value;show('accept');
  }
  function fresh(r,p){
    if(!r||C.expired(r,todayKey()))throw Error('expired');
    const next=me(r);
    if(next.day!==p.day||next.total!==p.total||next.goal!==p.goal||next.pet!==p.pet)throw Error('old');
  }
  async function action(a,el){
    if(a==='exit')return exit();
    if(a==='walk'||a==='race'){
      back=currentView==='journey'?'journey':'today';
      await open();days=a==='race'?7:0;
      const mine=rooms.filter(g=>!!g.days===!!days);
      const r=mine.find(g=>C.running(g,todayKey()))||mine.find(g=>!C.expired(g,todayKey()));
      if(r)days=r.days;
      show('',r?.id||'');requestNativeHealthRefresh();return;
    }
    const id=session;check(id);
    const r=group();
    if(a==='list')return show('','');
    if(a==='days'){days=Number(el.dataset.n);return show('','')}
    if(a==='select'){const match=rooms.find(g=>g.id===el.dataset.id);if(match){days=match.days;show('',match.id)}return}
    if(a==='new'||a==='paste')return show(a);
    if(a==='cancel')return show();
    if(a==='create'){
      const name=getName();if(rooms.length>=24)throw Error('roomlimit');
      const room=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      const self=await identity(id,room);
      await saveRooms(id,[{id:room,start:todayKey(),days,self,host:self,name,peers:[]},...rooms]);
      return show('',room);
    }
    if(a==='parse')return parse(id,document.querySelector('[data-fr-link]').value);
    if(a==='accept'&&incoming){
      const value=incoming,old=C.inspect(rooms,value);
      if(C.expired(value.r,todayKey())||(!old&&!C.running(value.r,todayKey())))throw Error('expired');
      const name=old?old.name:getName(),self=old?old.self:await identity(id,value.r.id);
      await saveRooms(id,C.accept(rooms,value,self,name));
      days=value.r.days;show('',value.r.id);requestNativeHealthRefresh();return;
    }
    if(!r)return;
    if(a==='remove'){
      if(!confirm(t('Удалить событие и результаты с этого iPhone? У друзей останутся свои копии.','Remove this event and scores from this iPhone? Friends keep their own copies.')))return;
      await saveRooms(id,rooms.filter(g=>g!==r));
      show('','');await call(id,'reset',{room:r.id});return;
    }
    if(a==='invite'||a==='result'){
      const invite=a==='invite',p=me(r);
      if(!invite&&p.total==null)throw Error('missing');
      if(invite&&(!C.running(r,todayKey())||r.host!==r.self))throw Error('expired');
      fresh(r,p);
      const link=await C.link(r,p,invite,args=>call(id,'sign',args));
      outgoing={invite,p,link};return show('share');
    }
    if(!outgoing)return;
    fresh(r,outgoing.p);
    if((a==='send'||a==='copy')&&r.days&&outgoing.p.total!=null){
      const updated={...r,receipt:outgoing.p};
      await saveRooms(id,rooms.map(g=>g===r?updated:g));
    }
    if(a==='send'){
      const message=['RIVAYA · '+title(r.days)+' · '+duration(r.days),outgoing.link,
        t('Открой ссылку или вставь сообщение в RIVAYA в разделе «Вместе в путь».','Open the link or paste the message into Walk together in RIVAYA.')].join('\n');
      w.VektorNative.shareText(message);
    }
    if(a==='copy'){
      const area=document.querySelector('[data-fr-output]');
      let copied=false;
      try{await navigator.clipboard.writeText(outgoing.link);copied=true}catch{
        area.focus();area.select();area.setSelectionRange(0,area.value.length);
        try{copied=document.execCommand('copy')}catch{}
      }
      toast(copied?t('Ссылка скопирована','Copied'):t('Нажми «Скопировать» над выделением.','Tap Copy on the selected text.'));
    }
  }
  async function run(fn){
    if(busy)return;
    busy=true;
    try{await fn()}
    catch(e){if(e.message!=='cancelled')toast(failure(e.message))}
    finally{busy=false;if(queued)deliver()}
  }
  function editing(){return currentView==='friends'&&['new','paste','accept','share'].includes(mode)}
  function deliver(){
    if(!queued||waiting||busy)return;
    if(!scope()||U.getDraft?.()||w.RivayaAccountUI?.editorKey?.()||currentView==='account'||editing()||
       document.querySelector('.modal.open,.sheet.open')||!state.profile.onboardingDone||document.hidden){
      waiting=true;
      setTimeout(()=>{waiting=false;deliver()},650);return;
    }
    const raw=queued;queued='';
    if(currentView!=='friends'){back='today';forget()}
    run(async()=>parse(await open(),raw));
  }
  w.rivayaOnWalk=raw=>{
    if(typeof raw!=='string'||raw.length>1200||raw===queued||queued)return;
    queued=raw;if(editing()||U.getDraft?.())toast(t('Откроем ссылку после редактирования.','The link will open when you finish editing.'));
    deliver();
  };
  document.addEventListener('click',e=>{
    const el=e.target.closest?.('[data-fr]');
    if(!el)return;
    e.preventDefault();e.stopImmediatePropagation();
    run(()=>action(el.dataset.fr,el));
  },true);
  document.addEventListener('click',e=>{
    if(currentView==='friends'&&e.target.closest?.('[data-nav],[data-nx]')&&!e.target.closest('.fr-panel'))forget();
  },true);
  w.RivayaFriends={entry,erase,editorKey:()=>editing()&&session?.owner===scope()?'friends:'+rev:''};
  U.extensions.friends=page;
  let today=todayKey();
  function rollover(){
    const d=todayKey();
    if(today!==d){today=d;if(currentView==='friends'&&!editing()){render();requestNativeHealthRefresh()}}
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){rollover();deliver()}});
  setInterval(rollover,30000);
})(window);
