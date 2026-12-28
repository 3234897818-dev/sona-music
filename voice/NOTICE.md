# Sona Music · 本机听写

- 引擎采用 [whisper.cpp v1.9.6](https://github.com/ggml-org/whisper.cpp/tree/v1.9.6) 的 CPU 实现，附 WhisperCpp-MIT.txt。SonaVoice 是 Sona Music 的独立封装，源码在 voice/Voice.cpp，按项目 MIT 许可提供。
- 使用 [OpenAI Whisper](https://github.com/openai/whisper) 多语言 small 模型的 [GGML Q5_1 转换版](https://huggingface.co/ggerganov/whisper.cpp/tree/5359861c739e955e79d9a303bcbc70fb988958b1)。附 Whisper-MIT.txt。安装时文件名 small.bin，模型字节未再次修改，SHA-256 为 AE85E4A935D7A567BD102FE55AFC16BB595BDB618E11B2FC7591BC08120411BB。
- 二进制用 MinGW-w64 GCC 15.2.0 构建，静态使用 GCC 运行库与 winpthreads。查看 GCC-Runtime-Exception.txt、GCC-COPYING3.txt、MinGW.txt 及 Threads.txt。发行的听写工作程序需要 x64 AVX2、FMA 与 F16C。
- 仅在本机运行。只应听写自己有权处理的音频。音乐伴奏、重叠人声、不同语言、纯音乐和噪声都可能造成识别错误或虚构文字。输出只作为带时间标记的机器草稿。此模型的许可不涵盖输入作品。
