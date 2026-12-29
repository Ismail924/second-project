window.__errors=[];
window.addEventListener('error',e=>__errors.push(e.message+" "+String(e.filename).split('/').pop()+":"+e.lineno));
window.addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
window.RIVAYA_IOS=true;
(function(){
const ref=new Date();ref.setHours(12,0,0,0);function day(n){const dt=new Date(ref);dt.setDate(dt.getDate()+n);return dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0')}
const habit=(id,emoji,name,color)=>({id,emoji,name,color,freq:'Каждый день',tracking:'check',createdAt:day(-100)});
const habits=[habit('h1','☀️','Зарядка · 10 минут','#FF9D44'),habit('h2','📚','Читать 20 минут','#9566FF'),habit('h3','👟','Прогулка у реки','#24D3BB')];
const goals=[
{id:'g1',name:'Подготовиться к забегу',type:'regular',status:'active',deadline:day(23),createdAt:day(-18),steps:['Выбрать маршрут','Купить кроссовки','Пробежать 3 км','Пробежать 5 км','Пройти дистанцию 10 км'].map((name,i)=>({name,id:'gs1'+i,done:i<3}))},
{id:'g2',name:'Прочитать 12 книг',type:'quantity',currentValue:8,targetValue:12,unit:'книг',entries:[],status:'active',deadline:day(98),createdAt:day(-80)},
{id:'g3',name:'Поездка в горы',type:'money',currentAmount:18000,targetAmount:24000,contributions:[],status:'active',deadline:day(34),createdAt:day(-55)}
];
const dailySteps={},counts=[6480,9420,7162,11435,5860,8990,10044],checks={};
for(let n=0;n<101;n++){
 const k=day(-n);dailySteps[k]=counts[n]||4730+((n*3821)%7250);
 for(let i=0;i<3;i++){const m=[3,7,5,7,3,7,7,6,3,7,3,7,1,7,0,3,1,4,0,1,3][n]??((n*13+n*n*71+n%3)%8);if(m&(1<<i))checks[k+'_'+habits[i].id]=true}
}
const seed={profile:{name:'Алиса',language:'ru',onboardingDone:true,homeLayout:{mode:'simple'}},activity:{stepGoal:8000},habits,goals,checks};
localStorage.setItem('rivaya-public-v1',JSON.stringify(seed));
localStorage.setItem('rivaya-health-workspace-v1','guest');
function health(requestID,journeyStart){setTimeout(()=>window.vektorOnNativeSteps?.({requestID,journeyStart,journeyTotal:counts[0],status:'granted',day:day(0),steps:counts[0],dailySteps}),230)}
const noop=()=>{};
window.VektorNative={refreshSteps:health,requestStepAccess:health,secureSession:raw=>setTimeout(()=>window.rivayaOnSecureSession(JSON.stringify({requestId:JSON.parse(raw).requestId,value:null})),2),configureItemReminders:noop,publishWidgetSnapshot:noop,haptic:noop,shareText:noop,requestReview:noop,shareImage:noop,shareVideo:noop};
})();
