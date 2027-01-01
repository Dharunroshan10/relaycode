param(
  [string]$InstallDir = "$env:LOCALAPPDATA\RelayCode",
  [string]$DownloadBaseUrl = "https://github.com/Dharunroshan10/relaycode/releases/latest/download",
  [switch]$NoLaunch,
  [switch]$SkipShortcuts,
  [switch]$SkipPath
)

$ErrorActionPreference = 'Stop'
$PrevProgressPreference = $ProgressPreference
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ExeName = 'RelayCode-Windows.exe'
$BaseUrl = $DownloadBaseUrl.TrimEnd('/')
$ExeUrl = "$BaseUrl/$ExeName"
$ChecksumUrl = "$BaseUrl/checksums.txt"
$TargetExe = Join-Path $InstallDir $ExeName
$TmpExe = Join-Path $InstallDir "$ExeName.tmp"
$TmpChecksum = Join-Path $InstallDir 'checksums.txt.tmp'
$CmdShim = Join-Path $InstallDir 'relaycode.cmd'

Write-Host ""
Write-Host "RelayCode Windows Installer" -ForegroundColor Cyan
Write-Host "===========================" -ForegroundColor Cyan
Write-Host "Install folder: $InstallDir"
Write-Host ""

if (-not (Test-Path -LiteralPath $InstallDir)) {
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

try {
  Write-Host "[1/4] Downloading checksums.txt..."
  Invoke-WebRequest -Uri $ChecksumUrl -OutFile $TmpChecksum -UseBasicParsing

  $ExpectedHash = $null
  foreach ($line in (Get-Content -LiteralPath $TmpChecksum)) {
    $trimmed = $line.Trim()
    if (-not $trimmed) { continue }
    $parts = $trimmed -split '\s+'
    if ($parts.Length -ge 2) {
      $filePart = $parts[$parts.Length - 1].TrimStart('*').Trim()
      if ($filePart -eq $ExeName) {
        $ExpectedHash = $parts[0].Trim().ToLower()
        break
      }
    }
  }
  if (-not $ExpectedHash -or $ExpectedHash -notmatch '^[0-9a-f]{64}$') {
    throw "Could not find a valid SHA-256 entry for $ExeName in checksums.txt."
  }

  Write-Host "[2/4] Downloading $ExeName (~88 MB)..."
  Invoke-WebRequest -Uri $ExeUrl -OutFile $TmpExe -UseBasicParsing

  Write-Host "[3/4] Verifying SHA-256 integrity..."
  $ActualHash = (Get-FileHash -LiteralPath $TmpExe -Algorithm SHA256).Hash.ToLower()
  if ($ActualHash -ne $ExpectedHash) {
    Remove-Item -LiteralPath $TmpExe -Force -ErrorAction SilentlyContinue
    throw "SHA-256 mismatch! Expected $ExpectedHash, got $ActualHash. Download aborted."
  }
  Write-Host "  SHA-256 verified: $ActualHash" -ForegroundColor Green

  try {
    Move-Item -LiteralPath $TmpExe -Destination $TargetExe -Force
  } catch {
    throw "Could not replace $TargetExe. If RelayCode is already running, close it and re-run this installer. Details: $($_.Exception.Message)"
  }
} finally {
  $ProgressPreference = $PrevProgressPreference
  if (Test-Path -LiteralPath $TmpChecksum) {
    Remove-Item -LiteralPath $TmpChecksum -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $TmpExe) {
    Remove-Item -LiteralPath $TmpExe -Force -ErrorAction SilentlyContinue
  }
}

Write-Host "[4/4] Creating CLI shim, PATH entry, and shortcuts..."
$Utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($CmdShim, "@`"%~dp0$ExeName`" %*`r`n", $Utf8NoBom)

if (-not $SkipPath) {
  $UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $PathEntries = @()
  if ($UserPath) {
    $PathEntries = $UserPath -split ';' | Where-Object { $_ -and $_.Trim() }
  }
  $NormTarget = $InstallDir.TrimEnd('\').ToLower()
  $AlreadyOnPath = $false
  foreach ($entry in $PathEntries) {
    if ($entry.Trim().TrimEnd('\').ToLower() -eq $NormTarget) {
      $AlreadyOnPath = $true
      break
    }
  }
  if (-not $AlreadyOnPath) {
    $NewUserPath = if ($UserPath -and $UserPath.Trim()) { "$($UserPath.TrimEnd(';'));$InstallDir" } else { $InstallDir }
    [Environment]::SetEnvironmentVariable('Path', $NewUserPath, 'User')
    Write-Host "  Added $InstallDir to User PATH"
  } else {
    Write-Host "  Already on User PATH"
  }
  if (-not (($env:Path -split ';') | Where-Object { $_.Trim().TrimEnd('\').ToLower() -eq $NormTarget })) {
    $env:Path = "$($env:Path.TrimEnd(';'));$InstallDir"
  }
}

$DesktopShortcutCreated = $false
if (-not $SkipShortcuts) {
  $WshShell = New-Object -ComObject WScript.Shell
  $DesktopDir = [Environment]::GetFolderPath('Desktop')
  if ($DesktopDir -and (Test-Path -LiteralPath $DesktopDir)) {
    $DesktopLnk = Join-Path $DesktopDir 'RelayCode.lnk'
    $sc = $WshShell.CreateShortcut($DesktopLnk)
    $sc.TargetPath = $TargetExe
    $sc.WorkingDirectory = $InstallDir
    $sc.IconLocation = "$TargetExe,0"
    $sc.Description = 'RelayCode Desktop Control Center'
    $sc.Save()
    $DesktopShortcutCreated = $true
    Write-Host "  Desktop shortcut created: $DesktopLnk"
  }

  $ProgramsDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  if ($ProgramsDir -and (Test-Path -LiteralPath $ProgramsDir)) {
    $StartLnk = Join-Path $ProgramsDir 'RelayCode.lnk'
    $sc2 = $WshShell.CreateShortcut($StartLnk)
    $sc2.TargetPath = $TargetExe
    $sc2.WorkingDirectory = $InstallDir
    $sc2.IconLocation = "$TargetExe,0"
    $sc2.Description = 'RelayCode Desktop Control Center'
    $sc2.Save()
    Write-Host "  Start Menu shortcut created: $StartLnk"
  }
}

Write-Host ""
Write-Host "RelayCode installed successfully!" -ForegroundColor Green
Write-Host "  App:       $TargetExe"
Write-Host "  CLI:       relaycode (open a new terminal if not yet recognized)"
if ($DesktopShortcutCreated) {
  Write-Host "  Shortcut:  Desktop -> RelayCode"
}
Write-Host "  Dashboard: http://127.0.0.1:4321"
Write-Host ""

if (-not $NoLaunch) {
  Write-Host "Launching RelayCode..."
  Start-Process -FilePath $TargetExe -WorkingDirectory $InstallDir
}
