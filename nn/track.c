// Follows the picture from one video frame to the next: corners + pyramidal Lucas-Kanade. A few milliseconds per frame.
#include <stdint.h>
#include <wasm_simd128.h>
#define EXP __attribute__((visibility("default")))
typedef uint8_t u8; typedef v128_t V;
extern unsigned char __heap_base; static uint32_t brk_=0;
EXP void* alloc(uint32_t n){ if(!brk_)brk_=((uint32_t)&__heap_base+63)&~63u; uint32_t r=brk_; brk_+=(n+63)&~63u; uint32_t have=__builtin_wasm_memory_size(0)*65536u;
  if(brk_>have) if(__builtin_wasm_memory_grow(0,(brk_-have+65535)/65536)==(unsigned long)-1) return 0; return (void*)r; }
EXP void reset(void){brk_=0;}
EXP void gray(const u8*s,u8*g,int n){for(int i=0;i<n;i++,s+=4)g[i]=(s[0]*77+s[1]*150+s[2]*29+128)>>8;}
EXP void half(const u8*g,int w,int h,u8*o){int W=w/2,H=h/2;for(int y=0;y<H;y++){const u8*a=g+(long)y*2*w,*b=a+w;for(int x=0;x<W;x++,a+=2,b+=2)*o++=(a[0]+a[1]+b[0]+b[1]+2)>>2;}}
// strongest corner of each cell. out: x,y,score
EXP int corners(const u8*g,int w,int h,int cell,float min,float*out,int max){
  int n=0;const int r=3,m=8;
  for(int cy=m;cy+cell/2<h-m;cy+=cell)for(int cx=m;cx+cell/2<w-m;cx+=cell){float best=min;int bx=-1,by=0;
    for(int y=cy;y<cy+cell&&y<h-m;y+=2)for(int x=cx;x<cx+cell&&x<w-m;x+=2){
      int xx=0,yy=0,xy=0;for(int j=-r;j<=r;j+=1){const u8*p=g+(long)(y+j)*w+x;for(int i=-r;i<=r;i+=1){int gx=p[i+1]-p[i-1],gy=p[i+w]-p[i-w];xx+=gx*gx;yy+=gy*gy;xy+=gx*gy;}}
      float a=xx,b=yy,c=xy,t=(a+b)*.5f,d=(a-b)*.5f,e=t-__builtin_sqrtf(d*d+c*c);if(e>best){best=e;bx=x;by=y;}}
    if(bx>=0&&n<max){out[n*3]=bx;out[n*3+1]=by;out[n*3+2]=best;n++;}}
  return n;}
#define R 5
#define S (2*R+1)
static inline float samp(const u8*g,int w,float x,float y){int ix=(int)x,iy=(int)y;float fx=x-ix,fy=y-iy;const u8*p=g+(long)iy*w+ix;return (p[0]*(1-fx)+p[1]*fx)*(1-fy)+(p[w]*(1-fx)+p[w+1]*fx)*fy;}
// P,Q: 3-level pyramids; pts n*2 in; out n*3: x,y,error (error<0: lost). guess: affine a,b,c,d,e,f of the last step
EXP void flow(const u8*P0,const u8*P1,const u8*P2,const u8*Q0,const u8*Q1,const u8*Q2,int w,int h,const float*pts,float*out,int n,const float*G){
  const u8*P[3]={P0,P1,P2},*Q[3]={Q0,Q1,Q2};
  for(int k=0;k<n;k++){float x=pts[k*2],y=pts[k*2+1],dx=G[0]*x+G[1]*y+G[2]-x,dy=G[3]*x+G[4]*y+G[5]-y,err=-1;int ok=1;
    for(int l=2;l>=0&&ok;l--){int W=w>>l,H=h>>l;float s=1.f/(1<<l),px=(x+.5f)*s-.5f,py=(y+.5f)*s-.5f,ux=dx*s,uy=dy*s;
      if(px<R+1||py<R+1||px>W-R-3||py>H-R-3){if(l)continue;ok=0;break;}
      float T[S*S],gx[S*S],gy[S*S],mx=0,my=0,mt=0;int i=0;
      for(int b=-R;b<=R;b++)for(int a=-R;a<=R;a++,i++){float X=px+a,Y=py+b;T[i]=samp(P[l],W,X,Y);gx[i]=(samp(P[l],W,X+1,Y)-samp(P[l],W,X-1,Y))*.5f;gy[i]=(samp(P[l],W,X,Y+1)-samp(P[l],W,X,Y-1))*.5f;mx+=gx[i];my+=gy[i];mt+=T[i];}
      mx/=S*S;my/=S*S;mt/=S*S;float xx=0,yy=0,xy=0;for(i=0;i<S*S;i++){gx[i]-=mx;gy[i]-=my;T[i]-=mt;xx+=gx[i]*gx[i];yy+=gy[i]*gy[i];xy+=gx[i]*gy[i];}
      float D=xx*yy-xy*xy;if(D<400.f){if(l)continue;ok=0;break;}D=1/D;
      for(int it=0;it<8;it++){float qx=px+ux,qy=py+uy;if(!(qx>R+1&&qy>R+1&&qx<W-R-3&&qy<H-R-3)){ok=l>0?1:0;break;}
        float J[S*S],mj=0;i=0;int ix=(int)(qx-R),iy=(int)(qy-R);float fx=qx-R-ix,fy=qy-R-iy,w00=(1-fx)*(1-fy),w01=fx*(1-fy),w10=(1-fx)*fy,w11=fx*fy;
        for(int b=0;b<S;b++){const u8*p=Q[l]+(long)(iy+b)*W+ix;for(int a=0;a<S;a++,i++){J[i]=p[a]*w00+p[a+1]*w01+p[a+W]*w10+p[a+W+1]*w11;mj+=J[i];}}
        mj/=S*S;float bx=0,by=0,e=0;for(i=0;i<S*S;i++){float d=T[i]-(J[i]-mj);bx+=d*gx[i];by+=d*gy[i];e+=d<0?-d:d;}
        err=e/(S*S);float vx=(yy*bx-xy*by)*D,vy=(xx*by-xy*bx)*D;ux+=vx;uy+=vy;if(vx*vx+vy*vy<.0009f)break;}
      dx=ux/s;dy=uy/s;}
    out[k*3]=x+dx;out[k*3+1]=y+dy;out[k*3+2]=ok?err:-1;}
}
