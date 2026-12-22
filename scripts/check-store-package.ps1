# Unpacks the Store package, registers it as Windows would install it, opens it, and removes it.
# Changes developer-mode settings, so it is meant for CI.
$ErrorActionPreference = 'Stop'
$package = Get-Item dist/*.appx | Select-Object -First 1
$root = Join-Path ([IO.Path]::GetTempPath()) 'mdd-store'
if (Test-Path $root) { Remove-Item $root -Recurse -Force }
$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" | Sort-Object FullName | Select-Object -Last 1
& $makeappx.FullName unpack /p $package.FullName /d $root /o | Select-Object -Last 1
if ($LASTEXITCODE) { throw 'The package could not be unpacked.' }
Get-Content "$root\AppxManifest.xml"

$key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'
New-Item $key -Force | Out-Null
Set-ItemProperty $key AllowDevelopmentWithoutDevLicense 1 -Type DWord
Add-AppxPackage -Register "$root\AppxManifest.xml"
$app = Get-AppxPackage Joaoecmachado.MarkdownDesk
if (-not $app) { throw 'The package did not register.' }
"Registered $($app.PackageFullName)"

try {
  Start-Process "shell:AppsFolder\$($app.PackageFamilyName)!MarkdownDesk"
  $window = $null
  foreach ($i in 1..40) {
    Start-Sleep -Milliseconds 500
    $window = Get-Process 'Markdown Desk' -ErrorAction SilentlyContinue | Where-Object MainWindowTitle
    if ($window) { break }
  }
  if (-not $window) { throw 'The app did not open a window.' }
  if ($window.Path -notlike "$root*") { throw "Another copy opened: $($window.Path)" }
  "Opened: $($window.MainWindowTitle)"
} finally {
  Get-Process 'Markdown Desk' -ErrorAction SilentlyContinue | Stop-Process -Force
  Remove-AppxPackage $app.PackageFullName
}
