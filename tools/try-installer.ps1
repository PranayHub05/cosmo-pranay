# Installs Cosmo, uses it, updates it and removes it, as people do. It works on the real places, so it would take somebody's own Cosmo
# with it: therefore only on GitHub's computers, where release.yml runs it before anything is put up for download.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Not on a computer that somebody uses: this installs and removes the real Cosmo.' }

$setup = Join-Path $PSScriptRoot '..\dist\Cosmo-Setup.exe'
$app = "$env:LOCALAPPDATA\Programs\cosmo"
$data = "$env:APPDATA\Cosmo"
$copies = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Cosmo backups'
$menu = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Cosmo.lnk"
$api = 'http://localhost:4747/api'

function Check($what, $ok) { if (-not $ok) { throw "NOT SO: $what" }; Write-Host "ok: $what" }
function Install { $p = Start-Process $setup '/S' -PassThru -Wait; Check 'the installer is done' ($p.ExitCode -eq 0 -and (Test-Path "$app\Cosmo.exe") -and (Test-Path $menu)) }
function Open-Cosmo { Start-Process "$app\Cosmo.exe"; foreach ($i in 1..60) { try { return Invoke-RestMethod "$api/data" } catch { Start-Sleep 1 } }; throw 'Cosmo did not open.' }
function Close-Cosmo { taskkill /IM Cosmo.exe | Out-Null; foreach ($i in 1..20) { if (-not (Get-Process Cosmo -ErrorAction SilentlyContinue)) { return }; Start-Sleep 1 }; throw 'Cosmo did not close.' }
function Sessions { @((Invoke-RestMethod "$api/export").sessions).Count }

Install
$at = Open-Cosmo
Check "it is the installed app, and its data is in $data" ($at.app -and $at.file -eq "$data\cosmo.db")
Check "the first copy is in $copies" (@(Get-ChildItem $copies).Count -eq 1)
$hour = @{ started_at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - 7200000; focus_s = 3600 } | ConvertTo-Json
Invoke-RestMethod "$api/sessions" -Method Post -ContentType 'application/json' -Body $hour | Out-Null
Check 'an hour of study is written down' ((Sessions) -eq 1)

Install # over the one that is running
Open-Cosmo | Out-Null
Check 'after an update it is still there' ((Sessions) -eq 1)
Close-Cosmo

Start-Process "$app\Uninstall Cosmo.exe" '/S', '/currentuser' -Wait
foreach ($i in 1..30) { if (-not (Test-Path "$app\Cosmo.exe")) { break }; Start-Sleep 1 }
Check 'uninstalled, the app and its entry in the start menu are gone' (-not (Test-Path "$app\Cosmo.exe") -and -not (Test-Path $menu))
Check 'the data and its copy are not' ((Test-Path "$data\cosmo.db") -and (Test-Path $copies))
