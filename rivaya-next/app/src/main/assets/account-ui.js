/* Live UI is gated until native Apple login, sync and account deletion pass live checks. */
(function(){
 'use strict';
 const config=window.RIVAYA_BACKEND;if(!config?.enabled)return;
 const U=window.RivayaNextUI,t=U.t,core=window.RivayaSync;
 let booting=true,busy=false,error='',mode='login',fields={},choices=[],invite='',selected='',pendingSharedAction='',editVersion=0,refreshingShared=false;
 // Invitation tokens are capabilities. Keep them out of saved app state, sync and logs.
 let queuedCode='',loginCode='',inviteOwner='',inviteCopy='',deferredObserver=null;
 const {invitationLink,linkCode}=window.RivayaSharedModule;
 const appleAvailable=()=>config.appleEnabled===true&&window.RivayaAppleSignIn?.available();
 const appleButton=()=>`<button type="button" class="nx-apple" data-nx="account-apple" ${busy?'disabled':''}><span aria-hidden="true">&#63743;</span> ${busy?t('Подожди…','Please wait…'):t('Продолжить с Apple','Continue with Apple')}</button>`;
 const b=(text,action,attrs='')=>`<button type="button" class="nx-button" data-nx="account-${action}" ${attrs}>${text}</button>`;
 const box=(title,body)=>`<section class="nx-panel"><h2>${title}</h2>${body}</section>`;
 const input=(name,label,type='text',extra='')=>`<label>${label}<input data-account-field="${name}" type="${type}" value="${esc(fields[name]||'')}" ${extra}></label>`;
 const info=()=>error?`<p role="alert" class="nx-error">${esc(error)}</p>`:'';
 function message(e){return ({merge_conflict:t('Есть разные изменения. Выбери, что сохранить.','Different changes need your choice.'),network_unavailable:t('Нет связи. Данные остаются на устройстве.','No connection. Your data stays on this device.'),authentication_failed:t('Проверь почту, пароль или код подтверждения.','Check your email, password or verification code.'),authentication_required:t('Войди в аккаунт заново. Локальные данные сохранены.','Sign in again. Your local data is preserved.'),rate_limited:t('Слишком много попыток. Попробуй позже.','Too many attempts. Try again later.'),workspace_storage_failed:t('Не удалось переключить данные. Освободи место на устройстве и повтори.','Could not switch data. Free some device storage and retry.'),apple_unavailable:t('Вход Apple сейчас недоступен. Данные сохранены на устройстве.','Apple sign-in is unavailable. Your data stays on this device.'),apple_failed:t('Apple не завершила вход. Попробуй ещё раз.','Apple could not complete sign-in. Please try again.'),apple_timeout:t('Время ожидания входа истекло. Попробуй ещё раз.','Sign-in timed out. Please try again.'),apple_busy:t('Закрой предыдущее окно Apple и повтори вход.','Close the previous Apple window and try again.'),invite_unavailable:t('Приглашение не подошло. Попроси владельца создать новое.','This invitation is unavailable. Ask the owner for a new one.'),invalid_invite:t('Вставь одну ссылку RIVAYA, код или сообщение с приглашением.','Paste one RIVAYA link, invitation code or message.'),revision_conflict:t('Другой участник уже изменил задание. Обнови список.','Another participant changed this task. Refresh the list.')})[e.code||e.message]||t('Не удалось завершить действие. Данные не подтверждены как сохранённые в аккаунте.','The action did not finish. Cloud saving is not confirmed.')}
 const A=new window.RivayaAccountsModule.Accounts({url:config.url,key:config.publishableKey,core,Transport:window.RivayaSyncTransport.Transport,vault:window.RivayaVault,storage:localStorage,read:()=>state,empty:()=>clone(defaultState),write:next=>{window.rivayaPrepareHealthState?.(next);window.RivayaNextCore.validation(next);core.validate(next);localStorage.setItem(STORAGE_KEY,JSON.stringify(next));state=next;rvLastReminderFingerprint='';syncSmartReminders(false)},changed:()=>{if(!booting){render();window.rivayaPublishWidget?.()}},fetch:window.rivayaBackendFetch});
 const S=new window.RivayaSharedModule.SharedGoals(A);
 function dirty(){try{const j=A.journal.read(A.owner);return !j?.base||!core.same(j.pending,j.base)}catch{return true}}
 function profile(){
  if(!A.active)return box(t('Аккаунт','Account'),`<p>${t('Сохраняй цели и привычки в аккаунте и продолжай на другом устройстве. Вход необязателен.','Save goals and habits to your account and continue on another device. Sign-in is optional.')}</p>${b(t('Войти и синхронизировать','Sign in and sync'),'login')}`);
  const status=A.busy?t('Синхронизация…','Syncing…'):A.lastError||dirty()?t('Есть несинхронизированные изменения','Some changes are not synced'):A.lastSync?t('Сохранено в аккаунте','Saved in your account'):t('Данные на устройстве','Data on this device');
  return box(t('Аккаунт','Account'),`<p>${esc(A.session?.user?.email||'')}</p><p class="nx-muted">${status}</p>${b(t('Синхронизировать','Sync now'),'sync')}${A.pending?b(t('Разобрать изменения','Resolve changes'),'conflicts'):''}${b(t('Совместные цели','Shared goals'),'shared')}${b(t('Выйти','Sign out'),'logout')}${b(t('Удалить аккаунт','Delete account'),'delete')}`);
 }
 function friendsEntry(compact=false){
  if(compact)return b(t('Цели с другом →','Goals with a friend →'),'shared');
  return box(t('Вместе с другом','Together with a friend'),`<p class="nx-muted">${t('Общая цель, задания для каждого и общий прогресс. Каждый видит только ту цель, к которой присоединился.','One shared goal, tasks for each person and shared progress. Only joined participants can see it.')}</p>${!A.active?`<p class="nx-muted">${t('Для совместной цели оба участника входят в аккаунт. Личные записи остаются отдельными.','Both participants sign in for a shared goal. Personal records stay separate.')}</p>`:''}<div class="nx-actions">${b(t('Создать общую цель','Create a shared goal'),'new-shared')}${b(t('Вставить ссылку или код','Paste link or code'),'join')}</div>${!compact&&A.active?b(t('Мои совместные цели','My shared goals'),'shared'):''}`);
 }
 function clearInvitation(){
  invite='';inviteOwner='';inviteCopy='';loginCode='';delete fields.token;
 }
 function prepareJoin(token){
  selected='';mode='join';editVersion++;
  fields={token,name:state.profile?.name||'',fromLink:true};
  currentView='shared';pendingSharedAction='';loginCode='';error='';
 }
 function openQueuedInvitation(){
  if(!queuedCode||booting||busy||A.locked)return;
  // A deep link must not silently discard a goal, password or another invitation.
  const signingIn=currentView==='account'&&['login','signup','recover','reset','confirm'].includes(mode);
  const editing=U.getDraft?.()||(!signingIn&&editorKey())||(currentView==='account'&&['delete','conflicts'].includes(mode));
  if(editing){
   const view=document.getElementById('view');
   if(!deferredObserver&&view){
    deferredObserver=new MutationObserver(openQueuedInvitation);
    deferredObserver.observe(view,{childList:true});
    toast(t('Приглашение откроется после завершения редактирования.','The invitation will open when you finish editing.'));
   }
   return;
  }
  deferredObserver?.disconnect();deferredObserver=null;
  const token=queuedCode;queuedCode='';clearInvitation();
  if(A.active)prepareJoin(token);
  else{
   loginCode=token;pendingSharedAction='join';
   if(signingIn){toast(t('Откроем приглашение после входа.','Your invitation will open after sign-in.'));return}
   mode='login';fields={importGuest:false};currentView='account';error='';editVersion++;
  }
  render();window.scrollTo(0,0);
 }
 window.rivayaOnInvite=raw=>{
  let code;try{code=linkCode(raw)}catch{return}
  if(code===loginCode||code===queuedCode||(currentView==='shared'&&mode==='join'&&fields.token===code))return;
  queuedCode=code;openQueuedInvitation();
 };
 async function afterLogin(){
  fields={};
  if(loginCode&&pendingSharedAction==='join'){prepareJoin(loginCode);return}
  if(pendingSharedAction){const next=pendingSharedAction;pendingSharedAction='';selected='';mode=next==='shared'?'':next;fields={name:state.profile.name||''};currentView='shared';await S.list()}
  else currentView='profile';
 }
 function editorKey(){
  if(busy||booting)return '';
  return (currentView==='shared'&&['new-shared','join','new-shared-step','invite'].includes(mode))||(currentView==='account'&&['login','signup','confirm','recover','reset'].includes(mode))?`${currentView}:${mode}:${selected}:${editVersion}`:'';
 }
 async function refreshShared(){
  if(document.visibilityState==='hidden'||refreshingShared||busy||!A.active||currentView!=='shared'||['new-shared','join','new-shared-step','invite'].includes(mode))return;
  refreshingShared=true;const before=JSON.stringify(S.cache),previousError=error;try{await S.list();error='';if(before!==JSON.stringify(S.cache)||previousError)render()}catch(e){error=message(e);render()}finally{refreshingShared=false}
 }
 function account(){
  if(A.active&&mode!=='delete'&&mode!=='conflicts')return profile()+info();
  if(mode==='conflicts'){
   const list=A.pending?.result.conflicts||[];
   const show=value=>value===undefined?t('Удалено','Deleted'):value===null?'—':typeof value==='object'?(value.name||value.value!==undefined?`${value.name||value.value}${value.target?' / '+value.target:''}${value.unit?' '+value.unit:''}`:Array.isArray(value)?value.join(', '):t('Изменённая запись','Changed record')):String(value);
   return box(t('Выбери изменения','Choose changes'),`<p>${t('Копии обоих вариантов сохранены на устройстве до разрешения конфликта.','Both versions are kept on this device until resolved.')}</p>${list.map((c,i)=>`<label>${t('Изменение','Change')} ${i+1}<select data-conflict="${i}"><option value="">${t('Выбрать','Choose')}</option><option value="local" ${choices[i]==='local'?'selected':''}>${t('На устройстве','On this device')}: ${esc(show(c.local)).slice(0,400)}</option><option value="remote" ${choices[i]==='remote'?'selected':''}>${t('В аккаунте','In your account')}: ${esc(show(c.remote)).slice(0,400)}</option></select></label>`).join('')}${b(t('Сохранить выбранное','Save choices'),'resolve')}${info()}`);
  }
  if(mode==='delete')return box(t('Удалить аккаунт и его данные','Delete account and its data'),`<p>${t('Облачные данные и локальная копия этого аккаунта будут удалены. Независимые данные гостевого режима останутся на телефоне.','Cloud data and this account’s local copy will be deleted. Independent guest data stays on the phone.')}</p>${input('confirm',t('Введи DELETE для подтверждения','Type DELETE to confirm'))}${b(t('Удалить безвозвратно','Delete permanently'),'delete-confirm')}${b(t('Отмена','Cancel'),'profile')}${info()}`);
  if(window.RIVAYA_IOS===true&&mode==='login'&&appleAvailable())return box(t('Твои данные с тобой','Your data, with you'),`<p>${t('Войди с Apple, чтобы автоматически сохранять цели, привычки и историю и продолжать на другом устройстве. Отдельный пароль RIVAYA не нужен.','Sign in with Apple to automatically save goals, habits and history and continue on another device. No separate RIVAYA password needed.')}</p><label class="nx-toggle"><span>${t('Добавить текущие цели и привычки в аккаунт','Add current goals and habits to your account')}</span><input type="checkbox" data-account-field="importGuest" ${fields.importGuest!==false?'checked':''}></label><p class="nx-muted">${t('Исходная копия на этом телефоне сохранится. Шаги Apple Health не передаются в облако.','The original copy stays on this phone. Apple Health steps are not uploaded.')}</p>${appleAvailable()?appleButton():`<p>${t('Вход Apple ещё не подключён в этой тестовой сборке.','Apple sign-in is not connected in this test build yet.')}</p>`}${b(t('Продолжить без входа','Continue without signing in'),'profile')}${info()}`);
  let body=input('email',t('Электронная почта','Email'),'email','required autocomplete="email"');
  if(mode==='login'||mode==='signup')body+=input('password',t('Пароль','Password'),'password','required '+(mode==='signup'?'minlength="10" ':'')+'autocomplete="'+(mode==='login'?'current-password':'new-password')+'"');
  if(mode==='login')body+=`<label class="nx-toggle"><span>${t('Перенести гостевые цели и привычки в этот аккаунт','Import guest goals and habits into this account')}</span><input type="checkbox" data-account-field="importGuest" ${fields.importGuest?'checked':''}></label>`;
  if(mode==='confirm'||mode==='reset')body+=input('code',t('Код из письма','Code from email'),'text','required inputmode="numeric" autocomplete="one-time-code"');
  if(mode==='reset')body+=input('password',t('Новый пароль','New password'),'password','required minlength="10" autocomplete="new-password"');
  const title=({login:t('Вход','Sign in'),signup:t('Регистрация','Sign up'),confirm:t('Подтвердить почту','Verify email'),recover:t('Восстановить доступ','Recover access'),reset:t('Новый пароль','New password')})[mode];
  return box(title,`<form id="account-form">${body}<button class="nx-button nx-primary" type="submit" ${busy?'disabled':''}>${busy?t('Подожди…','Please wait…'):title}</button></form>${b(t('Вход','Sign in'),'login')}${b(t('Регистрация','Sign up'),'signup')}${b(t('Забыли пароль?','Forgot password?'),'recover')}${info()}`);
 }
 function invitePanel(g){
  if(!invite||inviteOwner!==A.owner||!g||g.owner_id!==A.owner)return box(t('Приглашение недоступно','Invitation unavailable'),b(t('Все совместные цели','All shared goals'),'shared'));
  const link=invitationLink(invite);
  return box(t('Пригласить друга','Invite a friend'),`<h3>${esc(g.title)}</h3>
   <p class="nx-muted">${t('Ссылка действует 7 дней для одного участника. Отправь её только тому, кому доверяешь.','The link expires in 7 days and admits one participant. Only send it to someone you trust.')}</p>
   <label>${t('Ссылка для RIVAYA','RIVAYA link')}<textarea class="nx-invite" readonly autocapitalize="none" spellcheck="false">${esc(link)}</textarea></label>
   <div class="nx-actions"><button type="button" class="nx-button nx-primary" data-nx="account-share-invite">${t('Поделиться','Share')}</button>${b(t('Скопировать ссылку','Copy link'),'copy-link')}</div>
   <p class="nx-muted">${t('Если мессенджер не открывает ссылку, друг может вставить её или код в разделе «План» → «Совместные цели».','If the link is not clickable, your friend can paste the link or code in Plan → Shared goals.')}</p>
   ${b(t('Скопировать код','Copy code'),'copy-invite')}${b(t('К цели','Back to goal'),'open-shared','data-id="'+esc(g.id)+'"')}
   <p role="status">${esc(inviteCopy)}</p>${info()}`);
 }
 function joinPanel(){
  const fromLink=fields.fromLink;
  const help=fromLink?t('Ссылка получена. Подтверди участие, только если доверяешь отправителю.','Link received. Only join if you trust the sender.'):t('Вставь ссылку RIVAYA, код или всё сообщение от друга.','Paste the RIVAYA link, code or entire message from your friend.');
  return box(t('Вступить в совместную цель','Join a shared goal'),`<p>${help}</p>
   <form id="shared-form">
    ${fromLink?'':`<label>${t('Ссылка или код','Link or code')}<textarea class="nx-invite" data-account-field="token" required maxlength="2048" autocapitalize="none" autocorrect="off" autocomplete="off" spellcheck="false">${esc(fields.token||'')}</textarea></label>`}
    ${input('name',t('Твоё имя для участников','Your name for participants'),'text','required maxlength="60"')}
    <p class="nx-muted">${t('Участники увидят твоё имя и действия в общей цели. Личные цели, привычки и шаги останутся приватными.','Members see your name and actions in this shared goal. Your personal goals, habits and steps stay private.')}</p>
    <button type="submit" class="nx-button nx-primary" ${busy?'disabled':''}>${busy?t('Подожди…','Please wait…'):t('Присоединиться','Join goal')}</button>
   </form>${fromLink?b(t('Другая ссылка','Use a different link'),'join'):''}${b(t('Отмена','Cancel'),'shared')}${info()}`);
 }
 function shared(){
  if(!A.active)return account();
  const goals=S.owner===A.owner?S.cache:[],g=goals.find(g=>g.id===selected);
  if(mode==='invite')return invitePanel(g);
  if(mode==='join')return joinPanel();
  if(['new-shared','new-shared-step'].includes(mode))return box(({'new-shared':t('Совместная цель','Shared goal'),'new-shared-step':t('Задание участника','Participant task')})[mode],`<form id="shared-form">${input('title',t('Название','Title'),'text','required maxlength="120"')}${mode==='new-shared'?input('name',t('Твоё имя для участников','Your name for participants'),'text','required maxlength="60"'): `<label>${t('Участник','Participant')}<select data-account-field="assigned_to">${g.members.map(m=>`<option value="${m.user_id}" ${fields.assigned_to===m.user_id?'selected':''}>${esc(m.name)}${m.user_id===A.owner?t(' (ты)',' (you)'):''}</option>`).join('')}</select></label>${input('deadline',t('Срок — необязательно','Due date — optional'),'date')}`}<button type="submit" class="nx-button nx-primary" ${busy?'disabled':''}>${t('Сохранить','Save')}</button></form>${b(t('Отмена','Cancel'),'shared')}${info()}`);
  if(!g)return box(t('Совместные цели','Shared goals'),`<p class="nx-muted">${t('Создай цель и пригласи друга по ссылке. Если тебя уже пригласили, открой ссылку или вставь её здесь.','Create a goal and invite a friend with a link. Already invited? Open the link or paste it here.')}</p>${b('＋ '+t('Создать','Create'),'new-shared')}${b(t('Вставить ссылку или код','Paste link or code'),'join')}<p>${busy?t('Загрузка…','Loading…'):''}</p>${goals.map(g=>`<button class="nx-goal" data-nx="account-open-shared" data-id="${g.id}"><b>${esc(g.title)}</b><small>${g.steps.filter(s=>s.done).length} / ${g.steps.length} · ${g.members.length} ${t('участников','participants')}</small></button>`).join('')}${info()}${error?b(t('Повторить попытку','Try again'),'refresh-shared'):''}`);
  const names=Object.fromEntries(g.members.map(m=>[m.user_id,m.name]));
  const actions={joined:t('Присоединился','Joined'),step_added:t('Добавил задание','Added a task'),step_updated:t('Изменил задание','Updated a task'),step_completed:t('Завершил задание','Completed a task'),step_reopened:t('Вернул задание в работу','Reopened a task'),support:t('Поддерживает тебя','Supports you'),great:t('Отличная работа!','Great work!'),keepgoing:t('Продолжай!','Keep going!')};
  return box(esc(g.title),`<p>${g.members.map(m=>esc(m.name)).join(' · ')}</p><p>${g.steps.filter(s=>s.done).length} / ${g.steps.length} ${t('заданий выполнено','tasks completed')}</p>${g.steps.map(s=>`<div class="nx-row"><button class="nx-check ${s.done?'checked':''}" data-nx="account-complete-shared" data-step="${s.id}" ${s.assigned_to!==A.owner?'disabled':''}>${s.done?'✓':''}</button><div class="nx-row-copy"><b>${esc(s.title)}</b><small>${esc(names[s.assigned_to]||t('Не назначено','Unassigned'))}${s.deadline?' · '+esc(s.deadline):''}</small></div></div>`).join('')}${g.owner_id===A.owner?b('＋ '+t('Задание','Task'),'new-shared-step')+b(t('Пригласить по ссылке','Invite by link'),'invite'):''}<p class="nx-shared-status">${t('Изменения участников обновляются автоматически','Participant changes update automatically')}</p><h3>${t('Последние действия','Recent activity')}</h3>${g.activity.map(a=>`<p class="nx-muted">${esc(names[a.user_id]||t('Участник','Participant'))}: ${actions[a.action]||''}</p>`).join('')}${b(g.owner_id===A.owner?t('Удалить общую цель','Delete shared goal'):t('Покинуть цель','Leave goal'),'leave-shared')}${b(t('Все совместные цели','All shared goals'),'shared')}${info()}${error?b(t('Повторить попытку','Try again'),'refresh-shared'):''}`);
 }
 async function action(name,el){
  if(busy)return;
  const a=name.replace('account-','');error='';editVersion++;
  if(!A.active&&['shared','new-shared','join'].includes(a)){clearInvitation();pendingSharedAction=a;mode='login';fields={importGuest:true};currentView='account';render();return}
  // Sharing and copying are local operations: do not lock and re-render the entire UI.
  if(['copy-invite','copy-link','share-invite'].includes(a)){
   if(mode!=='invite'||!A.active||A.owner!==inviteOwner||!invite)return;
   const owner=A.owner,token=invite,url=invitationLink(token);
   const payload=['RIVAYA',t('Присоединяйся к совместной цели','Join my shared goal'),url,'',t('Если ссылка не открывается, вставь этот код в «План» → «Совместные цели».','If the link is not clickable, paste this code in Plan → Shared goals.'),token].join('\n');
   const text=a==='copy-link'?url:a==='copy-invite'?token:payload;
   inviteCopy='';
   try{
    if(a==='share-invite'&&window.VektorNative?.shareText){window.VektorNative.shareText(text);return}
    if(a==='share-invite'&&navigator.share){await navigator.share({text});return}
    try{await navigator.clipboard.writeText(text)}
    catch{
     if(owner!==A.owner||token!==invite)return;
     const field=document.createElement('textarea');field.value=text;field.readOnly=true;
     field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);
     try{field.select();field.setSelectionRange(0,text.length);if(!document.execCommand('copy'))throw Error('copy_failed')}
     finally{field.remove()}
    }
    if(owner===A.owner&&token===invite)inviteCopy=a==='copy-link'?t('Ссылка скопирована','Link copied'):a==='copy-invite'?t('Код скопирован','Code copied'):t('Приглашение скопировано','Invitation copied');
   }catch(e){if(e?.name!=='AbortError'&&owner===A.owner&&token===invite)error=t('Не получилось отправить или скопировать. Выдели ссылку в поле.','Could not share or copy. Select the link in the field.')}
   editVersion++;render();return;
  }
  if(['profile','shared','new-shared','open-shared','join','logout','delete-confirm'].includes(a)){clearInvitation();pendingSharedAction=''}
  if(a==='profile'){pendingSharedAction='';mode='';currentView='profile';render();return}
  if(['login','signup','confirm','recover','reset','delete'].includes(a)){mode=a;fields={email:fields.email||''};currentView='account';render();return}
  if(a==='conflicts'){mode=a;choices=[];currentView='account';render();return}
  if(a==='new-shared'||a==='join'||a==='new-shared-step'){mode=a;fields={name:state.profile.name||'',assigned_to:S.cache.find(g=>g.id===selected)?.members[0]?.user_id||''};currentView='shared';render();return}
  if(a==='open-shared'){selected=el.dataset.id;mode='';currentView='shared';render();return}
  busy=true;render();
  try{
   if(a==='apple'){if(!appleAvailable())throw Object.assign(Error('apple_unavailable'),{code:'apple_unavailable'});await A.loginApple(()=>window.RivayaAppleSignIn.signIn(),{importGuest:fields.importGuest!==false});await afterLogin()}
   else if(a==='recover-workspace'){await A.vault.clear();A.locked=false;try{await A.init()}catch(e){A.locked=true;throw e}window.rivayaPublishWidget?.();currentView='profile'}
   else if(a==='sync')await A.sync();
   else if(a==='logout'){await A.logout();S.cache=[];S.owner=null;currentView='profile'}
   else if(a==='resolve'){await A.resolve(choices);currentView='profile'}
   else if(a==='delete-confirm'){if(fields.confirm!=='DELETE')throw Error('confirm');const owner=A.owner;await A.deleteAccount(()=>window.RivayaAppleSignIn.signIn());window.RivayaJourney?.eraseAccount?.(owner);window.rivayaEraseHealthOwner?.(owner);S.cache=[];S.owner=null;currentView='profile'}
   else if(a==='refresh-shared'){await S.list()}
   else if(a==='shared'){selected='';mode='';currentView='shared';await S.list()}
   else if(a==='invite'){
    const owner=A.owner,goal=selected;
    const result=await S.invite(goal);
    if(currentView!=='shared'||selected!==goal||A.owner!==owner)return;
    invitationLink(result.token);invite=result.token.toLowerCase();inviteOwner=owner;inviteCopy='';mode='invite';
   }else if(a==='complete-shared'){const g=S.cache.find(g=>g.id===selected),s=g.steps.find(s=>s.id===el.dataset.step);await S.complete(selected,s);await S.list()}
   else if(a==='react'){await S.react(selected,'support');await S.list()}
   else if(a==='leave-shared'){if(!confirm(t('Подтвердить действие?','Confirm this action?')))return;const g=S.cache.find(g=>g.id===selected);await (g.owner_id===A.owner?S.remove(selected):S.leave(selected));selected='';await S.list()}
  }catch(e){error=e.code==='apple_cancelled'?'':message(e)}finally{busy=false;if(A.active&&loginCode&&!A.locked)prepareJoin(loginCode);render();openQueuedInvitation()}
 }
 document.addEventListener('input',e=>{if(e.target.dataset.accountField)fields[e.target.dataset.accountField]=e.target.type==='checkbox'?e.target.checked:e.target.value});
 document.addEventListener('change',e=>{if(e.target.dataset.conflict!==undefined)choices[Number(e.target.dataset.conflict)]=e.target.value;if(e.target.dataset.accountField)fields[e.target.dataset.accountField]=e.target.type==='checkbox'?e.target.checked:e.target.value});
 document.addEventListener('submit',async e=>{
  if(!['account-form','shared-form'].includes(e.target.id))return;e.preventDefault();if(busy)return;busy=true;error='';render();
  try{
   if(e.target.id==='shared-form'){
    if(mode==='new-shared'){const g=await S.create(fields.title.trim(),fields.name.trim());selected=g.id}
    else if(mode==='join'){const g=await S.join(fields.token,fields.name.trim());selected=g.id;clearInvitation()}
    else await S.add(selected,fields.title.trim(),fields.assigned_to,fields.deadline||'');
    mode='';await S.list();
   }else if(mode==='login'){await A.login(fields.email,fields.password,{importGuest:!!fields.importGuest});await afterLogin()}
   else if(mode==='signup'){await A.signup(fields.email,fields.password);mode='confirm';delete fields.password}
   else if(mode==='confirm'){await A.verify(fields.email,fields.code);mode='login';delete fields.code}
   else if(mode==='recover'){await A.recovery(fields.email);mode='reset'}
   else if(mode==='reset'){await A.resetPassword(fields.email,fields.code,fields.password);mode='login';delete fields.password;delete fields.code}
  }catch(e){error=message(e)}finally{busy=false;if(A.active&&loginCode&&!A.locked)prepareJoin(loginCode);render();openQueuedInvitation()}
 });
 const guestCapture=captureSyncDraft;
 captureSyncDraft=function(){if(booting||A.locked)return;if(A.active)A.capture();else guestCapture()};
 U.extensions.account=()=>!loginCode||A.active?account():box(t('Тебя пригласили в совместную цель','You have a shared goal invitation'),t('Войди, чтобы открыть приглашение. Участие нужно подтвердить отдельно.','Sign in to open the invitation. You will be asked to confirm before joining.'))+account();
 U.extensions.shared=shared;
 window.RivayaAccounts=A;window.RivayaAccountUI={profile,friendsEntry,editorKey,action,isLocked:()=>booting||A.locked,lockedView:()=>box(t('Подготовка данных','Preparing your data'),`<p>${booting?t('Открываем данные выбранного аккаунта.','Opening the selected workspace.'):t('Не удалось открыть защищённую сессию. Можно вернуться в гостевой режим и войти заново. Локальные данные аккаунта сохранятся отдельно.','The secure session could not be opened. Return to guest mode and sign in again. Local account data will be kept separately.')}</p>${info()}${!booting?b(t('Открыть гостевой режим','Open guest mode'),'recover-workspace'):''}`)};
 render();A.init().then(()=>{booting=false;render();window.rivayaPublishWidget?.();openQueuedInvitation();if(A.active)A.sync().catch(e=>{error=message(e);render()})}).catch(e=>{booting=false;A.locked=true;error=message(e);render()});
 window.addEventListener('online',()=>{if(A.active)A.sync().catch(()=>{});refreshShared()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&A.active){A.sync().catch(()=>{});refreshShared()}});
 setInterval(refreshShared,60000);
})();
