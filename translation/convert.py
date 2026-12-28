"""Sona Music optional en->zh pack. Developer-side converter only.
Use a recent patched PyTorch with weights_only=True. Input checks are mandatory.
Usage: python convert.py DOWNLOAD_DIR OUTPUT_DIR
"""
import sys, struct, hashlib, json, pathlib
import numpy as np
import torch

root, out = map(pathlib.Path, sys.argv[1:])
out.mkdir(parents=True,exist_ok=True)
def read(name, sha256):
    f = root/name
    with f.open("rb") as src:
        if hashlib.file_digest(src, 'sha256').hexdigest()!=sha256:
            raise ValueError("Wrong revision: "+name)
    return f

vocab=json.loads(read("vocab.json","f1832ca38f7aa158b9a944ff583e4901e6b37d9d4ad9241f03838e636e9cfb03").read_text('utf8'))
spm=read("source.spm","5775ddc9e3ff2fae91554da56468ad35ff56edaba870fea74447bc7234bfdaa8").read_bytes()
assert len(vocab)==65001 and vocab[">>cmn_Hans<<"]==5

def varint(data,pos):
    n=0
    for k in range(10):
        b=data[pos]; pos+=1
        n |= (b&127) << (k*7)
        if b<128: return n,pos
    raise ValueError()
def fields(data):
    i=0
    while i<len(data):
        k,i=varint(data,i)
        t=k&7
        if t==0:v,i=varint(data,i)
        elif t==2:
            size,i=varint(data,i); v=data[i:i+size]; i+=size
        elif t==5:v=data[i:i+4];i+=4
        elif t==1:v=data[i:i+8];i+=8
        else:raise ValueError(t)
        yield k>>3,v

scores={}
for field,piece in fields(spm):
    if field!=1: continue
    obj=dict(fields(piece))
    if obj.get(3,1)==1:
        scores[obj[1].decode('utf8')]=struct.unpack('<f',obj[2])[0]
with (out/'pieces.bin').open('wb') as dst:
    for index,(word,ix) in enumerate(sorted(vocab.items(),key=lambda p:p[1])):
        assert index==ix
        b=word.encode('utf-8')
        dst.write(struct.pack('<fH',scores.get(word,-1e9),len(b)))
        dst.write(b)
weights=read("pytorch_model.bin","69a1d6ec829cee349360b3b677ac0aa99a7d88822d1a6578370029efffdca3f5")
m=torch.load(weights,map_location="cpu",weights_only=True)
with (out/'opus-en-zh.int8').open('wb') as w:
    w.write(b'SONA-OPUS8-1\0\0\0\0')
    def tensor(k,shape,i8=False):
        value=m[k].float().numpy().reshape(shape)
        if i8:
            scale=np.maximum(np.max(np.abs(value),axis=-1)/127,1e-12)
            scale.astype('<f4').tofile(w)
            for offset in range(0,shape[0],1024):
                part=value[offset:offset+1024]
                np.rint(part/scale[offset:offset+1024,None]).clip(-127,127).astype('i1').tofile(w)
        else:value.astype('<f4').tofile(w)
    tensor('model.shared.weight',(65001,512),True)
    tensor('final_logits_bias',(65001,))
    for stack in ('encoder','decoder'):
        tensor(f'model.{stack}.embed_positions.weight',(512,512))
        for i in range(6):
            prefix=f'model.{stack}.layers.{i}.'
            def linear(k,r=512,c=512):
                tensor(prefix+k+'.weight',(r,c),True)
                tensor(prefix+k+'.bias',(r,))
            def norm(k):
                for param in ('weight','bias'):tensor(prefix+k+'.'+param,(512,))
            for kind in (['self_attn'] if stack=='encoder' else ['self_attn','encoder_attn']):
                for part in ['q_proj','k_proj','v_proj','out_proj']:
                    linear(kind+'.'+part)
                norm(kind+'_layer_norm')
            linear('fc1',2048,512)
            linear('fc2',512,2048)
            norm('final_layer_norm')
print("Converted. Source vocabulary entries:",len(scores))
