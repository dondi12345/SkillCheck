[CmdletBinding()]
param(
    [switch]$Install,
    [switch]$InstallTools,
    [ValidateSet('Generic','Codex','Claude','Gemini','Copilot','Cursor')]
    [string]$Client = 'Generic'
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

function Test-Program($Name, $Arguments, $Pattern) {
    if (!(Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue)) { return $false }
    try {
        $line = & $Name @Arguments 2>$null
        return ($LASTEXITCODE -eq 0 -and "$line" -match $Pattern)
    } catch { return $false }
}
function Find-Prerequisites {
    $script:pythonCommand = $null
    $script:pythonArgs = @()
    if (!(Test-Program git.exe @('--version') 'git version')) { 'Git.Git' }
    if (!(Test-Program node.exe @('--version') '^v(20\.(1[7-9]|[2-9]\d|\d{3,})\.|(2[1-9]|[3-9]\d|\d{3,})\.)') -or
        !(Test-Program npm.cmd @('--version') '^\d+\.')) { 'OpenJS.NodeJS.LTS' }
    if (Test-Program '.\.venv\Scripts\python.exe' @('--version') '^Python 3\.12\.') {
        $script:pythonCommand = '.\.venv\Scripts\python.exe'
    } elseif (Test-Program py.exe @('-3.12','--version') '^Python 3\.12\.') {
        $script:pythonCommand = 'py.exe'
        $script:pythonArgs = @('-3.12')
    } elseif (Test-Program python.exe @('--version') '^Python 3\.12\.') {
        $script:pythonCommand = 'python.exe'
    } else { 'Python.Python.3.12' }
}
function Invoke-Checked($Program, $Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE). Setup stopped." }
}
$missing = @(Find-Prerequisites)
if ($missing.Count -and $InstallTools) {
    if (!(Get-Command winget.exe -ErrorAction SilentlyContinue)) { throw "WinGet unavailable. Install via official installers: $missing" }
    foreach ($id in $missing) {
        Invoke-Checked winget.exe @('install','--exact','--id',$id,'--source','winget','--disable-interactivity')
    }
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path
    $missing = @(Find-Prerequisites)
}
if ($missing.Count) { Write-Output "MISSING_TOOLS: $missing"; exit 2 }
$tasks = @()
if (!(Test-Path node_modules\.bin\tsc.cmd) -or !(Test-Path node_modules\@modelcontextprotocol\sdk) -or !(Test-Path node_modules\zod) -or
    !(Test-Program npm.cmd @('ls','--depth=0','--json') 'dependencies')) { $tasks += 'npm' }
if ($tasks -contains 'npm' -or !(Test-Path dist\mcp.js) -or
    (Get-ChildItem src -Recurse -Filter *.ts | Where-Object LastWriteTimeUtc -gt (Get-Item dist\mcp.js).LastWriteTimeUtc)) { $tasks += 'build' }
$venv = '.\.venv\Scripts\python.exe'
if ($pythonCommand -ne $venv -or !(Test-Path .venv\Scripts\skillspector.exe) -or !(Test-Program $venv @('-c',"from importlib.metadata import version; print(version('skillspector'))") '^2\.14\.0$') -or
    !(Test-Program $venv @('-m','pip','check') 'No broken requirements')) { $tasks += 'scanner' }
if (!(Test-Path .local\cloudflare.md) -or (Get-FileHash .local\cloudflare.md -Algorithm SHA256).Hash -ne 'aaa50f472a339eb6ee810d9f7e6fb695f93c0c33bb426b816e2de62dc1445165') { $tasks += 'guidance' }
if (!(Test-Path .local\imports -PathType Container)) { $tasks += 'inbox' }
if ($Client -eq 'Codex' -and (!(Test-Path .codex\config.toml) -or !(Select-String -LiteralPath .codex\config.toml -Pattern '^\[mcp_servers\.skillcheck\]' -Quiet))) { $tasks += 'codex-mcp' }
if ($tasks.Count) {
    Write-Output "SETUP_REQUIRED: $tasks"
    if (!$Install) { exit 3 }
    if ($tasks -contains 'npm') { Invoke-Checked npm.cmd @('ci','--ignore-scripts','--no-audit','--no-fund') }
    if ($tasks -contains 'build') { Invoke-Checked npm.cmd @('run','build') }
    if ($tasks -contains 'scanner') {
        if (!(Test-Path $venv)) { Invoke-Checked $pythonCommand ($pythonArgs + @('-m','venv','.venv')) }
        if (!(Test-Program $venv @('--version') '^Python 3\.12\.')) { throw 'Existing .venv needs Python 3.12. Preserve it and use a clean checkout.' }
        Invoke-Checked $venv @('-m','pip','install','--disable-pip-version-check','-r','requirements-windows.lock')
        Invoke-Checked $venv @('-m','pip','check')
    }
    if ($tasks -contains 'guidance') { Invoke-Checked node.exe @('scripts/setup-cloudflare.mjs') }
    if ($tasks -contains 'inbox') { New-Item -ItemType Directory -Force .local\imports | Out-Null }
    if ($tasks -contains 'codex-mcp') { Invoke-Checked node.exe @('scripts/setup-mcp.mjs') }
}
Invoke-Checked node.exe @('dist/cli.js','scan','tests/fixtures/basic')
Write-Output "READY: $Client"
