# Requires CMake, Ninja and the MinGW-w64 GCC x64 toolchain. Build in an empty working directory.
param([Parameter(Mandatory=$true)][string]$OutputFolder,[switch]$UpdateLocalHashes)
$ErrorActionPreference='Stop'
$work=Join-Path ([IO.Path]::GetFullPath($OutputFolder)) ('build-voice-'+[Guid]::NewGuid().ToString('N'))
$dest=Join-Path ([IO.Path]::GetFullPath($OutputFolder)) 'Voice'
[void][IO.Directory]::CreateDirectory($work)
[void][IO.Directory]::CreateDirectory($dest)
$source=Join-Path $work 'whisper.zip'
$model=Join-Path $dest 'small.bin'
Invoke-WebRequest -UseBasicParsing 'https://codeload.github.com/ggml-org/whisper.cpp/zip/refs/tags/v1.9.6' -OutFile $source
if((Get-FileHash -LiteralPath $source).Hash -ne 'B30A7EB598A85356D85EF31E1116B2DD22EDEEB45393262CC2EE40BA64745011'){throw 'Unexpected source digest. Verify release before proceeding.'}
if(!(Test-Path -LiteralPath $model)){
    Invoke-WebRequest -UseBasicParsing 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q5_1.bin?download=true' -OutFile $model
}
if((Get-FileHash -LiteralPath $model).Hash -ne 'AE85E4A935D7A567BD102FE55AFC16BB595BDB618E11B2FC7591BC08120411BB'){throw 'Unexpected model digest'}
Expand-Archive -LiteralPath $source -DestinationPath $work
$tree=(Join-Path $work 'whisper.cpp-1.9.6').Replace('\','/')
& cmake -S $PSScriptRoot -B "$work\build" -G Ninja "-DWHISPER_ROOT=$tree" -DCMAKE_BUILD_TYPE=Release
if($LASTEXITCODE){throw 'CMake configure failed'}
& cmake --build "$work\build" -j 4 --target SonaVoice
if($LASTEXITCODE){throw 'CMake build failed'}
Copy-Item -LiteralPath "$work\build\SonaVoice.exe" -Destination $dest
foreach($name in 'Whisper-MIT.txt','WhisperCpp-MIT.txt','Threads.txt','NOTICE.md','GCC-Runtime-Exception.txt','GCC-COPYING3.txt','MinGW.txt'){
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $dest
}
$file=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\src\Voice.cs')).ProviderPath
$text=[IO.File]::ReadAllText($file)
$hash=(Get-FileHash -LiteralPath "$dest\SonaVoice.exe").Hash
if(!$text.Contains($hash)){
    if(!$UpdateLocalHashes){throw 'Review your compiler output and rerun with -UpdateLocalHashes to trust your local build.'}
    $text=$text -replace 'Check\(Worker,"[A-Fa-f0-9]{64}"\)',('Check(Worker,"'+$hash+'")')
    [IO.File]::WriteAllText($file,$text,[Text.Encoding]::UTF8)
}
Get-ChildItem $dest -File|Get-FileHash
