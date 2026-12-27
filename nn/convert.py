# FairScan segmentation model v1.2.0 (GPL-3.0, © Pierre-Yves Nicolas) -> op table + int8 weights for net.c
import sys;sys.path.insert(0,'/home/claude/work')
import numpy as np,tflite
from dump import m,g,names
def raw(i,dt):
    t=g.Tensors(i);return np.frombuffer(m.Buffers(t.Buffer()).DataAsNumpy().tobytes(),dt).reshape(t.ShapeAsNumpy() if t.ShapeLength() else ())
def scale(i):return g.Tensors(i).Quantization().ScaleAsNumpy().astype(np.float32)
T=dict(conv=1,dw=2,add=5,gap=7,interp=8,copy=9,fill=10)
def pad4(n):return (n+3)//4*4
def build(S):
    f=S//32*0+S  # input side
    dims={0:(3,S,S)};alias={};pads={};ops=[];i8=[];sc=[];bi=[];n8=ns=0
    r=lambda b:r(alias[b]) if b in alias else b
    cat={}
    for k in range(g.OperatorsLength()):
        o=g.Operators(k);c=m.OperatorCodes(o.OpcodeIndex());n=names[max(c.BuiltinCode(),c.DeprecatedBuiltinCode())]
        I=[int(x) for x in o.InputsAsNumpy()];O=int(o.OutputsAsNumpy()[0]);opt=o.BuiltinOptions()
        if n=='PAD':alias[O]=I[0];pads[O]=1;continue
        if n in('CONV_2D','DEPTHWISE_CONV_2D'):
            q=(tflite.Conv2DOptions if n=='CONV_2D' else tflite.DepthwiseConv2DOptions)();q.Init(opt.Bytes,opt.Pos)
            a=r(I[0]);ci,h,w=dims[a];W=raw(I[1],np.int8);s=scale(I[1]);B=raw(I[2],np.float32);K=W.shape[1];st=q.StrideW();d=q.DilationWFactor() if K>1 else 1
            p=1 if I[0] in pads else (d*(K-1)//2 if q.Padding()==0 else 0)
            act={0:0,1:1,3:2}[q.FusedActivationFunction()]
            oh=(h+2*p-d*(K-1)-1)//st+1
            if n=='CONV_2D':
                co=W.shape[0];X=W.transpose(0,3,1,2).reshape(co,ci,K*K);C4,I4=pad4(co),pad4(ci);Q=np.zeros((C4,I4,K*K),np.int8);Q[:co,:ci]=X
                pk=Q.reshape(C4//4,4,I4//4,4,K*K).transpose(0,2,4,3,1);t='conv'
            else:
                co=W.shape[3];pk=W[0].reshape(K*K,co).T.reshape(co//4,4,K*K).transpose(0,2,1);C4=co;t='dw'
            SS=np.zeros(C4,np.float32);SS[:co]=s;BB=np.zeros(C4,np.float32);BB[:co]=B
            ops.append(dict(t=t,a=a,o=O,ci=ci,h=h,w=w,co=co,oh=oh,ow=oh,k=K,s=st,p=p,act=act,wo=n8,so=ns,d=d))
            i8.append(pk.tobytes());n8+=pk.size;sc.append(SS);bi.append(BB);ns+=C4;dims[O]=(co,oh,oh)
        elif n=='ADD':
            a,b=r(I[0]),r(I[1]);c_,h,w=dims[a];ops.append(dict(t='add',a=a,b=b,o=O,ci=c_,h=h,w=w,co=c_,oh=h,ow=w));dims[O]=dims[a]
        elif n=='SUM':
            a=r(I[0]);c_,h,w=dims[a];ops.append(dict(t='gap',a=a,o=O,ci=c_,h=h,w=w,co=c_,oh=1,ow=1));dims[O]=(c_,1,1)
        elif n in('MUL','RESHAPE','GATHER_ND'):alias[O]=I[0]
        elif n=='RESIZE_BILINEAR':
            a=r(I[0]);c_,h,w=dims[a]
            if c_==1: OUT=a;break
            if h==1: ops.append(dict(t='fill',a=a,o=O,ci=c_,h=1,w=1,co=c_,oh=S//16,ow=S//16));dims[O]=(c_,S//16,S//16)
            else: ops.append(dict(t='interp',a=a,o=O,ci=c_,h=h,w=w,co=c_,oh=S//4,ow=S//4));dims[O]=(c_,S//4,S//4)
        elif n=='CONCATENATION':
            L=[r(x) for x in I];tot=sum(dims[x][0] for x in L);h=dims[L[0]][1];off=0
            for x in L:
                ops.append(dict(t='copy',a=x,o=O,ci=dims[x][0],h=h,w=h,co=dims[x][0],oh=h,ow=h,sub=off));off+=dims[x][0]*h*h
            dims[O]=(tot,h,h)
        else:raise Exception(n)
    size=lambda b:pad4(dims[b][0])*dims[b][1]*dims[b][2]
    last={}
    for i,o in enumerate(ops):
        for x in(o['a'],o.get('b')):
            if x is not None:last[x]=i
        last.setdefault(o['o'],i)
    last[OUT]=10**9
    free=[];top=[0];off={}
    def alloc(n):
        b=None
        for i,(o,s) in enumerate(free):
            if s>=n and(b is None or s<free[b][1]):b=i
        if b is not None:
            o,s=free.pop(b)
            if s>n:free.append((o+n,s-n))
            return o
        o=top[0];top[0]+=n;return o
    def rel(o,n):
        free.append((o,n));free.sort();q=[]
        for x in free:
            if q and q[-1][0]+q[-1][1]==x[0]:q[-1]=(q[-1][0],q[-1][1]+x[1])
            else:q.append(x)
        free[:]=q
    off[0]=alloc(size(0));tab=[]
    for i,o in enumerate(ops):
        if o['o'] not in off:
            if o['t']=='add' and last[o['a']]==i:off[o['o']]=off[o['a']];o['inpl']=1
            else:off[o['o']]=alloc(size(o['o']))
        for x in{o['a'],o.get('b')}-{None}:
            if last[x]==i and not(o.get('inpl') and x==o['a']):rel(off[x],size(x))
        tab+=[T[o['t']],off[o['a']],off[o['b']] if o.get('b') is not None else 0,off[o['o']]+o.get('sub',0),o['ci'],o['h'],o['w'],o['co'],o['oh'],o['ow'],o.get('k',0),o.get('s',0),o.get('p',0),o.get('act',0),o.get('wo',0),o.get('so',0),o.get('d',1),0,0,0]
    return ops,np.array(tab,np.int32),top[0],off[0],off[OUT],np.concatenate(sc),np.concatenate(bi),b''.join(i8)
sizes=[256];R=[build(s) for s in sizes]
ops,_,_,_,_,sc,bi,w8=R[0];w8+=b'\0'*(-len(w8)%4)
hdr=[0x53464E31,len(ops),len(w8),len(sc),len(sizes),0,0,0]
for s,(o,t,top,i0,o0,*_) in zip(sizes,R):hdr+=[s,top,i0,o0]
hdr=np.array(hdr,np.int32)
open('page.bin','wb').write(hdr.tobytes()+b''.join(r[1].tobytes() for r in R)+sc.tobytes()+bi.tobytes()+w8)
import os;print('ops',len(ops),'arena MB',[r[2]*4/1e6 for r in R],os.path.getsize('page.bin'))
