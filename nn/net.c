// Tiny single-purpose CNN runtime (NC4HW4 float32, WebAssembly SIMD).
#include <stdint.h>
#include <wasm_simd128.h>
#ifdef RELAXED
#define MLA(a,b,c) wasm_f32x4_relaxed_madd(b,c,a)
#else
#define MLA(a,b,c) wasm_f32x4_add(a,wasm_f32x4_mul(b,c))
#endif
#define V v128_t
#define LD(p) wasm_v128_load(p)
#define ST(p,v) wasm_v128_store(p,v)
#define EXP __attribute__((visibility("default")))
extern unsigned char __heap_base;
static uint32_t brk_=0;
EXP void* alloc(uint32_t n){
  if(!brk_)brk_=((uint32_t)&__heap_base+63)&~63u;
  uint32_t r=brk_; brk_+=(n+63)&~63u;
  uint32_t have=__builtin_wasm_memory_size(0)*65536u;
  if(brk_>have) if(__builtin_wasm_memory_grow(0,(brk_-have+65535)/65536)==(unsigned long)-1) return 0;
  return (void*)r;
}
typedef struct{int32_t t,a,b,o,ci,h,w,co,oh,ow,k,s,p,act,wo,so,d,x0,x1,x2;}Op;
static inline V act_(V v,int a){if(!a)return v;v=wasm_f32x4_pmax(wasm_f32x4_const_splat(0),v);return a==2?wasm_f32x4_pmin(wasm_f32x4_const_splat(6),v):v;}
static const float* padIn(const float*in,int cb,int h,int w,int p,float*tmp,int*pw,int*ph){
  if(!p){*pw=w;*ph=h;return in;}
  int W=w+2*p,H=h+2*p;*pw=W;*ph=H; V z=wasm_f32x4_const_splat(0);
  for(int c=0;c<cb;c++){float*d=tmp+(long)c*W*H*4;const float*s=in+(long)c*w*h*4;
    for(int y=0;y<H;y++)for(int x=0;x<W;x++,d+=4){int yy=y-p,xx=x-p;ST(d,(yy<0||xx<0||yy>=h||xx>=w)?z:LD(s+(yy*w+xx)*4));}}
  return tmp;
}
#define KSTEP(n) { V s=wasm_v128_load32_splat(ip+(n)*st+0); a##n=MLA(a##n,s,w0); s=wasm_v128_load32_splat(ip+(n)*st+1); a##n=MLA(a##n,s,w1); s=wasm_v128_load32_splat(ip+(n)*st+2); a##n=MLA(a##n,s,w2); s=wasm_v128_load32_splat(ip+(n)*st+3); a##n=MLA(a##n,s,w3);}
static inline __attribute__((always_inline)) void conv_(const float*in,int cib,int W,int H,float*out,int cob,int oh,int ow,int k,int s,int act,const float*w,const float*b){
  long plane=(long)W*H*4; int st=s*4;
  for(int ob=0;ob<cob;ob++,w+=(long)cib*k*k*16,b+=4){
    float*o=out+(long)ob*ow*oh*4; V bias=LD(b);
    for(int y=0;y<oh;y++){ int x=0;
      const float*row=in+(long)y*s*W*4;
      for(;x+8<=ow;x+=8,o+=32){
        V a0=bias,a1=bias,a2=bias,a3=bias,a4=bias,a5=bias,a6=bias,a7=bias; const float*wp=w;
        for(int ib=0;ib<cib;ib++){const float*base=row+ib*plane+x*st;
          for(int ky=0;ky<k;ky++)for(int kx=0;kx<k;kx++,wp+=16){const float*ip=base+(ky*W+kx)*4;
            V w0=LD(wp),w1=LD(wp+4),w2=LD(wp+8),w3=LD(wp+12);
            KSTEP(0)KSTEP(1)KSTEP(2)KSTEP(3)KSTEP(4)KSTEP(5)KSTEP(6)KSTEP(7)}}
        ST(o,act_(a0,act));ST(o+4,act_(a1,act));ST(o+8,act_(a2,act));ST(o+12,act_(a3,act));ST(o+16,act_(a4,act));ST(o+20,act_(a5,act));ST(o+24,act_(a6,act));ST(o+28,act_(a7,act));
      }
      for(;x<ow;x++,o+=4){V a0=bias;const float*wp=w;
        for(int ib=0;ib<cib;ib++){const float*base=row+ib*plane+x*st;
          for(int ky=0;ky<k;ky++)for(int kx=0;kx<k;kx++,wp+=16){const float*ip=base+(ky*W+kx)*4;V w0=LD(wp),w1=LD(wp+4),w2=LD(wp+8),w3=LD(wp+12);KSTEP(0)}}
        ST(o,act_(a0,act));}
    }}
}
static void conv(const float*in,int cib,int W,int H,float*out,int cob,int oh,int ow,int k,int s,int act,const float*w,const float*b){
  if(k==1&&s==1)conv_(in,cib,W,H,out,cob,oh,ow,1,1,act,w,b);else if(k==3&&s==1)conv_(in,cib,W,H,out,cob,oh,ow,3,1,act,w,b);else conv_(in,cib,W,H,out,cob,oh,ow,k,s,act,w,b);
}

#ifdef RELAXED
// a: input quantised to 0..127 (zero point zp), 4 bytes per pixel and channel group. w: int8 [ob][ib][o4][i4]
#define D8(n) a##n=wasm_i32x4_relaxed_dot_i8x16_i7x16_add(w0,wasm_v128_load32_splat(ip+(n)*4),a##n);
static void conv8(const float*in,int cib,long N,float*out,int cob,int act,const int8_t*w,const float*sc,const float*b,uint8_t*q){
  long n4=(long)cib*N; V lo=wasm_f32x4_const_splat(0),hi=lo; for(long j=0;j<n4;j++){V v=LD(in+j*4);lo=wasm_f32x4_pmin(lo,v);hi=wasm_f32x4_pmax(hi,v);}
  float l[4],h[4];ST(l,lo);ST(h,hi);float mn=0,mx=1e-6f;for(int i=0;i<4;i++){if(l[i]<mn)mn=l[i];if(h[i]>mx)mx=h[i];}
  int zp=0;float s=mx/127.f;if(mn<0){s=(mx-mn)/126.f;zp=(int)(-mn/s+.5f);if(zp>126)zp=126;if(mx/s+zp>127)s=mx/(127-zp);}
  V inv=wasm_f32x4_splat(1/s),Z=wasm_f32x4_splat((float)zp+.5f);
  long j=0;for(;j+4<=n4;j+=4){V r[4];for(int k=0;k<4;k++)r[k]=wasm_i32x4_trunc_sat_f32x4(MLA(Z,LD(in+(j+k)*4),inv));
    V x=wasm_u8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(r[0],r[1]),wasm_i16x8_narrow_i32x4(r[2],r[3]));ST(q+j*4,wasm_u8x16_min(x,wasm_i8x16_const_splat(127)));}
  for(;j<n4;j++){float t[4];ST(t,MLA(Z,LD(in+j*4),inv));for(int k=0;k<4;k++){int v=(int)t[k];q[j*4+k]=v<0?0:v>127?127:v;}}
  for(int ob=0;ob<cob;ob++,w+=(long)cib*16,b+=4,sc+=4){float*o=out+(long)ob*N*4;
    int32_t sum[4]={0,0,0,0};if(zp)for(int ib=0;ib<cib;ib++)for(int o4=0;o4<4;o4++)for(int i=0;i<4;i++)sum[o4]+=w[ib*16+o4*4+i];
    V base=wasm_i32x4_make(-zp*sum[0],-zp*sum[1],-zp*sum[2],-zp*sum[3]),S=wasm_f32x4_mul(LD(sc),wasm_f32x4_splat(s)),B=LD(b);
    #define OUT(n) ST(o+(n)*4,act_(MLA(B,wasm_f32x4_convert_i32x4(a##n),S),act));
    long x=0;for(;x+8<=N;x+=8,o+=32){V a0=base,a1=base,a2=base,a3=base,a4=base,a5=base,a6=base,a7=base;const int8_t*wp=w;const uint8_t*ip=q+x*4;
      for(int ib=0;ib<cib;ib++,wp+=16,ip+=N*4){V w0=LD(wp);D8(0)D8(1)D8(2)D8(3)D8(4)D8(5)D8(6)D8(7)}
      OUT(0)OUT(1)OUT(2)OUT(3)OUT(4)OUT(5)OUT(6)OUT(7)}
    for(;x<N;x++,o+=4){V a0=base;const int8_t*wp=w;const uint8_t*ip=q+x*4;for(int ib=0;ib<cib;ib++,wp+=16,ip+=N*4){V w0=LD(wp);D8(0)}OUT(0)}
  }
}
// int8 weights arrive as [i4][o4]; the dot kernel wants [o4][i4]
EXP void prep8(const Op*ops,int n,int8_t*q){for(int i=0;i<n;i++){const Op*p=ops+i;if(p->t!=1||p->k!=1)continue;long c=(long)((p->co+3)/4)*((p->ci+3)/4);int8_t*w=q+p->wo;
  for(long j=0;j<c;j++,w+=16){V x=LD(w);ST(w,wasm_i8x16_shuffle(x,x,0,4,8,12,1,5,9,13,2,6,10,14,3,7,11,15));}}}
#endif
static void dw(const float*in,int cb,int h,int w,int p,int d,float*out,int oh,int ow,int k,int s,int act,const float*wt,const float*b){
  long plane=(long)w*h*4;
  for(int c=0;c<cb;c++,wt+=k*k*4,b+=4){float*o=out+(long)c*ow*oh*4;const float*I=in+c*plane;V bias=LD(b);
    for(int y=0;y<oh;y++)for(int x=0;x<ow;x++,o+=4){int y0=y*s-p,x0=x*s-p;V a=bias;
      if(k==3&&y0>=0&&x0>=0&&y0+2*d<h&&x0+2*d<w){const float*q=I+((long)y0*w+x0)*4;long R=(long)d*w*4,D=d*4;
        a=MLA(a,LD(q),LD(wt));a=MLA(a,LD(q+D),LD(wt+4));a=MLA(a,LD(q+2*D),LD(wt+8));q+=R;
        a=MLA(a,LD(q),LD(wt+12));a=MLA(a,LD(q+D),LD(wt+16));a=MLA(a,LD(q+2*D),LD(wt+20));q+=R;
        a=MLA(a,LD(q),LD(wt+24));a=MLA(a,LD(q+D),LD(wt+28));a=MLA(a,LD(q+2*D),LD(wt+32));
      }else for(int ky=0;ky<k;ky++){int yy=y0+ky*d;if(yy<0||yy>=h)continue;for(int kx=0;kx<k;kx++){int xx=x0+kx*d;if(xx<0||xx>=w)continue;a=MLA(a,LD(I+((long)yy*w+xx)*4),LD(wt+(ky*k+kx)*4));}}
      ST(o,act_(a,act));}}
}
// weights: int8 -> float, already in packed order
EXP void unpack(const Op*ops,int n,const int8_t*q,const float*sc,float*wf){
  for(int i=0;i<n;i++){const Op*p=ops+i;if(p->t!=1&&p->t!=2)continue;
    int cob=(p->co+3)/4,per=p->t==1?((p->ci+3)/4)*p->k*p->k*4:p->k*p->k;const int8_t*s=q+p->wo;float*d=wf+p->wo;const float*S=sc+p->so;
    for(int o=0;o<cob;o++,S+=4)for(int j=0;j<per;j++,s+=4,d+=4){d[0]=s[0]*S[0];d[1]=s[1]*S[1];d[2]=s[2]*S[2];d[3]=s[3]*S[3];}}
}
EXP void run(const Op*ops,int n,float*m,const float*wf,const float*bi,float*tmp,const int8_t*w8,const float*sc){
  for(int i=0;i<n;i++){const Op*p=ops+i;const float*a=m+p->a,*b=m+p->b;float*o=m+p->o;int cb=(p->ci+3)/4;long N=(long)cb*p->h*p->w;
    switch(p->t){
      case 1:{
#ifdef RELAXED
        if(p->k==1){conv8(a,cb,(long)p->h*p->w,o,(p->co+3)/4,p->act,w8+p->wo,sc+p->so,bi+p->so,(uint8_t*)tmp);break;}
#endif
        int W,H;const float*x=padIn(a,cb,p->h,p->w,p->p,tmp,&W,&H);conv(x,cb,W,H,o,(p->co+3)/4,p->oh,p->ow,p->k,p->s,p->act,wf+p->wo,bi+p->so);break;}
      case 2:dw(a,cb,p->h,p->w,p->p,p->d,o,p->oh,p->ow,p->k,p->s,p->act,wf+p->wo,bi+p->so);break;
      case 5:for(long j=0;j<N;j++,a+=4,b+=4,o+=4)ST(o,wasm_f32x4_add(LD(a),LD(b)));break;
      case 7:{int S=p->h*p->w;V d=wasm_f32x4_splat(1.f/S);for(int c=0;c<cb;c++,o+=4){V v=wasm_f32x4_const_splat(0);for(int j=0;j<S;j++,a+=4)v=wasm_f32x4_add(v,LD(a));ST(o,wasm_f32x4_mul(v,d));}break;}
      case 8:{ // bilinear, corners aligned
        float sy=(float)(p->h-1)/(p->oh-1),sx=(float)(p->w-1)/(p->ow-1);
        for(int c=0;c<cb;c++,a+=p->h*p->w*4)for(int y=0;y<p->oh;y++){float fy=y*sy;int y0=(int)fy;if(y0>p->h-2)y0=p->h-2;V Y=wasm_f32x4_splat(fy-y0);
          for(int x=0;x<p->ow;x++,o+=4){float fx=x*sx;int x0=(int)fx;if(x0>p->w-2)x0=p->w-2;V X=wasm_f32x4_splat(fx-x0);
            const float*q=a+(y0*p->w+x0)*4;V t=LD(q),u=LD(q+p->w*4);t=MLA(t,wasm_f32x4_sub(LD(q+4),t),X);u=MLA(u,wasm_f32x4_sub(LD(q+p->w*4+4),u),X);ST(o,MLA(t,wasm_f32x4_sub(u,t),Y));}}
        break;}
      case 9:for(long j=0;j<N;j++,a+=4,o+=4)ST(o,LD(a));break;
      case 10:for(int c=0;c<cb;c++,a+=4){V v=LD(a);for(int j=0;j<p->oh*p->ow;j++,o+=4)ST(o,v);}break;
    }}
}
