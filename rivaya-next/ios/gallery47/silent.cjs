// Build an AAC-LC stereo mute track for a 23s store preview.
// FFmpeg emits a 6-byte audio block for silence, regardless of requested bitrate.
// Standard AAC fill elements preserve decoded zero samples at 256 kbit/s.
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const adts=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','0.1','-c:a','aac','-flags','+bitexact','-b:a','256k','-f','adts','pipe:1']);
const head=adts.subarray(0,7);
const silent=adts.subarray(7,13);
if(silent.toString('hex')!=='211004608c1c')throw new Error('Unsupported AAC-LC silence block');
function mute(n){
 const length=n+7;
 const h=Buffer.from(head);
 h[3]=(h[3]&0xfc)|(length>>11);h[4]=(length>>3)&255;h[5]=((length&7)<<5)|(h[5]&31);
 let bits=[...silent].map(v=>v.toString(2).padStart(8,'0')).join('').slice(0,43);
 for(const count of [250,250,n-512])bits+='1101111'+(count-14).toString(2).padStart(8,'0')+'0'.repeat(count*8);
 bits+='11100000';
 if(bits.length!==8*n)throw new Error('AAC-LC length mismatch');
 return Buffer.concat([h,Buffer.from(bits.match(/.{8}/g).map(s=>parseInt(s,2)))]);
}
const frames=[mute(683),mute(682),mute(683)];
const result=Buffer.concat(Array.from({length:1078},(_,i)=>frames[i%3]));
fs.writeFileSync(process.argv[2]||'silent.aac',result);
