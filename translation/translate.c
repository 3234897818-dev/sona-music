/* Sona Open contributors, MIT. CPU-only inference for the fixed Marian en-zh graph.
   stdin/out consist of little-endian uint16 counts followed by uint16 token IDs.
   No network, shell, temporary files, Python runtime or GPU is used. */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>
#include <immintrin.h>

#include <cpuid.h>
#define D 512
#define N 128
#define V 65001
#define M 2048
typedef int8_t i8;
typedef uint16_t u16;
typedef struct { float* scale; i8* w; float* bias; int input,output; } Linear;
typedef struct { float *weight,*bias; } Norm;
typedef struct { Linear query,key,value,output; Norm norm; } Attention;
typedef struct { Attention self,cross; Linear first,second; Norm norm; } Layer;
typedef float Vec[D];
typedef struct { Vec keys[N],values[N]; } Memory;
static Layer encoder[6],decoder[6];
static Linear shared;
static Memory enc,context[6];
static Vec source[N],state;
static float *encPos,*decPos,buf[M],mix[D],delta[D],query[D],scores[N],logits[V];
static uint8_t *cursor,*end;
static HANDLE input,output;
static u16 from[N],to[N];
static void* take(int bytes){
    if(bytes<=0||cursor+bytes>end)ExitProcess(12);
    cursor+=bytes;return cursor-bytes;
}
static void linear(Linear* x,int in,int out){
    x->input=in;x->output=out;
    x->scale=take(out*4);x->w=take(in*out);x->bias=take(out*4);
}
static void norm(Norm* n){n->weight=take(D*4);n->bias=take(D*4);}
static void attention(Attention* a){
    linear(&a->query,D,D);linear(&a->key,D,D);
    linear(&a->value,D,D);linear(&a->output,D,D);norm(&a->norm);
}
static void stack(Layer* l,int decoding){
    for(int i=0;i<6;i++,l++){
        attention(&l->self);if(decoding)attention(&l->cross);
        linear(&l->first,D,M);linear(&l->second,M,D);norm(&l->norm);
    }
}
static void load(void){
    HANDLE file=CreateFileW(L"opus-en-zh.int8",GENERIC_READ,FILE_SHARE_READ,NULL,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,NULL);
    if(file==INVALID_HANDLE_VALUE)ExitProcess(10);
    DWORD size=GetFileSize(file,NULL);
    if(size<70000000||size>90000000)ExitProcess(11);
    HANDLE mapping=CreateFileMappingW(file,NULL,PAGE_READONLY,0,0,NULL);
    if(!mapping)ExitProcess(11);
    cursor=MapViewOfFile(mapping,FILE_MAP_READ,0,0,0);
    if(!cursor)ExitProcess(11);
    end=cursor+size;take(16);
    linear(&shared,D,V);
    encPos=take(512*D*4);stack(encoder,0);
    decPos=take(512*D*4);stack(decoder,1);
    if(cursor!=end)ExitProcess(13);
}
static void (*project)(Linear*,float*,float*);
static void sse2(Linear* m,float* x,float* y){
    const i8* w=m->w;
    for(int r=0;r<m->output;r++){
        __m128 a=_mm_setzero_ps(),b=a;
        for(int j=0;j<m->input;j+=8,w+=8){
            __m128i v=_mm_loadl_epi64((const __m128i*)w);
            v=_mm_unpacklo_epi8(v,_mm_cmpgt_epi8(_mm_setzero_si128(),v));
            __m128i sign=_mm_cmpgt_epi16(_mm_setzero_si128(),v);
            a=_mm_add_ps(a,_mm_mul_ps(_mm_loadu_ps(x+j),_mm_cvtepi32_ps(_mm_unpacklo_epi16(v,sign))));
            b=_mm_add_ps(b,_mm_mul_ps(_mm_loadu_ps(x+j+4),_mm_cvtepi32_ps(_mm_unpackhi_epi16(v,sign))));
        }
        float t[4];_mm_storeu_ps(t,_mm_add_ps(a,b));
        y[r]=m->bias[r]+((t[0]+t[2])+(t[1]+t[3]))*m->scale[r];
    }
}
__attribute__((target("avx2,fma")))
static void avx(Linear* m,float* x,float* y){
    const i8* w=m->w;
    for(int r=0;r<m->output;r++){
        __m256 a=_mm256_setzero_ps(),b=a,c=a,d=a;
        for(int j=0;j<m->input;j+=32,w+=32){
#define DOT(z,k) z=_mm256_fmadd_ps(_mm256_loadu_ps(x+j+k),_mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(_mm_loadl_epi64((const __m128i*)(w+k)))),z)
            DOT(a,0);DOT(b,8);DOT(c,16);DOT(d,24);
#undef DOT
        }
        a=_mm256_add_ps(_mm256_add_ps(a,b),_mm256_add_ps(c,d));
        __m128 s=_mm_add_ps(_mm256_castps256_ps128(a),_mm256_extractf128_ps(a,1));
        s=_mm_hadd_ps(s,s);s=_mm_hadd_ps(s,s);
        y[r]=m->bias[r]+_mm_cvtss_f32(s)*m->scale[r];
    }
}
static int hasAVX(void){
    unsigned int a,b,c,d,lo,hi;
    if(!__get_cpuid(1,&a,&b,&c,&d) || !(c&bit_AVX)||!(c&bit_OSXSAVE)||!(c&bit_FMA))return 0;
    __asm__("xgetbv" : "=a"(lo),"=d"(hi) : "c"(0));
    return (lo&6)==6&&__get_cpuid_count(7,0,&a,&b,&c,&d)&&(b&bit_AVX2);
}
// Range reduction by log(2), then a short polynomial on [-.35, .35].
static float exponent(float x){
    if(x < -80.f)return 0;
    if(x > 80.f)x=80.f;
    int n=(int)(x*1.442695041f+(x>0?.5f:-.5f));
    float z=x-n*.69314718056f;
    union { uint32_t bits; float value; } f={(uint32_t)(n+127)<<23};
    return f.value*(1+z*(1+z*(.5f+z*(.166666667f+z*(.041666667f+z*(.008333333f+z*.00138888889f))))));
}
static void embed(Vec v,int id,int n,float* pos){
    float factor=22.627416998f*shared.scale[id];
    for(int j=0;j<D;j++)v[j]=factor*shared.w[id*D+j]+pos[n*D+j];
}
static void residual(Vec v,Norm* n){
    float mean=0,var=0;
    for(int i=0;i<D;i++){v[i]+=delta[i];mean+=v[i];}
    mean/=D;
    for(int i=0;i<D;i++){float k=v[i]-mean;var+=k*k;}
    float k=1.f/_mm_cvtss_f32(_mm_sqrt_ss(_mm_set_ss(var/D+1e-5f)));
    for(int i=0;i<D;i++)v[i]=(v[i]-mean)*k*n->weight[i]+n->bias[i];
}
static void append(Vec v,Attention* a,Memory* m,int step){
    project(&a->key,v,m->keys[step]);project(&a->value,v,m->values[step]);
}
static void attend(Vec v,Attention* a,Memory* m,int len){
    project(&a->query,v,query);
    for(int off=0;off<D;off+=64){
        float high=-1e30f,total=0;
        for(int i=0;i<len;i++){
            float dot=0;
            for(int j=off;j<off+64;j++)dot+=query[j]*m->keys[i][j];
            scores[i]=dot*.125f;if(scores[i]>high)high=scores[i];
        }
        for(int i=0;i<len;i++){scores[i]=exponent(scores[i]-high);total+=scores[i];}
        for(int j=off;j<off+64;j++)mix[j]=0;
        for(int i=0;i<len;i++){
            float weight=scores[i]/total;
            for(int j=off;j<off+64;j++)mix[j]+=weight*m->values[i][j];
        }
    }
    project(&a->output,mix,delta);
    residual(v,&a->norm);
}
static void feed(Vec v,Layer* l){
    project(&l->first,v,buf);
    for(int i=0;i<M;i++)buf[i]/=1.f+exponent(-buf[i]);
    project(&l->second,buf,delta);residual(v,&l->norm);
}
#define WIDTH 3
typedef struct {u16 text[N]; float score; Memory mem[6];} Beam;
static Beam beams[2][WIDTH];
static float ln(float value){
    union {float f; unsigned i;} w={value};
    int p=(int)(w.i>>23)-127;w.i=0x3f800000|(w.i&0x7fffff);
    float t=(w.f-1)/(w.f+1),t2=t*t;
    return .69314718f*p+2*t*(1+t2*(.33333333f+t2*(.2f+t2*(.142857f+t2*.1111111f))));
}
static void copyVec(Vec a,Vec b){for(int j=0;j<D;j++)a[j]=b[j];}
static int translate(int size){
    for(int i=0;i<size;i++)embed(source[i],from[i],i,encPos);
    for(int l=0;l<6;l++){
        Layer* layer=encoder+l;
        for(int i=0;i<size;i++)append(source[i],&layer->self,&enc,i);
        for(int i=0;i<size;i++){attend(source[i],&layer->self,&enc,size);feed(source[i],layer);}
    }
    for(int l=0;l<6;l++)for(int i=0;i<size;i++)append(source[i],&decoder[l].cross,&context[l],i);
    int width=1,finished=0;
    float winner=-1e20f;
    beams[0][0].score=0;
    for(int step=0;step<N && step<size*3+12;step++){
        Beam *a=beams[step&1],*b=beams[1-(step&1)];
        int parent[WIDTH]={0},idx[WIDTH]={0};
        for(int z=0;z<WIDTH;z++)b[z].score=-1e25f;
        for(int r=0;r<width;r++){
            embed(state,step?a[r].text[step-1]:65000,step,decPos);
            for(int l=0;l<6;l++){
                Layer* layer=decoder+l;
                append(state,&layer->self,a[r].mem+l,step);
                attend(state,&layer->self,a[r].mem+l,step+1);
                attend(state,&layer->cross,&context[l],size);
                feed(state,layer);
            }
            project(&shared,state,logits);
            float high=logits[0],total=0;
            for(int t=1;t<V-1;t++)if(logits[t]>high)high=logits[t];
            for(int t=0;t<V-1;t++)if(logits[t]>high-23)total+=exponent(logits[t]-high);
            float start=a[r].score-high-ln(total);
            if(step>0 && logits[0]>high-7){
                float normalized=(start+logits[0])/(float)_mm_cvtss_f32(_mm_sqrt_ss(_mm_set_ss(step+3)));
                if(normalized>winner){
                    winner=normalized;finished=step;
                    for(int j=0;j<step;j++)to[j]=a[r].text[j];
                }
            }
            for(int t=1;t<V-1;t++){
                float s=start+logits[t];
                if(s<=b[WIDTH-1].score)continue;
                if(step>=4&&a[r].text[step-2]==t&&a[r].text[step-4]==t&&a[r].text[step-3]==a[r].text[step-1])continue;
                int k=WIDTH-1;
                while(k>0&&s>b[k-1].score){b[k].score=b[k-1].score;parent[k]=parent[k-1];idx[k]=idx[k-1];k--;}
                b[k].score=s;parent[k]=r;idx[k]=t;
            }
        }
        if(finished && b[0].score<=winner*(float)_mm_cvtss_f32(_mm_sqrt_ss(_mm_set_ss(step+5))))break;
        width=WIDTH;
        for(int z=0;z<width;z++){
            Beam* p=a+parent[z];
            for(int j=0;j<step;j++)b[z].text[j]=p->text[j];
            b[z].text[step]=idx[z];
            for(int l=0;l<6;l++)for(int j=0;j<=step;j++){
                copyVec(b[z].mem[l].keys[j],p->mem[l].keys[j]);
                copyVec(b[z].mem[l].values[j],p->mem[l].values[j]);
            }
        }
    }
    return finished;
}
static void receive(void* p,DWORD n){
    DWORD r;
    while(n>0){
        if(!ReadFile(input,p,n,&r,NULL)||r==0)ExitProcess(0);
        p=(char*)p+r;n-=r;
    }
}
static void send(void* p,DWORD n){
    DWORD r;
    if(n>0 && (!WriteFile(output,p,n,&r,NULL)||r!=n))ExitProcess(3);
}
void EntryPoint(void){
    input=GetStdHandle(STD_INPUT_HANDLE);output=GetStdHandle(STD_OUTPUT_HANDLE);
    project=hasAVX()?avx:sse2;
    load();
    for(;;){
        u16 size;receive(&size,2);if(size==0)ExitProcess(0);
        if(size>N)ExitProcess(2);
        receive(from,2*size);
        for(int i=0;i<size;i++)if(from[i]>=V)ExitProcess(2);
        u16 n=(u16)translate(size);
        send(&n,2);send(to,2*n);
    }
}


