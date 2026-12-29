# Installs Cosmo, uses it, updates it and removes it, as people do: over the versions that were released, and by itself. It works on the real places, so it would take somebody's own Cosmo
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
function Install($file = $setup, $how = @('/S')) { $p = Start-Process $file $how -PassThru -Wait; Check 'the installer is done' ($p.ExitCode -eq 0 -and (Test-Path "$app\Cosmo.exe") -and (Test-Path $menu)) }
function Open-Cosmo { Start-Process "$app\Cosmo.exe"; foreach ($i in 1..60) { try { return Invoke-RestMethod "$api/data" } catch { Start-Sleep 1 } }; throw 'Cosmo did not open.' }
function Close-Cosmo { taskkill /IM Cosmo.exe | Out-Null; foreach ($i in 1..20) { if (-not (Get-Process Cosmo -ErrorAction SilentlyContinue)) { return }; Start-Sleep 1 }; throw 'Cosmo did not close.' }
function Sessions { @((Invoke-RestMethod "$api/export").sessions).Count }
function Send($path, $body = @{}) { Invoke-RestMethod "$api$path" -Method Post -ContentType 'application/json' -Body ($body | ConvertTo-Json) }
function Study { $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); $topic = @((Invoke-RestMethod "$api/export").topics)[0].id
  Send '/sessions' @{ started_at = $t - 7200000; focus_s = 3600; topic_id = $topic } | Out-Null; Send '/sessions' @{ started_at = $t - 3000000; focus_s = 1200; topic_id = $topic; kind = 'review'; rating = 7 } | Out-Null }
function Remove-Cosmo { Start-Process "$app\Uninstall Cosmo.exe" '/S', '/currentuser' -Wait; foreach ($i in 1..30) { if (-not (Test-Path "$app\Cosmo.exe")) { break }; Start-Sleep 1 }; Start-Sleep 2 }
function Start-Over { Remove-Item $data, $copies, "$env:LOCALAPPDATA\cosmo-updater" -Recurse -Force -ErrorAction SilentlyContinue }

Install
$at = Open-Cosmo
Check "it is the installed app, and its data is in $data" ($at.app -and $at.file -eq "$data\cosmo.db")
Check "the first copy is in $copies" (@(Get-ChildItem $copies).Count -eq 1)
Study
Check 'what was studied is written down' ((Sessions) -eq 2)

Install # over the one that is running
Open-Cosmo | Out-Null
Check 'after an update it is still there' ((Sessions) -eq 2)
Close-Cosmo

Remove-Cosmo
Check 'uninstalled, the app and its entry in the start menu are gone' (-not (Test-Path "$app\Cosmo.exe") -and -not (Test-Path $menu))
Check 'the data and its copy are not' ((Test-Path "$data\cosmo.db") -and (Test-Path $copies))

# ---- somebody who comes from a version that was released, the first one and the latest: one step ahead or many
$now = (Get-Content (Join-Path $PSScriptRoot '..\package.json') | ConvertFrom-Json).version
$released = @((Invoke-RestMethod 'https://api.github.com/repos/dan-gsh/cosmo/releases?per_page=100' -Headers @{ Authorization = "Bearer $env:GH_TOKEN" }) | Where-Object { $_.tag_name -match '^v\d' } | ForEach-Object { $_.tag_name.TrimStart('v') } | Sort-Object { [version]$_ })
foreach ($old in @($released | Select-Object -First 1; $released | Select-Object -Last 1) | Select-Object -Unique) {
  Start-Over
  $file = Join-Path $env:RUNNER_TEMP "Cosmo-$old.exe"; Invoke-WebRequest "https://github.com/dan-gsh/cosmo/releases/download/v$old/Cosmo-Setup.exe" -OutFile $file
  Install $file; Check "$old is installed" ((Open-Cosmo).version -eq $old); Study; Close-Cosmo
  Install $setup $(if ($old -eq $released[-1]) { '--updated', '/S' } else { '/S' }) # the latest as Cosmo itself does it, the first by hand
  Check "$now goes over it" ((Open-Cosmo).version -eq $now)
  $export = Invoke-RestMethod "$api/export"
  Check "everything from $old is there" (@($export.sessions).Count -eq 2 -and @($export.session_topics | Where-Object rating -eq 7).Count -eq 1)
  if ($old -ne $now) { Check 'and Cosmo says that it is new' ((Invoke-RestMethod "$api/today").news.updated -eq $now) }
  Close-Cosmo; Remove-Cosmo
}

# ---- Cosmo updates itself: an older one to this very version, and this one to a version far ahead (release.yml builds both)
function Feed($folder) { # the versions to be found are in this folder, not on GitHub
  Set-Content "$app\resources\app-update.yml" "provider: generic`nurl: http://localhost:8123`nupdaterCacheDirName: cosmo-updater`n"
  Start-Process python '-m', 'http.server', '8123', '--bind', '127.0.0.1', '-d', "$(Resolve-Path $folder)" -PassThru -WindowStyle Hidden
}
function Wait-Ready($version) { foreach ($i in 1..120) { if ((Invoke-RestMethod "$api/today").news.ready -eq $version) { return $true }; Start-Sleep 1 }; $false }
$dist = Join-Path $PSScriptRoot '..\dist'

Start-Over; Install "$dist\older\Cosmo-Setup.exe"; $server = Feed $dist
Check 'an older Cosmo opens' ((Open-Cosmo).version -eq '0.9.0'); Study
Check "it has fetched $now by itself" (Wait-Ready $now)
Send '/update' | Out-Null; Start-Sleep 5
$is = $null; foreach ($i in 1..90) { try { $is = (Invoke-RestMethod "$api/data").version; if ($is -eq $now) { break } } catch { }; Start-Sleep 1 }
Check "after Restart now it is $now, and open again" ($is -eq $now)
Check 'with everything in it' ((Sessions) -eq 2)
Stop-Process $server; Close-Cosmo

$server = Feed "$dist\far"; Open-Cosmo | Out-Null
Check 'it has fetched 99.0.0 by itself' (Wait-Ready '99.0.0')
Close-Cosmo; foreach ($i in 1..90) { if ((Test-Path "$app\Cosmo.exe") -and (Get-Item "$app\Cosmo.exe").VersionInfo.ProductVersion -like '99.0.0*' -and -not (Get-Process Cosmo-Setup* -ErrorAction SilentlyContinue)) { break }; Start-Sleep 1 }; Start-Sleep 3
Check 'closing it was enough: now it is 99.0.0' ((Open-Cosmo).version -eq '99.0.0')
Check 'with everything in it' ((Sessions) -eq 2)
Stop-Process $server; Close-Cosmo; Remove-Cosmo

# ---- a Cosmo that can't open its data any more finds the version that repairs it, asks, and installs it
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Message {
  delegate bool F(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, F f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  /// The buttons of the message boxes of these programs. The one called `press` is pressed, or clicked as the mouse does it: the installer's pages want that.
  public static List<string> Buttons(int[] ids, string press, bool mouse) {
    var o = new List<string>();
    EnumWindows((w, a) => { uint p; GetWindowThreadProcessId(w, out p); var c = new StringBuilder(100); GetClassName(w, c, 100); if (c.ToString() != "#32770" || Array.IndexOf(ids, (int)p) < 0) return true;
      EnumChildWindows(w, (h, b) => { var k = new StringBuilder(100); GetClassName(h, k, 100); var t = new StringBuilder(200); GetWindowText(h, t, 200); if (k.ToString() == "Button" && t.Length > 0 && IsWindowEnabled(h) && IsWindowVisible(h)) { t.Replace("&", ""); o.Add(t.ToString()); if (t.ToString() == press) { if (mouse) { PostMessage(h, 0x201, (IntPtr)1, (IntPtr)0x50005); PostMessage(h, 0x202, IntPtr.Zero, (IntPtr)0x50005); } else PostMessage(h, 0xF5, IntPtr.Zero, IntPtr.Zero); } } return true; }, IntPtr.Zero); return true; }, IntPtr.Zero);
    return o; } }
'@
function Buttons($press = '', $of = 'Cosmo') { [Message]::Buttons([int[]]@(Get-Process $of -ErrorAction SilentlyContinue | ForEach-Object Id), $press, $of -ne 'Cosmo') }
function Press($button, $of = 'Cosmo') { foreach ($i in 1..120) { if ((Buttons $button $of) -contains $button) { return $true }; Start-Sleep -Milliseconds 500 }; $false }
function Click($button) { if (-not (Press $button 'Cosmo-Setup')) { throw "NOT SO: the installer has a button '$button', only: $((Buttons '' 'Cosmo-Setup') -join ' | ')" }; Start-Sleep 1 }
function Mark($steps) { node -e "const d = new (require('node:sqlite').DatabaseSync)(process.argv[1]); console.log(d.prepare('pragma user_version').get().user_version); if (process.argv[2]) d.exec('pragma user_version = ' + Number(process.argv[2])); d.close()" "$data\cosmo.db" $steps }

Start-Over; Install; Open-Cosmo | Out-Null; Study; Close-Cosmo
$steps = Mark 999; $server = Feed "$dist\far"; Start-Process "$app\Cosmo.exe"
Check 'a Cosmo that cannot open offers the newer version' (Press 'Install it')
foreach ($i in 1..120) { if ((Test-Path "$app\Cosmo.exe") -and (Get-Item "$app\Cosmo.exe").VersionInfo.ProductVersion -like '99.0.0*' -and -not (Get-Process Cosmo-Setup* -ErrorAction SilentlyContinue)) { break }; Start-Sleep 1 }
Check 'and it opens again after that, without a still newer one to offer' (Press 'Close')
foreach ($i in 1..20) { if (-not (Get-Process Cosmo -ErrorAction SilentlyContinue)) { break }; Start-Sleep 1 }
Mark $steps | Out-Null
Check 'it is 99.0.0 now' ((Open-Cosmo).version -eq '99.0.0')
Check 'with everything in it' ((Sessions) -eq 2)
Stop-Process $server; Close-Cosmo; Remove-Cosmo

# ---- somebody who installs it by hand, page by page, and wants no shortcut on the desktop
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Cosmo.lnk'
Start-Over; Remove-Item $desktop -Force -ErrorAction SilentlyContinue; Start-Process $setup
foreach ($i in 1..60) { if ((Buttons '' 'Cosmo-Setup') -contains 'I accept the terms and conditions') { break }; Start-Sleep 1 }
Check 'without the terms accepted it does not go on' (-not ((Buttons '' 'Cosmo-Setup') -contains 'Next >'))
Click 'I accept the terms and conditions'; Click 'Next >'
foreach ($i in 1..40) { if ((Buttons '' 'Cosmo-Setup') -contains 'Browse...') { break }; Start-Sleep -Milliseconds 250 } # the page takes a moment to appear
Check 'it asks for the folder' ((Buttons '' 'Cosmo-Setup') -contains 'Browse...')
Click 'Next >'; Click 'Create a desktop shortcut'; Click 'Install'; Click 'Finish'
Check 'it is installed, and Cosmo opens' ((Open-Cosmo).version -eq $now)
Check 'in the start menu and not on the desktop' ((Test-Path $menu) -and -not (Test-Path $desktop))
Study; Close-Cosmo; Install $setup '--updated', '/S'
Check 'an update asks nothing, and brings no shortcut back' ((Test-Path $menu) -and -not (Test-Path $desktop))
Check 'with everything in it' ((Open-Cosmo) -and (Sessions) -eq 2)
Close-Cosmo; Remove-Cosmo
exit 0 # whatever went wrong has thrown; taskkill also grumbles when all is well
