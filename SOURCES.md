# Sona Music 1.0 Beta 2.2 · 资料来源和使用边界

播放器的 MIT 许可只覆盖本项目有权许可的部分。免费的技术接口、模型许可、第三方内容的展示或改编权分别核实。未发现一种可以免费为所有商业音乐授予封面、歌词、翻译和永久缓存权限的公共接口。使用者须有权处理所选作品，发行者应按发行地区复核条款和权利。这里记录本次工程判断，不构成法律意见。

## 默认可用

- 本地资料匹配读取已选曲目的标签、同名文件、目录图片和用户指定的独立资料目录。相同专辑和专辑艺人的同目录歌曲可共享已有内嵌封面。找不到唯一候选时可以手动导入。
- 可选开放图片检索使用 [Openverse](https://api.openverse.org/v1/) 建立，未经 Openverse 背书或认证。使用前阅读 [服务条款](https://docs.openverse.org/terms_of_service.html)。默认不开启。仅按当前曲目请求，不抓整库。限制来源和授权，未用普通相似图片冒充唱片封面。结果会话内缓存，右键封面或打开音乐资料页可查署名、原作品页和许可。详细规则、人工核过的清单、缩放与裁切见 [封面来源说明](COVER-SOURCES.md)。开放图片仍可能被错误标注，热门商业歌曲缺图很常见。
- 完整安装的多语言本机听写使用 [Whisper](https://github.com/openai/whisper#license) 和 [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/v1.9.6)，使用 MIT 许可的 [量化模型](https://huggingface.co/ggerganov/whisper.cpp)。详见安装目录 Voice/NOTICE.md 或源码 voice/NOTICE.md。识别结果为机器草稿，可能错行、漏字或凭空生成文本，无法代替正式歌词。限 15 分钟以内可用本地解码器读取的音频。切歌会停止未完成的任务。
- 完整安装的本机英译中基于 [Helsinki-NLP OPUS-MT 英中模型](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh) 的 Apache 2.0 版本，已量化，CPU 运行。只处理本地文本，包括听写结果。优先已有译文，短句、俚语、跨行语义和语言判断可能出错。详见 Translation/NOTICE.md。模型不授予翻译作品的权利。

## 发布者预留的可选歌词来源

本测试版 sources.json 的 projectUrl 和 lrcShareKey 均为空。普通用户无需注册。不允许填入假身份、个人私密信息或他人的密钥。仅当发行者已经具备真实项目联系页及相应内容使用条件时，才应启用有关功能。受限接口代码许可与对外服务许可相互独立。源码包和安装包包含 sources.json，请勿放入任何需要保密的字段。需要单独保护的密钥不适合放进客户端。

1. projectUrl 是真实、公开、可联系维护者且不含认证信息的 HTTPS 项目主页。配置后用于 [Wikimedia 身份标识](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy) 和 [LRCLIB 客户端标识](https://lrclib.net/docs)。LRCLIB 允许免费访问，仍须遵守 [API 条款](https://lrclib.net/developers/terms) 和 [网站条款](https://lrclib.net/terms)。本实现只在用户确认有权使用该曲歌词后先请求摘要，歌手、歌名以及已知专辑需匹配，时长差不超过 2 秒；多个不同专辑未消歧时不下载。按编号取回后再次检查。仅供本曲临时显示，不长期落盘，不送入翻译，不随安装包分发。
2. [LrcShare 使用要求](https://api.lrcshare.com/docs/guide/requirements.html) 规定开发者须为整个公开项目申请应用级密钥，先取目录、串行查询再按编号读取。其 [FAQ](https://api.lrcshare.com/docs/faq.html) 说明非商业本地播放器的使用场景和署名要求。只有在取得允许公开内置的本项目凭证，并落实必要的内容授权后，才可由发行者配置 lrcShareKey。不得使用未获许可的密钥，不得要求终端用户逐人申请。保留版本署名和随附译文，不对在线文字再译。商业发行应先另行取得许可或禁用。接口已按 [曲目文档](https://api.lrcshare.com/docs/api/song.html) 开发，当前未申请、未接通正式服务。
3. 两者都可用时先查 LrcShare，再尝试 LRCLIB。空结果、网络异常、限流或无法确认版本时仍能导入本地资料。接口或条款变更可能需要更新。授权确认只表达用户已合法取得相应权利，点击本身不会创造任何授权。

## 未内置的渠道

- [iTunes 搜索接口](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/) 对专辑宣传素材有推广、购买入口等用途限制。[Cover Art Archive](https://musicbrainz.org/doc/Cover_Art_Archive) 提供公开访问，未对全部作品授予通用再利用许可。没有将二者当作通用免费封面库。
- [Musixmatch](https://developer.musixmatch.com/terms) 及 [Jamendo](https://devportal.jamendo.com/api_terms_of_use) 另有应用注册、授权、展示或缓存条件。未接入需私密密钥的服务。未使用非官方音乐平台抓取接口、第三方下载站或在线翻译代理。
- 中国大陆发行前还应复核 [著作权法](https://www.ncac.gov.cn/xxfb/flfg/flfg_532/202103/t20210309_50530.html) 等适用规定，包括作品翻译、复制和信息网络传播。其他地区相应要求可能不同。
