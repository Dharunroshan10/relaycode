param(
  [string]$InstallDir = "$env:LOCALAPPDATA\RelayCode",
  [string]$DownloadBaseUrl = "https://relaycode-pi.vercel.app/downloads",
  [switch]$NoLaunch,
  [switch]$SkipShortcuts,
  [switch]$SkipPath
)

$ErrorActionPreference = 'Stop'
$PrevProgressPreference = $ProgressPreference
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$BaseUrl = $DownloadBaseUrl.TrimEnd('/')
$ChecksumUrl = "$BaseUrl/checksums.txt"
$ArtifactName = 'relaycode.cjs'
$TmpChecksum = Join-Path $InstallDir 'checksums.txt.tmp'
$TmpTarget = Join-Path $InstallDir "$ArtifactName.tmp"
$FinalFile = Join-Path $InstallDir $ArtifactName
$CmdShim = Join-Path $InstallDir 'relaycode.cmd'
$CurlCmd = Get-Command curl.exe -ErrorAction SilentlyContinue

function Test-CompatibleNode {
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $nodeCmd) { return $null }
  try {
    $vRaw = (& $nodeCmd.Source -v).Trim().TrimStart('v')
    $parts = $vRaw.Split('.')
    $maj = [int]$parts[0]
    $min = [int]$parts[1]
    if ($maj -gt 22 -or ($maj -eq 22 -and $min -ge 13)) {
      return $nodeCmd.Source
    }
  } catch { }
  return $null
}

Write-Host ""
Write-Host "RelayCode Windows Installer" -ForegroundColor Cyan
Write-Host "===========================" -ForegroundColor Cyan
Write-Host "Install folder: $InstallDir"
Write-Host ""

$NodeExe = Test-CompatibleNode
if (-not $NodeExe) {
  Write-Host "Node.js >= 22.13.0 is required." -ForegroundColor Yellow
  Write-Host "Install Node.js LTS with:" -ForegroundColor Yellow
  Write-Host "  winget install OpenJS.NodeJS.LTS" -ForegroundColor White
  Write-Host "Then open a new PowerShell window and re-run:" -ForegroundColor Yellow
  Write-Host "  irm https://relaycode-pi.vercel.app/i | iex" -ForegroundColor White
  exit 1
}

if (-not (Test-Path -LiteralPath $InstallDir)) {
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

try {
  Write-Host "[1/4] Downloading checksums.txt..."
  if ($CurlCmd) {
    & $CurlCmd.Source -fsSL --retry 3 --retry-delay 1 $ChecksumUrl -o $TmpChecksum
    if ($LASTEXITCODE -ne 0) { throw "Failed to download checksums.txt (curl exit $LASTEXITCODE)." }
  } else {
    Invoke-WebRequest -Uri $ChecksumUrl -OutFile $TmpChecksum -UseBasicParsing
  }

  $ExpectedHash = $null
  foreach ($line in (Get-Content -LiteralPath $TmpChecksum)) {
    $trimmed = $line.Trim()
    if (-not $trimmed) { continue }
    $parts = $trimmed -split '\s+'
    if ($parts.Length -ge 2) {
      $hashVal = $parts[0].Trim().ToLower()
      $filePart = $parts[$parts.Length - 1].TrimStart('*').Trim()
      if ($filePart -eq $ArtifactName -and $hashVal -match '^[0-9a-f]{64}$') {
        $ExpectedHash = $hashVal
        break
      }
    }
  }

  if (-not $ExpectedHash) {
    throw "Could not find a valid SHA-256 entry for $ArtifactName in checksums.txt."
  }

  $DownloadUrl = "$BaseUrl/$ArtifactName"
  Write-Host "[2/4] Downloading $ArtifactName (~2 MB)..."
  if ($CurlCmd) {
    & $CurlCmd.Source -fL --retry 5 --retry-delay 2 --progress-bar $DownloadUrl -o $TmpTarget
    if ($LASTEXITCODE -ne 0) { throw "Failed to download $ArtifactName (curl exit $LASTEXITCODE)." }
  } else {
    Invoke-WebRequest -Uri $DownloadUrl -OutFile $TmpTarget -UseBasicParsing
  }

  Write-Host "[3/4] Verifying SHA-256 integrity..."
  $ActualHash = (Get-FileHash -LiteralPath $TmpTarget -Algorithm SHA256).Hash.ToLower()
  if ($ActualHash -ne $ExpectedHash) {
    Remove-Item -LiteralPath $TmpTarget -Force -ErrorAction SilentlyContinue
    throw "SHA-256 mismatch! Expected $ExpectedHash, got $ActualHash. Download aborted."
  }
  Write-Host "  SHA-256 verified: $ActualHash" -ForegroundColor Green

  try {
    Move-Item -LiteralPath $TmpTarget -Destination $FinalFile -Force
  } catch {
    throw "Could not replace $FinalFile. If RelayCode is already running, close it and re-run this installer. Details: $($_.Exception.Message)"
  }

  Write-Host "[4/4] Creating CLI shim, PATH entry, and shortcuts..."
  $Utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($CmdShim, "@`"$NodeExe`" `"%~dp0$ArtifactName`" %*`r`n", $Utf8NoBom)
  $LaunchExe = $NodeExe
  $LaunchArgs = "`"$FinalFile`""
} finally {
  $ProgressPreference = $PrevProgressPreference
  if (Test-Path -LiteralPath $TmpChecksum) {
    Remove-Item -LiteralPath $TmpChecksum -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $TmpTarget) {
    Remove-Item -LiteralPath $TmpTarget -Force -ErrorAction SilentlyContinue
  }
}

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
    $sc.TargetPath = $LaunchExe
    $sc.Arguments = $LaunchArgs
    $sc.WorkingDirectory = $InstallDir
    $sc.Description = 'RelayCode Desktop Control Center'
    $sc.Save()
    $DesktopShortcutCreated = $true
    Write-Host "  Desktop shortcut created: $DesktopLnk"
  }

  $ProgramsDir = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  if ($ProgramsDir -and (Test-Path -LiteralPath $ProgramsDir)) {
    $StartLnk = Join-Path $ProgramsDir 'RelayCode.lnk'
    $sc2 = $WshShell.CreateShortcut($StartLnk)
    $sc2.TargetPath = $LaunchExe
    $sc2.Arguments = $LaunchArgs
    $sc2.WorkingDirectory = $InstallDir
    $sc2.Description = 'RelayCode Desktop Control Center'
    $sc2.Save()
    Write-Host "  Start Menu shortcut created: $StartLnk"
  }
}

Write-Host ""
Write-Host "RelayCode installed successfully!" -ForegroundColor Green
Write-Host "  Location:  $InstallDir"
Write-Host "  CLI:       relaycode (open a new terminal if not yet recognized)"
if ($DesktopShortcutCreated) {
  Write-Host "  Shortcut:  Desktop -> RelayCode"
}
Write-Host "  Dashboard: http://127.0.0.1:4321"
Write-Host ""

if (-not $NoLaunch) {
  Write-Host "[5/5] Starting RelayCode background service..."
  try {
    & $LaunchExe $FinalFile daemon start | Out-Null
    Write-Host "  Background auto-resume daemon: RUNNING" -ForegroundColor Green
  } catch {
    Write-Host "  Background daemon start warning: $($_.Exception.Message)" -ForegroundColor Yellow
  }

  try {
    & $LaunchExe $FinalFile daemon service install | Out-Null
    Write-Host "  Auto-start on Windows login: ENABLED" -ForegroundColor Green
  } catch {
    Write-Host "  Login auto-start skipped (you can enable it anytime in the Control Center)." -ForegroundColor Yellow
  }

  $UiAlreadyUp = $false
  try {
    $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:4321/api/overview' -TimeoutSec 2 -UseBasicParsing
    if ($resp.StatusCode -eq 200) { $UiAlreadyUp = $true }
  } catch { }

  if (-not $UiAlreadyUp) {
    Start-Process -FilePath $LaunchExe -ArgumentList @("`"$FinalFile`"", 'ui', '--port', '4321', '--no-open') -WorkingDirectory $InstallDir -WindowStyle Hidden
    Start-Sleep -Milliseconds 1200
  }
  Start-Process 'http://127.0.0.1:4321'
  Write-Host "  Control Center running in background at http://127.0.0.1:4321" -ForegroundColor Green
}
