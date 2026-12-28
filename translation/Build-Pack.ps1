# Optional offline translation pack for Sona Music. Developer tools, not installer prerequisites:
# Python 3.11+, maintained PyTorch (>=2.6) + NumPy, GCC x86_64-w64-mingw32.
# Supply a local folder containing the model revision's pytorch_model.bin, source.spm
# and vocab.json using -InputFolder, or omit it to fetch the pinned upstream files.
param(
    [Parameter(Mandatory=$true)] [string]$OutputFolder,
    [string]$InputFolder,
    [string]$Python='python',
    [string]$Gcc='gcc',
    [switch]$UpdateLocalHashes
)
$ErrorActionPreference='Stop'
$revision='408d9bc410a388e1d9aef112a2daba955b945255'
$pack=Join-Path $OutputFolder 'Translation'
[void](New-Item -ItemType Directory -Path $pack -Force)
if(!$InputFolder){
    $InputFolder=Join-Path $OutputFolder 'Upstream'
    [void](New-Item -ItemType Directory -Path $InputFolder -Force)
    foreach($f in 'vocab.json','source.spm','pytorch_model.bin'){
        $target=Join-Path $InputFolder $f
        if(!(Test-Path -LiteralPath $target)){
            Invoke-WebRequest -UseBasicParsing "https://huggingface.co/Helsinki-NLP/opus-mt-en-zh/resolve/$revision/$f" -OutFile $target
        }
    }
}
& $Python (Join-Path $PSScriptRoot 'convert.py') $InputFolder $pack
if($LASTEXITCODE){throw 'Weight conversion failed'}
$exe=Join-Path $pack 'SonaTranslate.exe'
& $Gcc -Wall -Wextra -O3 -ffast-math -ffreestanding -fno-builtin -nostdlib '-Wl,--entry,EntryPoint,--no-insert-timestamp' -s -o $exe (Join-Path $PSScriptRoot 'translate.c') -lkernel32
if($LASTEXITCODE){throw 'Worker compilation failed'}
foreach($name in 'NOTICE.md','Apache-2.0.txt','MODEL.md'){
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $pack
}
$source=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\src\Translation.cs')).ProviderPath
$s=[IO.File]::ReadAllText($source)
$locked=@{WorkerHash='SonaTranslate.exe';WeightHash='opus-en-zh.int8';PiecesHash='pieces.bin'}
foreach($key in $locked.Keys){
    $digest=(Get-FileHash -LiteralPath (Join-Path $pack $locked[$key]) -Algorithm SHA256).Hash
    if(!$s.Contains($digest)){
        if(!$UpdateLocalHashes){throw "Your local $key differs. Review tools, inputs and binary. Only for an audited local rebuild, use -UpdateLocalHashes then rebuild Sona."}
        $s=$s -replace ('const string '+$key+'="[A-Fa-f0-9]{64}"'), ('const string '+$key+'="'+$digest+'"')
    }
}
if($UpdateLocalHashes){[IO.File]::WriteAllText($source,$s,[Text.Encoding]::UTF8)}
Get-ChildItem -LiteralPath $pack -File |Get-FileHash -Algorithm SHA256

