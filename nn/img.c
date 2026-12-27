// Pixel work for the scanner: perspective warp (bicubic), light flattening, sharpening, tone curve, threshold.
#include <stdint.h>
#include <wasm_simd128.h>
#define V v128_t
#define EXP __attribute__((visibility("default")))
extern unsigned char __heap_base; static uint32_t brk_=0;
EXP void reset(void){brk_=((uint32_t)&__heap_base+63)&~63u;}
EXP void* alloc(uint32_t n){ if(!brk_)reset(); uint32_t r=brk_; brk_+=(n+63)&~63u; uint32_t have=__builtin_wasm_memory_size(0)*65536u;
  if(brk_>have) if(__builtin_wasm_memory_grow(0,(brk_-have+65535)/65536)==(unsigned long)-1){brk_=r;return 0;} return (void*)r; }
static int16_t CW[257][8]; static int cwok=0;
static void cwinit(void){ // Catmull-Rom, Q12
  for(int i=0;i<=256;i++){double t=i/256.,a=-.5,w[4];double x=1+t;w[0]=a*(x*x*x-5*x*x+8*x-4);x=t;w[1]=(a+2)*x*x*x-(a+3)*x*x+1;x=1-t;w[2]=(a+2)*x*x*x-(a+3)*x*x+1;x=2-t;w[3]=a*(x*x*x-5*x*x+8*x-4);
    int s=0,q[4];for(int k=0;k<4;k++){q[k]=(int)(w[k]*4096+(w[k]<0?-.5:.5));s+=q[k];}q[t<.5?1:2]+=4096-s;for(int k=0;k<4;k++)CW[i][k]=q[k];}
  cwok=1;}
// H maps output pixel (x,y) to source position. Rows y0..y1 go to d.
EXP void warp(const uint8_t*s,int sw,int sh,uint8_t*d,int dw,int y0,int y1,const double*H,int cubic){
  if(!cwok)cwinit(); const uint32_t*S=(const uint32_t*)s; long st=sw*4;
  for(int y=y0;y<y1;y++){double yy=y+.5,X=H[0]*.5+H[1]*yy+H[2],Y=H[3]*.5+H[4]*yy+H[5],W=H[6]*.5+H[7]*yy+H[8];
    for(int x=0;x<dw;x++,d+=4,X+=H[0],Y+=H[3],W+=H[6]){
      double iw=1/W,u=X*iw-.5,v=Y*iw-.5; if(!(u>-1))u=-1;if(!(v>-1))v=-1;if(u>sw)u=sw;if(v>sh)v=sh;
      int iu=(int)(u+4)-4,iv=(int)(v+4)-4,fu=(int)((u-iu)*256+.5),fv=(int)((v-iv)*256+.5);
      V r[4];const uint8_t*p; uint32_t tmp[4][4]; long ps;
      if(iu>=1&&iv>=1&&iu+2<sw&&iv+2<sh){p=s+(iv-1)*st+(iu-1)*4;ps=st;
        if(!fu&&!fv){*(uint32_t*)d=S[(long)iv*sw+iu]|0xff000000u;continue;}
      }else{ for(int j=0;j<4;j++){int yj=iv-1+j;yj=yj<0?0:yj>=sh?sh-1:yj;for(int i=0;i<4;i++){int xi=iu-1+i;xi=xi<0?0:xi>=sw?sw-1:xi;tmp[j][i]=S[(long)yj*sw+xi];}} p=(const uint8_t*)tmp;ps=16; }
      if(cubic){
        V w01=wasm_v128_load32_splat(CW[fu]),w23=wasm_v128_load32_splat(CW[fu]+2),acc=wasm_i32x4_const_splat(1<<17);
        for(int j=0;j<4;j++,p+=ps){V q=wasm_v128_load(p);q=wasm_i8x16_shuffle(q,q,0,4,1,5,2,6,3,7,8,12,9,13,10,14,11,15);
          V a=wasm_i32x4_add(wasm_i32x4_dot_i16x8(wasm_u16x8_extend_low_u8x16(q),w01),wasm_i32x4_dot_i16x8(wasm_u16x8_extend_high_u8x16(q),w23));
          acc=wasm_i32x4_add(acc,wasm_i32x4_mul(wasm_i32x4_shr(a,6),wasm_i32x4_splat(CW[fv][j])));}
        acc=wasm_i32x4_shr(acc,18);V n=wasm_i16x8_narrow_i32x4(acc,acc);n=wasm_u8x16_narrow_i16x8(n,n);*(uint32_t*)d=wasm_u32x4_extract_lane(n,0)|0xff000000u;
      }else{const uint8_t*a=p+ps+4,*b=a+ps;for(int c=0;c<3;c++){int t=a[c]*(256-fu)+a[c+4]*fu,k=b[c]*(256-fu)+b[c+4]*fu;d[c]=(t*(256-fv)+k*fv+32768)>>16;}d[3]=255;}
    }}
}
// Multiply by the smooth gain map M (mw×mh×4 floats: gainR,gainG,gainB,threshold)
EXP void gain(uint8_t*d,int dw,int y0,int y1,int dh,const float*M,int mw,int mh){
  float sx=(float)mw/dw,sy=(float)mh/dh;
  for(int y=y0;y<y1;y++){float fy=(y+.5f)*sy-.5f;if(fy<0)fy=0;int iy=(int)fy;if(iy>mh-2)iy=mh>1?mh-2:0;V ty=wasm_f32x4_splat(mh>1?fy-iy:0);if(mh>1&&fy-iy>1)ty=wasm_f32x4_const_splat(1);
    const float*A=M+(long)iy*mw*4,*B=mh>1?A+mw*4:A;
    for(int x=0;x<dw;x++,d+=4){float fx=(x+.5f)*sx-.5f;if(fx<0)fx=0;int ix=(int)fx;if(ix>mw-2)ix=mw-2;float t=fx-ix;if(t>1)t=1;V tx=wasm_f32x4_splat(t);
      V a=wasm_v128_load(A+ix*4),b=wasm_v128_load(B+ix*4);a=wasm_f32x4_add(a,wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(A+ix*4+4),a),tx));b=wasm_f32x4_add(b,wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(B+ix*4+4),b),tx));
      V g=wasm_f32x4_add(a,wasm_f32x4_mul(wasm_f32x4_sub(b,a),ty));g=wasm_f32x4_replace_lane(g,3,1);
      V p=wasm_u32x4_extend_low_u16x8(wasm_u16x8_extend_low_u8x16(wasm_v128_load32_zero(d)));
      V q=wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_add(wasm_f32x4_mul(wasm_f32x4_convert_i32x4(p),g),wasm_f32x4_const_splat(.5f)));
      q=wasm_i16x8_narrow_i32x4(q,q);q=wasm_u8x16_narrow_i16x8(q,q);*(uint32_t*)d=wasm_u32x4_extract_lane(q,0);}}
}
static inline int lum(const uint8_t*p){return (p[0]*77+p[1]*150+p[2]*29+128)>>8;}
// Unsharp mask on brightness. rows: strip of h rows, only pad..h-pad are changed (2 rows of context where there are any)
EXP void sharpen(uint8_t*d,int dw,int h,int a0,int a1,int amt,int16_t*tmp){ // amt Q8; tmp: 3*dw*h int16
  int16_t*L=tmp,*T=tmp+(long)dw*h;
  for(long i=0,n=(long)dw*h;i<n;i++)L[i]=lum(d+i*4);
  for(int y=0;y<h;y++){int16_t*l=L+(long)y*dw,*t=T+(long)y*dw;int x=0;
    for(;x<2&&x<dw;x++){int g=0;static const int k[5]={1,4,6,4,1};for(int i=0;i<5;i++){int xx=x+i-2;xx=xx<0?0:xx>=dw?dw-1:xx;g+=k[i]*l[xx];}t[x]=g;}
    for(;x+10<=dw;x+=8){V c=wasm_v128_load(l+x);V v=wasm_i16x8_add(wasm_i16x8_add(wasm_v128_load(l+x-2),wasm_v128_load(l+x+2)),wasm_i16x8_add(wasm_i16x8_shl(wasm_i16x8_add(wasm_v128_load(l+x-1),wasm_v128_load(l+x+1)),2),wasm_i16x8_add(wasm_i16x8_shl(c,2),wasm_i16x8_shl(c,1))));wasm_v128_store(t+x,v);}
    for(;x<dw;x++){static const int k[5]={1,4,6,4,1};int g=0;for(int i=0;i<5;i++){int xx=x+i-2;xx=xx<0?0:xx>=dw?dw-1:xx;g+=k[i]*l[xx];}t[x]=g;}}
  for(int y=a0;y<a1;y++){int16_t*r[5];for(int i=0;i<5;i++){int yy=y+i-2;yy=yy<0?0:yy>=h?h-1:yy;r[i]=T+(long)yy*dw;}
    uint8_t*p=d+(long)y*dw*4;int16_t*l=L+(long)y*dw;
    for(int x=0;x<dw;x++,p+=4){int b=(r[0][x]+4*r[1][x]+6*r[2][x]+4*r[3][x]+r[4][x]+128)>>8;int e=((l[x]-b)*amt)>>8;if(!e)continue;if(e>60)e=60;if(e<-90)e=-90;
      for(int c=0;c<3;c++){int v=p[c]+e;p[c]=v<0?0:v>255?255:v;}}}
}
// Saturation (Q8) then the tone curve. mode 0 colour, 1 grey
EXP void curve(uint8_t*d,long n,int sat,const uint8_t*lut,int mode){
  if(mode==1){for(long i=0;i<n;i++,d+=4){d[0]=d[1]=d[2]=lut[lum(d)];}return;}
  if(sat==256){for(long i=0;i<n;i++,d+=4){d[0]=lut[d[0]];d[1]=lut[d[1]];d[2]=lut[d[2]];}return;}
  for(long i=0;i<n;i++,d+=4){int L=lum(d);for(int c=0;c<3;c++){int v=L+(((d[c]-L)*sat)>>8);d[c]=lut[v<0?0:v>255?255:v];}}
}
// Black or white, against the threshold in channel 3 of the map; soft>0 leaves grey edges
EXP void bw(uint8_t*d,int dw,int y0,int y1,int dh,const float*M,int mw,int mh,float soft,float shift){
  float sx=(float)mw/dw,sy=(float)mh/dh;
  for(int y=y0;y<y1;y++){float fy=(y+.5f)*sy-.5f;if(fy<0)fy=0;int iy=(int)fy;if(iy>mh-2)iy=mh>1?mh-2:0;float ty=mh>1?fy-iy:0;if(ty>1)ty=1;const float*A=M+(long)iy*mw*4+3,*B=mh>1?A+mw*4:A;
    for(int x=0;x<dw;x++,d+=4){float fx=(x+.5f)*sx-.5f;if(fx<0)fx=0;int ix=(int)fx;if(ix>mw-2)ix=mw-2;float t=fx-ix;if(t>1)t=1;
      float a=A[ix*4]+(A[ix*4+4]-A[ix*4])*t,b=B[ix*4]+(B[ix*4+4]-B[ix*4])*t,T=a+(b-a)*ty+shift;int L=lum(d),o;
      if(soft<=0)o=L>=T?255:0;else{float lo=T-soft*.6f,z=(L-lo)/(T+(236-T)*.5f-lo);o=z<=0?0:z>=1?255:(int)(z*255);}
      d[0]=d[1]=d[2]=o;}}
}
// Pack a strip of black/white pixels to 1 bit, white = 1
EXP void pack1(const uint8_t*d,int dw,int h,uint8_t*o){int rb=(dw+7)/8;for(int y=0;y<h;y++,o+=rb){for(int b=0;b<rb;b++){int v=0;for(int k=0;k<8;k++){int x=b*8+k;v=v<<1|(x<dw?(d[((long)y*dw+x)*4]>127):1);}o[b]=v;}}}
