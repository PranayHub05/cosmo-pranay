# Makes the key every Cosmo for Android is signed with, once: tools\android-key.ps1
# Android installs an update only if it has the same key as the Cosmo before. Whoever has it can make updates for everybody, and if it is lost nobody can. So it is
# kept in two places: as a secret of the project on GitHub, where release.yml uses it, and in the folder below, which belongs somewhere safe. Never in the project.
param([string]$folder = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Cosmo signing key'), [string]$repo = 'dan-gsh/cosmo')
$ErrorActionPreference = 'Stop'
function Find-Tool($name, $places) { $found = Get-Command $name -ErrorAction SilentlyContinue; if ($found) { return $found.Source }; $file = Get-Item $places -ErrorAction SilentlyContinue | Select-Object -Last 1; if (-not $file) { throw "$name is not on this computer." }; $file.FullName }
function Test-Done($what) { if ($LASTEXITCODE -ne 0) { throw "$what did not work." } }

$key = Join-Path $folder 'cosmo.keystore'; $note = Join-Path $folder 'password.txt'
if ("$([IO.Path]::GetFullPath($folder))\".StartsWith("$([IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')))\", 'OrdinalIgnoreCase')) { throw 'Not inside the project: what is there goes to GitHub.' }
if ((Test-Path $key) -or (Test-Path $note)) { throw "There is a key already in $folder. A new one would lock everybody out of updates." }
$gh = Find-Tool 'gh' 'C:\Program Files\GitHub CLI\gh.exe'; $keytool = Find-Tool 'keytool' "$env:JAVA_HOME\bin\keytool.exe", 'C:\Program Files\Java\*\bin\keytool.exe'
$there = & $gh secret list --repo $repo; Test-Done 'Asking GitHub'
if ($there -match 'COSMO_KEYSTORE') { throw 'GitHub has a key for Cosmo already.' }

New-Item -ItemType Directory -Force $folder | Out-Null
$bytes = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes); $env:COSMO_PASS = [BitConverter]::ToString($bytes).Replace('-', '').ToLower()
try {
  [IO.File]::WriteAllText($note, $env:COSMO_PASS) # first of all, so that there is never a key nobody can open
  & $keytool -genkeypair -keystore $key -storepass:env COSMO_PASS -alias cosmo -keyalg RSA -keysize 4096 -validity 36500 -dname 'CN=Cosmo, O=dan-gsh'; Test-Done 'Making the key'
  $env:COSMO_PASS | & $gh secret set COSMO_KEYSTORE_PASSWORD --repo $repo; Test-Done 'Storing the password on GitHub'
  [Convert]::ToBase64String([IO.File]::ReadAllBytes($key)) | & $gh secret set COSMO_KEYSTORE --repo $repo; Test-Done 'Storing the key on GitHub'
} finally { Remove-Item Env:COSMO_PASS }
"Done. The key and its password are in $folder. Copy that folder to a safe place, such as a USB stick, and show it to nobody."
