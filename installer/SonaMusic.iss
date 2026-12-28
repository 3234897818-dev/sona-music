#ifndef Stage
  #error Run Build.ps1 from the project directory
#endif
[Setup]
AppId={{7617DBFC-EAE4-49CE-AE21-0041139D872F}
AppName=Sona Music
AppVersion=1.0.0-beta.2.2
AppVerName=Sona Music 1.0 Beta 2.2
VersionInfoVersion=1.0.0.4
VersionInfoDescription=Sona Music · 本地音乐播放器
AppPublisher=Sona Music contributors
DefaultDirName={localappdata}\Programs\Sona Music
DefaultGroupName=Sona Music
PrivilegesRequired=lowest
SetupArchitecture=x64
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19041
OutputDir={#OutDir}
OutputBaseFilename=Sona-Music-1.0.0-beta.2.2-Windows-x64-Setup
Compression=lzma2/fast
SolidCompression=no
TimeStampsInUTC=yes
TimeStampRounding=0
DiskSpanning=no
WizardStyle=modern dark
SetupIconFile={#Stage}\Sona.ico
UninstallDisplayIcon={app}\SonaMusic.exe
UninstallDisplayName=Sona Music 1.0 Beta 2.2
WizardImageFile={#ArtDir}\SonaWelcome.png
WizardSmallImageFile={#ArtDir}\SonaMark.png
DisableWelcomePage=no
DisableDirPage=no
DisableProgramGroupPage=yes
DisableReadyPage=yes
ShowLanguageDialog=no
UsePreviousAppDir=yes
UsePreviousTasks=yes
UsePreviousLanguage=no
AllowNoIcons=yes
AllowUNCPath=no
CloseApplications=no
RestartApplications=no
AppMutex=Local\SonaOpen.Player.7617DBFC
SetupMutex=SonaOpenSetup-7617DBFC-EAE4-49CE-AE21-0041139D872F
ChangesAssociations=no

[Languages]
Name: "zhcn"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Messages]
SetupWindowTitle=Sona Music   ·   本地音乐播放器
WelcomeLabel1=欢迎使用 Sona Music
WelcomeLabel2=黑胶唱片、动态频谱和随季节变化的装饰，陪你听自己的音乐。%n%n请自备有权使用的音乐和封面。首次打开时选择本地音乐文件或文件夹，原文件留在原处。%n%n可选的离线听写与英译中组件随安装包提供。联网查找封面默认关闭。%n%n本程序使用 TagLibSharp 2.3.0 读取歌曲信息。该组件及其使用遵循 GNU LGPL 2.1。许可与源码随附，可在「关于 Sona Music」中查看。
SelectDirDesc=把 Sona Music 安装在哪里？
SelectDirLabel3=选择程序的存放位置。你的歌单与设置会单独保存在当前 Windows 用户目录中。
SelectDirBrowseLabel=首次安装请选择空文件夹，升级可选择原公开版的安装目录。
SelectTasksDesc=选择启动方式
SelectTasksLabel2=稍后也可以从开始菜单打开 Sona Music。
InstallingLabel=正在安装 Sona Music…
FinishedHeadingLabel=准备好听音乐了
FinishedLabel=打开 Sona Music，点击「选择文件夹」或「选择文件」。今后还可以通过音乐库右上角的加号继续添加。%n%n打开「设置 → 音乐资料与翻译」，可以选择资料文件夹，开启本机听写、英译中和封面检索。%n%n默认关闭窗口后收起到托盘。右击托盘图标可退出。
ConfirmUninstall=确定要卸载 %1 吗？%n%n原始音乐和当前用户的歌单、收藏及偏好将保留。
UninstalledAll=已卸载 %1。你的音乐和个人设置已保留。

[Types]
Name: "full"; Description: "完整安装"
Name: "compact"; Description: "轻量安装"
Name: "custom"; Description: "自定义"; Flags: iscustom

[Components]
Name: "core"; Description: "Sona Music 与本地资料匹配"; Types: full compact custom; Flags: fixed
#ifdef WithModels
Name: "chinese"; Description: "离线英译中"; Types: full
Name: "voice"; Description: "本机人声听写（需要 AVX2 处理器）"; Types: full
#endif

[Tasks]
Name: "desktopicon"; Description: "创建 Sona Music 桌面快捷方式"; GroupDescription: "快捷方式"

[Files]
; Only explicit file records from the release manifest are permitted.
#include ArtDir + "\Files.iss"

[Icons]
Name: "{userdesktop}\Sona Music"; Filename: "{app}\SonaMusic.exe"; IconFilename: "{app}\Sona.ico"; WorkingDir: "{app}"; Tasks: desktopicon
Name: "{userprograms}\Sona Music"; Filename: "{app}\SonaMusic.exe"; IconFilename: "{app}\Sona.ico"; WorkingDir: "{app}"

[Run]
Filename: "{app}\SonaMusic.exe"; WorkingDir: "{app}"; Description: "打开 Sona Music"; Flags: postinstall nowait skipifsilent

[Code]
const
  WebViewKey = 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

function HasWebView: Boolean;
var
  V: String;
begin
  Result := (RegQueryStringValue(HKLM32,WebViewKey,'pv',V) and (V<>'') and (V<>'0.0.0.0')) or
            (RegQueryStringValue(HKCU,WebViewKey,'pv',V) and (V<>'') and (V<>'0.0.0.0'));
end;

function DestinationProblem: String;
var
  Dest, Current, Parent: String;
  F: TFindRec;
  Marker: AnsiString;
begin
  Result := '';
  Dest := RemoveBackslashUnlessRoot(ExpandFileName(WizardDirValue));
  if (Length(Dest)>165) or (Length(Dest)<=3) or FileExists(Dest) then begin
    Result := '请选择一个路径较短的空文件夹。';
    exit;
  end;
  Current := Dest;
  while Length(Current)>3 do begin
    if FileExists(AddBackslash(Current)+'Sona.exe') or FileExists(AddBackslash(Current)+'Sona\Sona.exe') then begin
      Result := '这里属于另一份 Sona。请在它的目录之外选择一个新文件夹。';
      exit;
    end;
    Parent := ExtractFileDir(Current);
    if Parent=Current then break;
    Current := Parent;
  end;
  if not DirExists(Dest) then exit;
  if FileExists(AddBackslash(Dest)+'SonaMusic.exe') and
     LoadStringFromFile(AddBackslash(Dest)+'SonaMusic.id',Marker) and
     (Trim(String(Marker))='7617DBFC-EAE4-49CE-AE21-0041139D872F') then exit;
  if FileExists(AddBackslash(Dest)+'SonaOpen.exe') and
     LoadStringFromFile(AddBackslash(Dest)+'SonaOpen.id',Marker) and
     (Trim(String(Marker))='7617DBFC-EAE4-49CE-AE21-0041139D872F') then exit;
  if not FindFirst(AddBackslash(Dest)+'*',F) then begin
    Result := '无法读取这个目录，请选择其他文件夹。';
    exit;
  end;
  try
    repeat
      if (F.Name<>'.') and (F.Name<>'..') then begin
        Result := '此目录已包含其他文件。请选择空目录，或原有的 Sona Music 安装目录。';
        exit;
      end;
    until not FindNext(F);
  finally
    FindClose(F);
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Problem: String;
begin
  Result := True;
  if CurPageID=wpSelectDir then begin
    Problem := DestinationProblem;
    Result := Problem='';
    if not Result and not WizardSilent then MsgBox(Problem,mbInformation,MB_OK);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  Result := DestinationProblem;
  if Result<>'' then exit;
  if not IsDotNetInstalled(net48,0) then begin
    Result := '需要 .NET Framework 4.8。请通过 Windows 更新安装后再试。';
    exit;
  end;
  if not HasWebView then begin
    Result := '缺少 Microsoft Edge WebView2 运行时。安装微软官方 x64 Evergreen 运行时后请重试。';
    if not WizardSilent then
      if MsgBox(Result+#13#10+#13#10+'要打开微软官方下载页吗？',mbConfirmation,MB_YESNO)=IDYES then
        ShellExec('open','https://developer.microsoft.com/microsoft-edge/webview2/','','',SW_SHOWNORMAL,ewNoWait,Code);
    exit;
  end;
end;


// Preserve the old app identity and only retire verified files after a successful upgrade.
procedure RetireShortcut(const FileName, OldExe: String);
var
  Shell, Shortcut: Variant;
begin
  if not FileExists(FileName) then exit;
  try
    Shell := CreateOleObject('WScript.Shell');
    Shortcut := Shell.CreateShortcut(FileName);
    if CompareText(Shortcut.TargetPath, OldExe)=0 then
      if not DeleteFile(FileName) then Log('Could not remove previous shortcut: '+FileName);
  except
    Log('Could not inspect previous shortcut: '+FileName);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  OldExe, OldId, OldSource: String;
  Marker: AnsiString;
begin
  if CurStep<>ssPostInstall then exit;
  OldExe:=ExpandConstant('{app}\SonaOpen.exe');
  OldId:=ExpandConstant('{app}\SonaOpen.id');
  OldSource:=ExpandConstant('{app}\Sona-Open-1.0.0-beta.2.1-Source.zip');
  if not LoadStringFromFile(OldId,Marker) then exit;
  if Trim(String(Marker))<>'7617DBFC-EAE4-49CE-AE21-0041139D872F' then exit;
  if not FileExists(ExpandConstant('{app}\SonaMusic.exe')) then exit;
  RetireShortcut(ExpandConstant('{userdesktop}\Sona Open.lnk'),OldExe);
  RetireShortcut(ExpandConstant('{userprograms}\Sona Open.lnk'),OldExe);
  if FileExists(OldExe) then
    if CompareText(GetSHA256OfFile(OldExe),'dbfeee0950b6f3bf8e7155e8026cf0ee290de813c11f12ba461235e9d7985879')=0 then
      DeleteFile(OldExe);
  if not FileExists(OldExe) then DeleteFile(OldId);
  if FileExists(OldSource) then
    if CompareText(GetSHA256OfFile(OldSource),'3ca422f115d8a04098b3aa3079830f0d32a64bbd1d10d2c52137b9b470947af2')=0 then
      DeleteFile(OldSource);
end;
