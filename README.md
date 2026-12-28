<div align="center">

# Sona Music

**Windows 本地音乐播放器 · 黑胶唱片 · 环形频谱 · 双语歌词**

A Windows music player for your local library, with a spinning record, a live spectrum and synced lyrics.

**Windows x64**　·　**1.0 Beta 2.2**　·　**MIT**

[下载 Windows 版](https://github.com/3234897818-dev/sona-music/releases/download/v1.0.0-beta.2.2/Sona-Music-1.0.0-beta.2.2-Windows-x64-Setup.exe)　·　[安装与使用](#安装与使用)　·　[隐私说明](PRIVACY.md)　·　[版本记录](CHANGELOG.md)　·　[从源码构建](#从源码构建)

</div>

![Sona Music 双栏界面，左侧为黑胶唱片，右侧显示本地音乐库](docs/images/library.png)

把音乐文件夹交给 Sona Music，选一首歌就能听。唱片、背景和选中颜色会随封面变化。拖动唱片可以快进，点击中心可以展开歌词，鼠标移到上一首或下一首即可查看播放队列。

## 安装与使用

在 [Releases](https://github.com/3234897818-dev/sona-music/releases) 页面下载 [Sona-Music-1.0.0-beta.2.2-Windows-x64-Setup.exe](https://github.com/3234897818-dev/sona-music/releases/download/v1.0.0-beta.2.2/Sona-Music-1.0.0-beta.2.2-Windows-x64-Setup.exe)（约 250 MiB）。同一安装器提供以下选项。

| 安装选项 | 包含内容 |
| --- | --- |
| 轻量安装 | 本地播放、歌单、桌面歌词、频谱和主题 |
| 完整安装 | 另含本机人声听写及离线英译中模型 |
| 自定义安装 | 分别选择听写和翻译组件 |

1. 使用 Windows 10 2004 或更高版本的 x64 系统，需 .NET Framework 4.8 和 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。播放器无需注册，基础播放可离线使用。
2. 选择音乐文件夹或单独添加文件。可将同名图片和歌词放在歌曲旁边，例如 <code>Morning.flac</code>、<code>Morning.jpg</code>、<code>Morning.lrc</code> 和 <code>Morning.zh.lrc</code>。
3. 点击唱片中心或「词」切换歌词，使用翻译图标显示已有的中文译文。需要本机听写或英译中时，在「播放设置 → 音乐资料与翻译」中单独开启。自动联网查封面、自动听写和自动翻译默认关闭。

> 此测试版安装器未做数字签名。下载后可用 PowerShell 的 <code>Get-FileHash</code> 与同一版本的 <code>SHA256SUMS.txt</code> 核对文件完整性。

## 播放器里的几个细节

| 想做什么 | 操作 |
| --- | --- |
| 调整播放位置 | 拖动进度条，也可以转动黑胶或环形频谱。松开后从所选位置继续。 |
| 换一个歌单 | 鼠标悬停在切歌按钮上，在小列表里切换队列、全部音乐、收藏、最近播放或自建歌单。 |
| 只看唱片或曲库 | 拖动分栏线到一侧，双击分栏线恢复默认比例。迷你窗口会沿用左栏的宽高比。 |
| 看歌词 | 点击当前封面查看逐句歌词，或打开独立桌面歌词和透明频谱。两者可以分别缩放和固定。 |
| 调节声音 | 使用六段均衡器、预设与低音调节。音质受源文件、系统解码和输出设备影响。 |
| 换个氛围 | 在节日主题中选择春节、元宵、端午、七夕、中秋、万圣节或圣诞节，也可按日期自动切换或关闭。 |

<p align="center">
  <img src="docs/images/lyrics.png" width="68%" alt="环形频谱与同步中英文歌词">
  <img src="docs/images/mini.png" width="28%" alt="迷你播放器">
</p>

<p align="center"><sub>图片来自独立演示曲库。曲目、艺人、封面和歌词为演示内容，频谱由模拟信号驱动。安装包不含演示音频或用户资料。</sub></p>

**关闭与退出**　默认点击关闭会收起到系统托盘。要完全退出，请右击托盘图标，或在播放设置底部选择「退出 Sona Music」。若快捷键已被其他程序占用，设置中会显示提示。

## 功能边界

- 本地歌词优先。支持内嵌歌词和 LRC、YRC、ELRC 等时间轴，手动导入另支持 TXT。只有逐句时间时，逐字高亮的时间可能是估算值。
- 听写用于生成带时间标记的草稿，伴奏、合唱或长间奏会影响准确度。要求支持 AVX2、FMA、F16C 的 x64 处理器和本机可解码的音频，单曲最长 15 分钟。离线英译中仅处理英文，结果可手动校对。
- 在线歌词服务在本版本中未配置。封面检索仅在用户选择时使用 Openverse 或 Wikimedia Commons，开放许可库不保证能匹配商业专辑。详见[封面来源](COVER-SOURCES.md)、[资料来源](SOURCES.md)和[隐私说明](PRIVACY.md)。
- 播放使用 NAudio 和 Windows 本地解码器，失败时可尝试 WebView2 备用播放。实际格式支持取决于系统。安装包不含 FFmpeg，也不会自动下载。可选解码说明见下方构建文档。

## 音乐、封面与歌词

Sona Music 是免费开源的本地播放器。项目不提供歌曲下载服务，安装包中不含曲库、商业专辑封面或歌词。

- 请从允许下载和本地播放的正规渠道取得音乐，或导入自己的作品。请遵守来源平台的使用条款与作品许可。
- 播放器会优先读取文件中已有的封面。需要补图时，可以选择自己设计的图片、获准使用的封面，或在相关工具允许的范围内用 AI 创作原创图片。右键唱片即可选择本地图片。也可以将同名图片放在音乐文件旁。
- 请仅在有权使用相关音频和文字时导入歌词、听写或翻译。机器生成内容可能有误，使用 AI 不会自动取得他人作品的授权。
- 发布歌单截图、分享封面或打包媒体前，请另行确认相应的传播许可和署名要求。不要把个人曲库、缓存、账号信息或未获授权的素材提交到仓库。项目的 MIT 许可不涵盖第三方媒体。

本程序使用 **TagLibSharp 2.3.0** 读取音乐文件信息。该库及其使用受 **GNU LGPL 2.1** 约束。© 2006–2007 Brian Nickel，© 2009–2020 其他贡献者。请参阅[许可原文](licenses/TagLibSharp-LGPL-2.1.txt)、[对应源码](licenses/TagLibSharp-2.3.0-source.zip)和[组件说明](licenses/THIRD-PARTY-NOTICES.md)。安装后可在「播放设置 → 关于 Sona Music」里查阅。

## 从 Sona Open 升级

完全退出原公开版，运行新版安装器，选择原安装目录。程序会更新为 Sona Music，并沿用已有公开版偏好、歌单和曲库路径。无需导出歌曲或搬动音乐目录。

## 从源码构建

如需可选解码，请自行取得可信的 Windows x64 ffmpeg.exe，放到程序旁并在启动进程中设置 SONA_OPEN_FFMPEG=1。本机听写只使用 Windows 解码通路。

准备 Windows x64、PowerShell、.NET Framework 4.8 自带的 csc.exe 和 [Inno Setup 7.1.1 x64](https://jrsoftware.org/isdl.php)（含简体中文语言文件）。源包已含已校验的六个 DLL，构建播放器无需下载安装运行依赖。

~~~powershell
# 仅播放器，无大模型。Staging 路径下的 Player 目录可直接运行。
.\Build.ps1
# 完整版。从本版本已安装的完整目录读取 Voice、Translation 的规定文件，无需重新下载。
.\Build.ps1 -ISCC 'C:\Program Files\Inno Setup 7\ISCC.exe' -ModelRoot "$env:LOCALAPPDATA\Programs\Sona Music"
~~~

不传 -ModelRoot 时，安装器将只含基础播放器。传入完整模型路径时，构建脚本仅提取五个二进制文件，逐一核对摘要。文档与许可来自工程。第一个参数 -ISCC 可改为自己的编译器路径。发布文件在 dist 下。可用 -Output、-Scratch 指定独立的发布与构建目录。源码 ZIP 含两种离线组件封装的源码和重建脚本，不重复包含模型权重。

从上游重建组件时，需 CMake、Ninja、MinGW-w64 GCC x64、Python、PyTorch 和 NumPy。这些是开发工具，用户安装无需准备。参考 voice/NOTICE.md、translation/NOTICE.md。不同工具链与时间戳可能改变可执行文件哈希。用自己的工具链重新编译后，应审查生成文件，再用构建脚本的 -UpdateLocalHashes 更新本地锁定值并重编播放器。

~~~powershell
.\voice\Build-Voice.ps1 -OutputFolder .\models
.\translation\Build-Pack.ps1 -OutputFolder .\models
.\Build.ps1 -ISCC 'C:\Program Files\Inno Setup 7\ISCC.exe' -ModelRoot .\models
~~~

[主项目 MIT 许可](LICENSE) · [第三方声明与 TagLibSharp 对应源码](licenses/THIRD-PARTY-NOTICES.md) · [版本说明](CHANGELOG.md)。本软件使用 Inno Setup 编译安装包。发行时应一同提供源码包、安装器及 SHA256SUMS.txt。用户文件和媒体没有随项目授权。
