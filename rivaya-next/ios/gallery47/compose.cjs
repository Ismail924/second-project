// Produce the Russian store series. Original full screen captures remain intact inside the frame.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync:run}=require('node:child_process');
const [src,dest]=process.argv.slice(2);
if(!src||!dest)throw Error('Source and target directories required');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rv-store-'));
const scenes=[
 ['today','Шаги и привычки','на одном экране',128,'#61ffe0','#4bd9ff','#2851a2'],
 ['gallery','Выбери одного','из 7 спутников',139,'#f8cbff','#b4a1ff','#5a3899'],
 ['journey','Открывай мир','шаг за шагом',141,'#ffecb3','#ffa375','#60357b'],
 ['activity','Сколько шагов','за неделю?',139,'#72ffed','#48d9ff','#135596'],
 ['plan','Раздели цель','на этапы',147,'#90edff','#a097ff','#5037ad'],
 ['progress','Продлевай серию','день за днём',124,'#84ffe4','#74baff','#384897']
];
function page(idx){
  const [name,first,second,pt,a,b,c]=scenes[idx], file='0'+(idx+1)+'-'+name;
  const bytes=fs.readFileSync(path.join(src,file+'.png'));
  if(bytes.readUInt32BE(16)!==1320||bytes.readUInt32BE(20)!==2868)throw Error('Incorrect capture size');
  const star=(x,y,n,col,op=1)=>`<path fill="${col}" opacity="${op}" transform="translate(${x} ${y}) scale(${n/20})" d="M0 -20 Q2 -2 17 0 Q2 2 0 20 Q-2 2 -17 0 Q-2 -2 0 -20"/>`;
  let seed=4447+idx*803,rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const grains=Array.from({length:245},(_,i)=>{
    const x=Math.floor(rand()*1320),y=Math.floor(rand()*2868);
    if((x>98&&x<1222&&y>114)||(x>400&&x<915))return '';
    return i%7===0?star(x,y,5+rand()*12,a,0.28+rand()*.65):`<circle cx="${x}" cy="${y}" r="${0.6+rand()*2.2}" fill="#f3f6ff" opacity="${.15+rand()*.55}"/>`;
  }).join('');
  const doc=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1320" height="2868" viewBox="0 0 1320 2868">
  <defs>
   <linearGradient id="t" x1="0%" y1="0%" x2="100%" y2="35%"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
   <linearGradient id="rim" x1="0" x2=".28" y1="0" y2="1"><stop stop-color="#f0f8ff"/><stop offset=".07" stop-color="${b}"/><stop offset=".19" stop-color="#22254e"/><stop offset=".6" stop-color="#545782"/><stop offset=".82" stop-color="#232335"/><stop offset="1" stop-color="${a}"/></linearGradient>
   <radialGradient id="sky"><stop stop-color="${c}" stop-opacity=".85"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
   <radialGradient id="light"><stop stop-color="${b}" stop-opacity=".24"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient>
   <clipPath id="window"><rect x="134" y="506" width="1052" height="2285.71" rx="119"/></clipPath>
  </defs>
  <rect width="1320" height="2868" fill="#06081a"/>
  <ellipse cx="600" cy="790" rx="1290" ry="975" fill="url(#sky)"/>
  <ellipse cx="1195" cy="575" rx="625" ry="745" fill="url(#light)"/>
  <ellipse cx="80" cy="1088" rx="650" ry="930" fill="url(#light)"/>
  <ellipse cx="1010" cy="2510" rx="1350" ry="800" fill="url(#sky)"/>
  <ellipse cx="435" cy="2830" rx="955" ry="570" fill="url(#light)"/>
  ${grains}
  <g stroke="${a}" fill="none" stroke-opacity=".24" stroke-width="3">
   <path d="M-25 730 C65 395 193 560 450 437 S959 624 1390 367"/>
   <path d="M-96 720 C72 409 209 530 411 464 S1075 521 1375 427" stroke-opacity=".13"/>
   <path d="M-85 2250 Q253 1994 194 1086 M1300 1530 Q1090 2285 1426 2699" stroke-dasharray="3 24" stroke-width="6" stroke-linecap="round"/>
  </g>
  ${star(108,532,29,a)}${star(1212,141,16,a)}${star(958,66,8,b)}
  <g text-anchor="middle" font-family="Inter" font-weight="700" fill="#fbfcff">
   <text x="668" y="106" font-size="46" letter-spacing="15" fill="${a}">RIVAYA</text>
   <text x="657" y="252" font-size="${pt}" letter-spacing="-5.5">${first}</text>
   <text x="657" y="394" font-size="${pt}" letter-spacing="-5.5" fill="url(#t)">${second}</text>
  </g>
  <rect x="109" y="480" width="1102" height="2337" rx="147" fill="#010414" stroke="url(#rim)" stroke-width="7"/>
  <rect x="113" y="485" width="1094" height="2326" rx="142" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="3"/>
  <image x="134" y="506" width="1052" height="2285.71" clip-path="url(#window)" xlink:href="data:image/png;base64,${bytes.toString('base64')}"/>
  </svg>`;
  const svg=path.join(dir,file+'.svg'), png=path.join(dir,file+'.png');
  fs.writeFileSync(svg,doc);
  run('inkscape',[svg,'--export-area-page','--export-type=png','--export-filename='+png]);
  for(const [key,shape] of [['67','1320x2868'],['61','1179x2556']]){
    fs.mkdirSync(path.join(dest,key),{recursive:true});
    run('convert',[png,'-colorspace','sRGB','-filter','Lanczos','-resize',shape+'^','-gravity','center','-extent',shape,'-alpha','off','-strip','-sampling-factor','4:4:4','-quality','96',path.join(dest,key,file+'.jpg')]);
  }
  console.log('Rendered '+file);
}
try{scenes.forEach((_,i)=>page(i));}finally{fs.rmSync(dir,{recursive:true,force:true})}
