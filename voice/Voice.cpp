// Sona Music. MIT. Receives only mono float32 PCM, never a user path.
#include <whisper.h>
#include <cstdio>
#include <cmath>
#include <algorithm>
#include <string>
#include <vector>
#include <fcntl.h>
#include <io.h>
int main() {
    _setmode(_fileno(stdin),_O_BINARY);
    _setmode(_fileno(stdout),_O_BINARY);
    std::vector<float> samples;
    samples.reserve(16000*90);
    float block[8192];
    double energy=0;
    for(;;) {
        size_t n=fread(block,sizeof(float),8192,stdin);
        if(!n)break;
        if(samples.size()+n>16000*900)return 2;
        for(size_t i=0;i<n;++i) {
            float x=std::isfinite(block[i]) ? std::clamp(block[i],-1.f,1.f):0.f;
            energy+=x*x;samples.push_back(x);
        }
    }
    if(ferror(stdin)||samples.size()<16000 || energy<samples.size()*1.e-7)return 3;
    auto cfg=whisper_context_default_params();cfg.use_gpu=false;
    auto ctx=whisper_init_from_file_with_params("small.bin",cfg);
    if(!ctx)return 4;
    auto p=whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    p.n_threads=4;p.language="auto";p.print_progress=false;p.print_realtime=false;
    p.print_special=false;p.print_timestamps=false;p.translate=false;p.no_context=true;
    p.suppress_nst=true;p.temperature_inc=0;p.no_speech_thold=.6f;
    p.token_timestamps=true;p.max_len=0;
    int result=whisper_full(ctx,p,samples.data(),static_cast<int>(samples.size()));
    if(result==0){
        std::string last;
        long long previous=-1;
        int repeats=0, kept=0;
        auto emit=[&](long long t,std::string s){
            for(auto& c:s)if((unsigned char)c<32)c=' ';
            auto k=s.find_first_not_of(" ");
            if(k==std::string::npos||s.size()>2048||kept>=800)return;
            s.erase(0,k);
            repeats=s==last?repeats+1:0;last=s;
            t=std::max(previous+1,t);
            if(repeats>2||t*160>=static_cast<long long>(samples.size()))return;
            std::printf("[%02lld:%02lld.%02lld]%s\n",t/6000,t/100%60,t%100,s.c_str());
            previous=t;++kept;
        };
        for(int i=0;i<whisper_full_n_segments(ctx)&&kept<800;++i) {
            long long t=whisper_full_get_segment_t0(ctx,i);
            if(t<0 || t*160>=static_cast<long long>(samples.size()))continue;
            if(whisper_full_get_segment_no_speech_prob(ctx,i)>.68f)continue;
            std::string row;
            bool end=false;
            for(int j=0;j<whisper_full_n_tokens(ctx,i);++j){
                auto data=whisper_full_get_token_data(ctx,i,j);
                if(data.id>=whisper_token_eot(ctx))continue;
                std::string part=whisper_full_get_token_text(ctx,i,j);
                if(part.empty())continue;
                // Use word times and punctuation instead of truncating a sentence
                // after a fixed number of characters. Never split a UTF-8 byte pair.
                const bool boundary=part[0]==' ' || (unsigned char)part[0]>=192;
                if(!row.empty() && boundary && data.t0>t+28 && (end || row.size()>=100)){
                    emit(t,row);row.clear();t=data.t0;end=false;
                }
                row+=part;
                end=part.find_first_of(".!?")!=std::string::npos ||
                    part.find(u8"。")!=std::string::npos||part.find(u8"？")!=std::string::npos||part.find(u8"！")!=std::string::npos;
            }
            emit(t,row);
        }
    }
    whisper_free(ctx);
    return result==0 ? 0:5;
}
