# Sona Music 第三方组件与源码

本版使用下列未修改的动态链接库。各组件保留原作者的许可和版权声明。随附的许可原文及对应源代码应与应用一起保留。应用主项目的许可仅适用于主项目有权授权的部分。

## TagLibSharp 2.3.0

Sona Music 使用 TagLibSharp 读取本地音乐文件的信息。此库及其使用受 GNU LGPL 2.1 约束（LGPL-2.1-only）。Copyright (c) 2006-2007 Brian Nickel. Copyright (c) 2009-2020 Other contributors.

- [原始包](https://www.nuget.org/packages/TagLibSharp/2.3.0) · [上游版本](https://github.com/mono/taglib-sharp/tree/TaglibSharp-2.3.0.0) · [完整许可](TagLibSharp-LGPL-2.1.txt)
- [对应库源码与构建文件](TagLibSharp-2.3.0-source.zip) 包括上游库项目的全部源文件、项目文件、构建配置、作者名单、许可证和上游已公开的强名称签名材料。测试、演示项目及其媒体样本不参与本库编译，未附带。
- 允许为自己的使用修改此应用及其使用的库，并为调试这些改动进行必要的逆向工程。TagLibSharp.dll 独立加载，允许使用你自己构建的兼容版本进行替换或重新链接。

### 在 Windows 上构建与替换

1. 解压源码包，进入其中的 `TagLibSharp-2.3.0` 目录。准备支持 SDK 风格项目的 .NET SDK 和 .NET Framework 4.6.2 Targeting Pack。首次还原时可能需要联网。
2. 在该目录执行以下命令，单独生成 net462 版本。

```powershell
dotnet build .\src\TaglibSharp\TaglibSharp.csproj -c Release -f net462 -p:LibTargetFrameworks=net462 -p:GeneratePackageOnBuild=false
```

3. 完全退出 Sona Music 并备份原库，将 `src\TaglibSharp\bin\Release\net462\TagLibSharp.dll` 复制到播放器程序旁替换同名文件。保持公开接口、程序集名、版本与强名称兼容。若要改变程序集标识，可从应用源码重新编译并引用你的库。

## NAudio.Core 和 NAudio.Wasapi 2.2.1

用于音频读取和播放。MIT 许可。Copyright 2020 Mark Heath，NuGet 包标注 © Mark Heath 2023。

[NAudio.Core](https://www.nuget.org/packages/NAudio.Core/2.2.1) · [NAudio.Wasapi](https://www.nuget.org/packages/NAudio.Wasapi/2.2.1) · [上游许可](https://github.com/naudio/NAudio/blob/v2.2.1/license.txt) · [随附许可](NAudio-LICENSE.txt)

## Microsoft.Web.WebView2 SDK 1.0.3537.50

用于显示播放器界面。Copyright (C) Microsoft Corporation. All rights reserved.

使用 SDK 中的 Microsoft.Web.WebView2.Core.dll、Microsoft.Web.WebView2.Wpf.dll 和 x64 WebView2Loader.dll。WebView2 Runtime 为独立的微软运行环境，适用其自身条款。微软及其他组件的作者均未因此对本应用提供背书。

[原始包](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50) · [随附许可](WebView2-LICENSE.txt) · [原始声明](WebView2-NOTICE.txt) · [微软运行环境](https://developer.microsoft.com/microsoft-edge/webview2/)

## 依赖核验

[DEPENDENCIES.json](DEPENDENCIES.json) 记录原始下载地址、NuGet 目录中的包 SHA-512（Base64）、包内相对路径、六个 DLL 的 SHA-256、库源码提交及压缩包摘要。开发者可以从所列地址下载同版包，按记录核对后取出相应文件。自行替换组件后校验值会变化，请保留修改记录及相关许可证。

## 1.0 Beta 2.2 的可选离线组件

- Voice 组件含 [Whisper 模型](https://github.com/openai/whisper#license)、[whisper.cpp](https://github.com/ggml-org/whisper.cpp)、MinGW 的线程与运行时支持。详见 Voice/NOTICE.md 和同目录许可原文。MIT 许可仅涵盖相应代码及权重。GCC 运行库使用适用的运行库例外。
- Translation 组件含 [OPUS-MT 英中模型](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh) 的本地量化转换，详见 Translation/NOTICE.md、MODEL.md 和 Apache-2.0.txt。
- 两种组件的封装、许可、重建脚本在配套源码压缩包 voice 与 translation 内。封面、歌词与第三方服务条件见安装根目录 SOURCES.md、COVER-SOURCES.md。Openverse 没有背书或认证本软件。
