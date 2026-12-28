# Sona Music Beta 2.2 隐私说明

从旧版升级时，如果已经存在 %LOCALAPPDATA%\SonaOpen\Data 且尚未创建新数据目录，程序会沿用旧目录。下文中的 SonaMusic 数据路径也相应使用 SonaOpen。

初次运行不需要账号。应用没有广告和使用统计，也不会向项目维护者上传音乐、播放记录或歌词。已选文件夹会递归扫描，另选歌词或图片目录后会递归检索其中的资料。网络共享与云同步目录可能由系统访问网络。

联网检索默认关闭。手动查找开放封面或同意「播放时查找封面」后，按当前歌曲将歌手、专辑（或歌名）发给 Openverse 或 Wikimedia Commons。已核实的部分专辑可直接读取 Wikimedia 静态图片。网络服务会看到 IP 地址、客户端标识和请求时间。仅保留会话内图片，不主动永久写入封面缓存。详见 [封面来源说明](COVER-SOURCES.md)。

在线歌词只在发行者完成配置、用户按单曲确认使用权后才可查询。LrcShare 接收歌曲标题和艺人，LRCLIB 接收歌名和艺人，另用专辑和时长在本机校验。联网匹配可能使用从文件名推导的歌名与歌手，若文件名带个人信息请保持关闭。相关第三方会自行处理请求数据。详见 [LRCLIB 隐私说明](https://lrclib.net/privacy)、[Wikimedia 隐私政策](https://foundation.wikimedia.org/wiki/Policy:Privacy_policy)、[Openverse 条款](https://docs.openverse.org/terms_of_service.html) 及 [资料来源](SOURCES.md)。本次测试构建没有配置在线歌词凭证和项目地址。

本机听写和翻译在本地进程运行。音频和待翻译文字不发送到云端。导入资料和机器结果可能包含作品文本，请妥善保存。机器结果位于 %LOCALAPPDATA%\SonaMusic\Data\Generated，可从当前歌曲的音乐资料页清除，或退出后移除整个 Generated 目录。关闭自动功能会取消对应任务，不会删除已经保存的资料。

%LOCALAPPDATA%\SonaMusic\Data 还保存音乐和资料目录路径、收藏、歌单、历史、搜索、播放位置、导入的歌词与封面副本、界面偏好和 WebView2 缓存，按当前系统用户保存，未额外加密。请勿公开分享该目录。卸载后会保留数据。如需全部清除，请先退出程序、备份想保留的内容，再移除该数据目录。原音频和外部文件不受影响。

Windows 和 WebView2 可能独立更新或诊断，适用 [Microsoft 隐私声明](https://privacy.microsoft.com/privacystatement)。若安装程序发现缺少 WebView2，会询问是否打开微软官网。可选的用户外部解码器自行管理。

