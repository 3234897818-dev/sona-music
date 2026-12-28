# Build only from the enumerated inputs. No user profile, music folder or existing installation is read.
[CmdletBinding()]
param(
    [string]$ISCC,
    [string]$ModelRoot,
    [string]$Output = (Join-Path $PSScriptRoot 'dist'),
    [string]$Scratch = [IO.Path]::GetTempPath()
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$base='Sona-Music-1.0.0-beta.2.2'
$root=$PSScriptRoot
$Output=[IO.Path]::GetFullPath($Output)
$work=Join-Path ([IO.Path]::GetFullPath($Scratch)) ('SonaBuild-'+[guid]::NewGuid().ToString('N'))
$tree=Join-Path $work 'Source'
$stage=Join-Path $work 'Player'
$art=Join-Path $work 'Artwork'
foreach($dir in @($Output,$work,$tree,$stage,$art)){[void][IO.Directory]::CreateDirectory($dir)}
$fx=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc=Join-Path $fx 'csc.exe'
if(!(Test-Path -LiteralPath $csc)){throw '.NET Framework 4.8 (x64) is required.'}
function Copy-Selected([string]$from,[string]$to,[string[]]$names) {
    foreach($n in $names){
        $source=Join-Path $from $n
        $target=Join-Path $to $n
        if(!(Test-Path -LiteralPath $source -PathType Leaf)){throw "Missing file: $n"}
        if((Get-Item -LiteralPath $source -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Unexpected link: $n"}
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
        [IO.File]::Copy($source,$target,$false)
    }
}
function Confirm-SonaHash([string]$relative,[string]$expected) {
    if((Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $tree $relative)).Hash -ne $expected){
        throw "Dependency mismatch: $relative"
    }
}
$code=@('Sona.cs','Portable.cs','AudioEngine.cs','Calendar.cs','Desktop.cs','Metadata.cs','Lyrics.cs','CoverSources.cs','Sidecars.cs','Voice.cs','Translation.cs','Discovery.cs','LrcShare.cs','OnlineLyrics.cs') | ForEach-Object { "src\$_" }
$web=@('index.html','app.js','studio.js','layout.js','lyrics.js','collection.js','meter.js','playlists.js','transport.js',
       'discover.js','discover.css','style.css','studio.css','layout.css','lyrics.css','collection.css','playlists.css') | ForEach-Object { "web\$_" }
$docs=@('README.md','LICENSE','PRIVACY.md','CHANGELOG.md','COVER-SOURCES.md','SOURCES.md','sources.json')
$notices=@('DEPENDENCIES.json','Inno-Setup-LICENSE.txt','NAudio-LICENSE.txt','TagLibSharp-2.3.0-source.zip',
           'TagLibSharp-LGPL-2.1.txt','WebView2-LICENSE.txt','WebView2-NOTICE.txt','THIRD-PARTY-NOTICES.md') | ForEach-Object { "licenses\$_" }
$dlls=@('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll','NAudio.Core.dll','NAudio.Wasapi.dll','TagLibSharp.dll')
$vendor=@($dlls|ForEach-Object { "vendor\$_" })
$tools=@('src\Icon.cs','src\Sona.manifest','installer\Artwork.cs','installer\SonaMusic.iss','Build.ps1','.gitignore','.gitattributes')
$voiceNotices=@('Whisper-MIT.txt','WhisperCpp-MIT.txt','Threads.txt','NOTICE.md','GCC-Runtime-Exception.txt','GCC-COPYING3.txt','MinGW.txt')
$zhNotices=@('NOTICE.md','Apache-2.0.txt','MODEL.md')
$tools+=@(($voiceNotices+@('Build-Voice.ps1','CMakeLists.txt','Voice.cpp'))|ForEach-Object {"voice\$_"})
$tools+=@(($zhNotices+@('Build-Pack.ps1','convert.py','translate.c'))|ForEach-Object {"translation\$_"})
$inputs=$code+$tools+$docs+$notices+$web+$vendor
Copy-Selected $root $tree $inputs
$lock=Get-Content -LiteralPath (Join-Path $tree 'licenses\DEPENDENCIES.json') -Encoding UTF8 -Raw | ConvertFrom-Json
$entries=@($lock.packages | ForEach-Object { $_.files })
if($entries.Count -ne $dlls.Count -or (Compare-Object $dlls $entries.name)){throw 'Unexpected DLL list.'}
foreach($d in $entries){Confirm-SonaHash ('vendor\'+$d.name) $d.sha256}
foreach($d in (@($lock.notices)+@($lock.tagLibSharpSource))){Confirm-SonaHash ('licenses\'+$d.file) $d.sha256}
foreach($n in ($web+$code)){
    $raw=[IO.File]::ReadAllText((Join-Path $tree $n))
    if($raw -match '(?i)[a-z]:[\\/]+Users[\\/]|[a-z]:[\\/]+sona[\\/]|(?:api\.deezer|lyrics\.ovh|music\.163\.com|api\.kugou)|(?:BEGIN [A-Z ]*PRIVATE KEY)'){throw "Private or network reference in $n"}
}
$common=$web+$docs+$notices
Copy-Selected $tree $stage $common
Copy-Selected (Join-Path $tree 'vendor') $stage $dlls
[IO.File]::WriteAllText((Join-Path $stage 'SonaMusic.id'),'7617DBFC-EAE4-49CE-AE21-0041139D872F',[Text.Encoding]::ASCII)
Push-Location -LiteralPath $stage
try {
    & $csc /nologo /codepage:65001 /r:System.Drawing.dll "/out:$work\Icon.exe" "$tree\src\Icon.cs"
    if($LASTEXITCODE){throw 'Icon compiler failed'}
    & "$work\Icon.exe"
    if($LASTEXITCODE){throw 'Icon generation failed'}
    & $csc /nologo /codepage:65001 /r:System.Drawing.dll "/out:$work\Artwork.exe" "$tree\installer\Artwork.cs"
    if($LASTEXITCODE){throw 'Artwork compiler failed'}
    & "$work\Artwork.exe" $art
    if($LASTEXITCODE){throw 'Artwork generation failed'}
    $refs=@('System.Net.Http.dll','System.Xaml.dll','System.Web.Extensions.dll','System.Windows.Forms.dll','System.Drawing.dll',
        "$fx\WPF\PresentationFramework.dll","$fx\WPF\PresentationCore.dll","$fx\WPF\WindowsBase.dll","$fx\netstandard.dll",
        'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','NAudio.Core.dll','NAudio.Wasapi.dll','TagLibSharp.dll')
    $flags=@($refs | ForEach-Object { "/reference:$_" })
    $files=@($code | ForEach-Object { Join-Path $tree $_ })
    & $csc /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /win32icon:Sona.ico "/win32manifest:$tree\src\Sona.manifest" /out:SonaMusic.exe @flags @files
    if($LASTEXITCODE){throw 'Player build failed'}
} finally {Pop-Location}
$archive="$base-Source.zip"
$release=@($archive)
[IO.Compression.ZipFile]::CreateFromDirectory($tree,(Join-Path $work $archive),[IO.Compression.CompressionLevel]::Optimal,$false)
[IO.File]::Copy((Join-Path $work $archive),(Join-Path $stage $archive))
$manifest=$common+$dlls+@('SonaMusic.id','SonaMusic.exe','Sona.ico',$archive)
$records=foreach($rel in $manifest){
    $folder=[IO.Path]::GetDirectoryName($rel)
    $dest=if($folder){'{app}\'+$folder}else{'{app}'}
    'Source: "{#Stage}\'+$rel+'"; DestDir: "'+$dest+'"; Flags: ignoreversion'
}
$isccFlags=@()
if($ModelRoot){
    $packs=(Resolve-Path -LiteralPath $ModelRoot).ProviderPath
    $isccFlags+=@('/DWithModels=1')
    foreach($part in 'Voice','Translation'){
        if($part -eq 'Voice'){
            $component='voice';$binaries=@('SonaVoice.exe','small.bin');$terms=$voiceNotices
        }else{
            $component='chinese';$binaries=@('SonaTranslate.exe','opus-en-zh.int8','pieces.bin');$terms=$zhNotices
        }
        $target=Join-Path $stage $part
        Copy-Selected (Join-Path $packs $part) $target $binaries
        Copy-Selected (Join-Path $tree ($part.ToLowerInvariant())) $target $terms
        $locks=[IO.File]::ReadAllText((Join-Path $tree "src\$part.cs"))
        foreach($bin in $binaries){
            $digest=(Get-FileHash -LiteralPath (Join-Path $target $bin)).Hash
            if(!$locks.ToUpperInvariant().Contains($digest)){throw "Mismatched offline component: $bin"}
        }
        foreach($n in ($binaries+$terms)){
            $records+='Source: "{#Stage}\'+$part+'\'+$n+'"; DestDir: "{app}\'+$part+'"; Flags: ignoreversion; Components: '+$component
        }
    }
}
[IO.File]::WriteAllLines((Join-Path $art 'Files.iss'),[string[]]$records,[Text.Encoding]::UTF8)
if($ISCC) {
    $ISCC=(Resolve-Path -LiteralPath $ISCC).ProviderPath
    & $ISCC /Qp @isccFlags "/DStage=$stage" "/DArtDir=$art" "/DOutDir=$work" "$tree\installer\SonaMusic.iss"
    if($LASTEXITCODE){throw 'Installer build failed'}
    $release+="$base-Windows-x64-Setup.exe"
}
$hashes=foreach($name in $release){
    $file=Join-Path $work $name
    [IO.File]::Copy($file,(Join-Path $Output $name),$true)
    (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+$name
}
[IO.File]::WriteAllLines((Join-Path $Output 'SHA256SUMS.txt'),[string[]]@($hashes),[Text.Encoding]::ASCII)
Write-Host "Staging: $work"
Write-Host "Release: $Output"

