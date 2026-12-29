# Makes the key every Cosmo for Android is signed with, once: tools\android-key.ps1
# Android installs an update only if it has the same key as the Cosmo before. Whoever has it can make updates for everybody, and if it is lost nobody can. So it is
# kept in two places: as a secret of the project on GitHub, where release.yml uses it, and in the folder below, which belongs somewhere safe.
param([string]$folder = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Cosmo signing key'), [string]$repo = 'dan-gsh/cosmo')
$ErrorActionPreference = 'Stop'
$key = Join-Path $folder 'cosmo.keystore'
if (Test-Path $key) { throw "There is a key already: $key. A new one would lock everybody out of updates." }
$gh = (Get-Command gh -ErrorAction SilentlyContinue).Source; if (-not $gh) { $gh = 'C:\Program Files\GitHub CLI\gh.exe' }
if (& $gh secret list --repo $repo | Select-String 'COSMO_KEYSTORE') { throw 'GitHub has a key for Cosmo already.' }
New-Item -ItemType Directory -Force $folder | Out-Null
$bytes = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes); $env:COSMO_PASS = [Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', 'x'
& keytool -genkeypair -keystore $key -storepass:env COSMO_PASS -alias cosmo -keyalg RSA -keysize 4096 -validity 36500 -dname 'CN=Cosmo, O=dan-gsh' 2>$null
if (-not (Test-Path $key)) { throw 'keytool made no key. Is Java installed?' }
[IO.File]::WriteAllText((Join-Path $folder 'password.txt'), $env:COSMO_PASS)
$env:COSMO_PASS | & $gh secret set COSMO_KEYSTORE_PASSWORD --repo $repo
[Convert]::ToBase64String([IO.File]::ReadAllBytes($key)) | & $gh secret set COSMO_KEYSTORE --repo $repo
Remove-Item Env:COSMO_PASS
"Done. The key and its password are in $folder. Copy that folder to a safe place, such as a USB stick, and show it to nobody."
