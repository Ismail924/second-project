// Edit decision list for the 29 December 2026 iPhone 16 Pro Max recording.
// Input: the original 32 variable-rate frames, decoded at full resolution.
// Remove the partial gallery paint, normalize shot lengths and show tap locations.
#include <cstdint>
#include <cstdio>
#include <cmath>
#include <algorithm>
#include <vector>
#include <cstdlib>
using namespace std;
constexpr int W=1320,H=2868,N=32,sz=3*W*H;
using Frame=vector<uint8_t>;
struct Clip {int from,to,length;float touchX,touchY,zoom,cx,cy;};
constexpr Clip cuts[]={
 {0,0,72,76,224,0,0,0}, // Today
 {2,2,34,125,414,0,0,0},
 {3,9,32,204,413,0,0,0},
 {10,12,59,182,608,0,0,0}, // gallery poster
 {13,13,51,295,396,0,0,0},
 {14,14,97,145,478,.127f,151,257}, // Valley of Lights
 {15,15,85,42,657,.070f,169,469},
 {16,16,36,291,586,0,0,0},
 {17,25,54,104,660,0,0,0},
 {26,26,34,263,130,0,0,0},
 {27,28,63,226,661,0,0,0},
 {29,31,73,-1,-1,.056f,165,322}
};
float ease(float x){x=clamp(x,0.f,1.f);return x*x*(3-2*x);}
void touch(Frame &f,int x,int y,float t){
 if(x<0 || t<=0||t>=1)return;
 float radius=37+63*ease(t),alpha=ease(t*4)*ease((1-t)*2.1f);
 for(int j=max(0,y-122);j<min(H,y+123);j++)for(int i=max(0,x-122);i<min(W,x+123);i++){
   const float d=std::hypot(float(j-y),float(i-x));
   float ring=ease((4.3f-abs(d-radius))*.65f), line=ease((11-abs(d-radius))*.14f), dot=ease((34-d)*.09f);
   float a=alpha*(.83f*ring+.15f*line+.54f*dot+.18f*ease((radius-d)/20));
   int k=3*(j*W+i);
   for(int c=0;c<3;c++){
     float u=f[k+c]*(1-.29f*alpha*line);
     f[k+c]=clamp(u*(1-a)+(c==0?176+79*dot:c==1?255.f:245.f)*a,0.f,255.f);
   }
 }
}
int main(){
 vector<Frame> src(N,Frame(sz));
 for(auto &f:src)if(fread(f.data(),1,sz,stdin)!=sz)return 2;
 if(getchar()!=EOF)return 3;
 Frame out(sz);int prev=-1,frames=0;
 for(auto s:cuts){
  for(int n=0;n<s.length;n++){
   const Frame &a=src[s.from+min(s.to-s.from,(n*(s.to-s.from+1))/s.length)];
   const int left=s.length-n;
   if(prev!=-1&&n<5){
    int mix=round(256*ease((n+1)/6.f));
    for(int k=0;k<sz;k++)out[k]=(a[k]*mix+src[prev][k]*(256-mix)+128)>>8;
   }else if(s.zoom&&n>=5&&left>18){
    const float t=float(n-5)/(s.length-24);
    const float scale=1.f/(1.f+s.zoom*ease(t*2.35f)*ease((1-t)*2.35f));
    int xs[W],fx[W];
    for(int i=0;i<W;i++){float u=scale*i+(1-scale)*4*s.cx;xs[i]=min(W-2,int(u));fx[i]=int(256*(u-xs[i]));}
    #pragma omp parallel for num_threads(3)
    for(int j=0;j<H;j++){
     float v=scale*j+(1-scale)*4*s.cy;int y=min(H-2,int(v)),fy=int(256*(v-y));
     for(int i=0;i<W;i++){
      const int x=xs[i],k=3*(y*W+x),dx=fx[i];
      for(int c=0;c<3;c++){
       int u=k+c,b=u+3*W;
       int row1=a[u]*(256-dx)+a[u+3]*dx,row2=a[b]*(256-dx)+a[b+3]*dx;
       out[3*(j*W+i)+c]=(row1*(256-fy)+row2*fy+32768)>>16;
      }
     }
    }
   }else out=a;
   if(left<=18)touch(out,round(4*s.touchX),round(4*s.touchY),(19-left)/19.f);
   if(fwrite(out.data(),1,sz,stdout)!=sz)return 4;
   frames++;
  }
  prev=s.to;
 }
 fprintf(stderr,"Final footage length %d frames\n",frames);
 return frames==690?0:1;
}
