# Run from a working checkout. Hide machine tools only in a child process.
$ErrorActionPreference = 'Stop'
$setup = Join-Path $PSScriptRoot '..\scripts\setup.ps1'
$exe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('skillcheck-' + [guid]::NewGuid())
$folder = New-Item -ItemType Directory -Path (Join-Path $testRoot 'scripts') -Force
Copy-Item -LiteralPath $setup -Destination $folder.FullName
$previousPath = $env:Path
try {
    $env:Path = "$env:SystemRoot\System32"
    $output = & $exe -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $folder.FullName 'setup.ps1') -Client Generic
    if ($LASTEXITCODE -ne 2 -or "$output" -notmatch 'Git.Git OpenJS.NodeJS.LTS Python.Python.3.12') {
        throw "Unexpected missing-tools check: $output"
    }
    if ((Get-ChildItem -LiteralPath $testRoot -Force).Count -ne 1) { throw 'Preflight changed the checkout' }
    Write-Output 'PASS: missing tools detected without installation'
} finally {
    $env:Path = $previousPath
    Remove-Item -LiteralPath (Join-Path $folder.FullName 'setup.ps1')
    Remove-Item -LiteralPath $folder.FullName
    Remove-Item -LiteralPath $testRoot
}
$before = if (Test-Path .codex\config.toml) { (Get-FileHash .codex\config.toml).Hash }
foreach ($client in @('Generic','Claude','Gemini','Cursor','Copilot')) {
    $result = & $exe -NoProfile -ExecutionPolicy RemoteSigned -File $setup -Client $client
    if ($LASTEXITCODE -ne 0 -or $result[-1] -ne "READY: $client") { throw "Preflight failed for $client $result" }
    Write-Output "PASS: $client"
}
$after = if (Test-Path .codex\config.toml) { (Get-FileHash .codex\config.toml).Hash }
if ($before -ne $after) { throw 'Unexpected change to Codex settings' }
