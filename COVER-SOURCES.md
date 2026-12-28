# Sona Music 封面来源与授权

Beta 2.2 的图片检索使用 Openverse，未经 Openverse 背书或认证。所查图片各自遵守作品页标注的许可，不能按播放器的 MIT 许可另行分发。没有向安装器或源码包添加真实唱片封面。

## 使用条件和范围

1. 优先使用歌曲自带图片和本地图片。联网为可选项，仅在用户需要时为当前歌曲查图。未命中时沿用播放器自绘占位图，右键可另选本地图片。
2. 先检查附表中已经逐张复核过作品页的艺术家和专辑名，命中时直接从 upload.wikimedia.org 读取对应静态图片。没有专辑标签时不猜测所属专辑，只接受明确标为该单曲的封面。
3. 未配置真实项目联系方式时，其他请求通过 [Openverse 官方图片搜索 API](https://api.openverse.org/v1/) 在 Wikimedia Commons 来源中检索。仅发送艺术家和专辑名，无专辑时用歌曲名。使用该服务需同意 [Openverse 条款](https://docs.openverse.org/terms_of_service.html)。服务可调整或限制匿名请求，不应批量抓取数据或规避限额。测试时服务报告的匿名搜索限额为每天 10 次，以服务器实际响应为准。
4. Openverse 不为第三方版权作保证。除已审核清单外，来自匿名接口的候选图片须同时满足作品和艺术家精确匹配、来源和许可明确、原图内嵌的 XMP 作者与许可记录相符。只支持检查标准 JPEG APP1 XMP，缺失或无法解析的候选不会展示。即使找到图片也可能因此被排除。
5. 发行者在 sources.json 配置可联系项目维护者的真实公开 projectUrl 后，通用查询改用 [Wikimedia Commons 官方接口](https://commons.wikimedia.org/wiki/Commons:Machine-readable_data)。通过 [Imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo) 读取原作品的作者、说明及授权，须符合 [API 使用规范](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines)、[客户端标识政策](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy) 和 [媒体再利用规范](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)。没有项目网址时不会用假身份调用该 API。
6. 仅接受明确可再利用的 CC0 1.0、CC BY 及 CC BY-SA 的指定版本。未注明授权、仅限非商业、禁止改编、存在争议或多个符合条件的封面时不自动选图。图片限 Wikimedia Commons 的 HTTPS 静态图片域名，拒绝跨域重定向、非图片内容、超过 750 万字节或非近似方形的图片。
7. 同时只进行一个请求，相邻请求起始间隔至少 1.3 秒。同专辑尽量复用会话内的上一张封面，未命中短时去重。服务暂时不可用或繁忙时，按服务返回的等待时间退避。不会自动将联网封面写入音频标签或歌曲文件夹。
8. 推荐优先使用本地封面。热门商业作品的封面经常没有可核验的开放授权，不能承诺匹配率。第三方标注可能错误，公开使用或另行传播前需查看具体作品的原始许可、署名要求及其他权利。MusicBrainz 的 [Cover Art Archive 使用说明](https://musicbrainz.org/doc/Cover_Art_Archive) 未提供适用于整库的开放图像许可，因此没有将所有可检索到的图片直接拿来使用。

## 署名与变更

图片详情保留标题、作者、来源、作品页、许可名称和许可地址。如有额外署名要求，也在图片署名里列出。显示时可能进行缩放、裁切及虚化。对需相同方式共享的作品，图片衍生部分沿用原图许可。作者和服务提供方均未因此为本软件背书。

[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

## 预先核对的专辑图像

下表仅包含作品页索引。各条目的制作人、许可和原始发布信息以链接中的作品页为准。部分作品页有授权复查或 Wikimedia 志愿者权限确认记录。附表只适用于列出的作品及版次，不能据此推定该艺人的其他图片或歌曲使用同样许可。

| 艺术家 | 专辑和图片授权页 | 图片署名 | 所选许可 |
|---|---|---|---|
| zero-project | [Ambient symphony](https://commons.wikimedia.org/wiki/File:Zero-project_-_Ambient_symphony.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [Autumn prelude](https://commons.wikimedia.org/wiki/File:Zero-project_-_Autumn_prelude.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [Celtic dream (Jamendo edition)](https://commons.wikimedia.org/wiki/File:Zero-project_-_Celtic_dream_%28Jamendo_edition%29.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [Disabled emotions suite](https://commons.wikimedia.org/wiki/File:Zero-project_-_Disabled_emotions_suite.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [e-world](https://commons.wikimedia.org/wiki/File:Zero-project_-_e-world.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [Earth](https://commons.wikimedia.org/wiki/File:Zero-project_-_Earth.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [Fairytale 2: The orchestral expansion](https://commons.wikimedia.org/wiki/File:Zero-project_-_Fairytale_2_The_orchestral_expansion.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [Fairytale 2](https://commons.wikimedia.org/wiki/File:Zero-project_-_Fairytale_2.jpg) | zero-project | CC BY-SA 3.0 |
| zero-project | [Fairytale](https://commons.wikimedia.org/wiki/File:Zero-project_-_Fairytale.jpg) | zero-project | CC BY-SA 3.0 |
| Josh Woodward | [Breadcrumbs](https://commons.wikimedia.org/wiki/File:Breadcrumbs_%28album%29.jpg) | Josh Woodward | CC BY 3.0 |
| Josh Woodward | [Ashes](https://commons.wikimedia.org/wiki/File:Josh_Woodward_-_Ashes_-_cover.jpg) | Josh Woodward | CC BY 3.0 |
| Josh Woodward | [The Simple Life](https://commons.wikimedia.org/wiki/File:Josh_Wooward_-_The_Simple_Life.jpg) | Josh Woodward | CC BY 3.0 |
| Josh Woodward | [Here Today](https://commons.wikimedia.org/wiki/File:JoshWoodward_HereToday.jpg) | Josh Woodward | CC BY 3.0 |
| Josh Woodward | [Crawford Street](https://commons.wikimedia.org/wiki/File:JoshWoodward_CrawfordStreet.jpg) | Josh Woodward | CC BY 3.0 |
| Unsane | [Wreck](https://commons.wikimedia.org/wiki/File:Unsane_-_Wreck_Cover.jpg) | Sound Pollution | CC BY 3.0 |
| DJ Fresh | [Kryptonite](https://commons.wikimedia.org/wiki/File:Kryptonite_-_DJ_Fresh.jpg) | DJ Fresh | CC BY-SA 3.0 |
| Todd Graham | [Bustin' Loose!](https://commons.wikimedia.org/wiki/File:Todd_Graham_-_Bustin%27_Loose_cover.jpg) | Barry Taylor | CC BY-SA 4.0 |
