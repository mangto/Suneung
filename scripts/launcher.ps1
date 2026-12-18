# 정시 분석기 웹 실행기: 서버 + Cloudflare 터널을 띄우고, 로그를 보여 주고, 간단한 명령을 받습니다.
# 실행: start-web.bat 더블클릭 (또는 powershell -File scripts\launcher.ps1 [-Port 8787] [-NoTunnel])
param([int]$Port = 8787, [switch]$NoTunnel)

$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$PwFile = Join-Path $Root '.app-password'
$LogDir = Join-Path $Root 'logs'
New-Item -ItemType Directory -Force $LogDir | Out-Null
$SessionLog = Join-Path $LogDir ("launcher-" + (Get-Date -Format 'yyyyMMdd') + ".log")

$AnsiRe = [string][char]27 + '\[[0-9;]*m'
$script:Url = $null
$script:Verbose = $false
$script:Line = ''
$script:Pending = New-Object System.Collections.Generic.List[object]
$script:Server = $null
$script:Tunnel = $null
$script:TunnelRetryAt = $null
$script:ServerRetryAt = $null
$script:ServerFails = 0

# ---------------- 출력 ----------------
function Out-Msg([string]$tag, [string]$text, [string]$color = 'Gray') {
  $t = Get-Date -Format 'HH:mm:ss'
  Add-Content -Path $SessionLog -Value "[$t] [$tag] $text" -Encoding UTF8
  $item = @{ T = $t; Tag = $tag; Text = $text; Color = $color }
  if ($script:Line.Length -gt 0) { $script:Pending.Add($item); return }
  Write-Item $item
}
function Write-Item($i) {
  $tagColor = @{ '서버' = 'Cyan'; '터널' = 'Magenta'; '실행기' = 'Yellow' }[$i.Tag]
  if (-not $tagColor) { $tagColor = 'White' }
  Write-Host "$($i.T) " -NoNewline -ForegroundColor DarkGray
  Write-Host ("[{0}] " -f $i.Tag) -NoNewline -ForegroundColor $tagColor
  Write-Host $i.Text -ForegroundColor $i.Color
}
function Flush-Pending { foreach ($i in $script:Pending) { Write-Item $i }; $script:Pending.Clear() }
function Say([string]$text, [string]$color = 'Gray') { Out-Msg '실행기' $text $color }

function Update-Title {
  $s = if ($script:Server -and -not $script:Server.P.HasExited) { '서버 ON' } else { '서버 OFF' }
  $u = if ($NoTunnel) { '터널 끔' } elseif ($script:Url) { $script:Url } else { '터널 연결 중' }
  $Host.UI.RawUI.WindowTitle = "정시 분석기 · $s · $u"
}

# ---------------- 프로세스 ----------------
function Find-Exe([string]$name, [string[]]$extra) {
  $c = Get-Command $name -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  foreach ($p in $extra) { if (Test-Path $p) { return $p } }
  return $null
}
$Node = Find-Exe 'node' @('C:\Program Files\nodejs\node.exe')
$Npm = Find-Exe 'npm.cmd' @('C:\Program Files\nodejs\npm.cmd')
$Cloudflared = Find-Exe 'cloudflared' @('C:\Program Files (x86)\cloudflared\cloudflared.exe', 'C:\Program Files\cloudflared\cloudflared.exe')

function Start-Proc([string]$name, [string]$exe, [string[]]$argv) {
  $out = Join-Path $LogDir "$name.out.log"
  $err = Join-Path $LogDir "$name.err.log"
  $p = Start-Process -FilePath $exe -ArgumentList $argv -WorkingDirectory $Root -NoNewWindow -PassThru `
    -RedirectStandardOutput $out -RedirectStandardError $err
  return @{ P = $p; Started = Get-Date; Files = @(@{ Path = $out; Pos = 0; Rest = '' }, @{ Path = $err; Pos = 0; Rest = '' }) }
}
function Stop-Proc($h) {
  if ($h -and -not $h.P.HasExited) { try { Stop-Process -Id $h.P.Id -Force } catch {} ; try { $h.P.WaitForExit(3000) | Out-Null } catch {} }
}

function Read-NewLines($f) {
  if (-not (Test-Path $f.Path)) { return @() }
  $fs = [IO.File]::Open($f.Path, 'Open', 'Read', 'ReadWrite, Delete')
  try {
    if ($fs.Length -lt $f.Pos) { $f.Pos = 0 }
    $n = $fs.Length - $f.Pos
    if ($n -le 0) { return @() }
    $buf = New-Object byte[] $n
    $fs.Seek($f.Pos, 'Begin') | Out-Null
    $got = $fs.Read($buf, 0, $n)
    $f.Pos += $got
  } finally { $fs.Close() }
  $text = $f.Rest + [Text.Encoding]::UTF8.GetString($buf, 0, $got)
  $parts = $text -split "`r?`n"
  $f.Rest = $parts[-1]
  if ($parts.Count -le 1) { return @() }
  return $parts[0..($parts.Count - 2)]
}

function Test-PortBusy([int]$p) {
  $c = New-Object Net.Sockets.TcpClient
  try { return ($c.ConnectAsync('127.0.0.1', $p).Wait(300) -and $c.Connected) } catch { return $false } finally { $c.Close() }
}

function Start-Server {
  $env:PORT = "$Port"; $env:LAUNCHER = '1'
  $script:Server = Start-Proc 'server' $Node @('server/index.mjs')
  $script:ServerRetryAt = $null
  Update-Title
}
function Start-Tunnel {
  if ($NoTunnel) { return }
  if (-not $Cloudflared) { Say 'cloudflared가 없습니다. 설치: winget install Cloudflare.cloudflared' 'Red'; return }
  $script:Url = $null
  $script:Tunnel = Start-Proc 'tunnel' $Cloudflared @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$Port")
  $script:TunnelRetryAt = $null
  Say '터널 만드는 중... (주소가 나오면 클립보드에 복사됩니다)'
  Update-Title
}

function Pump-Logs {
  foreach ($pair in @(@('서버', $script:Server), @('터널', $script:Tunnel))) {
    $tag = $pair[0]; $h = $pair[1]
    if (-not $h) { continue }
    foreach ($f in $h.Files) {
      foreach ($l in (Read-NewLines $f)) {
        $l = ($l -replace $AnsiRe, '').TrimEnd()
        if (-not $l) { continue }
        if ($tag -eq '서버') { Out-Msg $tag $l ($(if ($l -match '오류|error|Error|EADDRINUSE') { 'Red' } else { 'Gray' })); continue }
        if ($l -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
          $script:Url = $Matches[1]
          try { Set-Clipboard -Value $script:Url } catch {}
          Out-Msg $tag "폰 접속 주소: $($script:Url)   (클립보드에 복사됨)" 'Green'
          Update-Title
          continue
        }
        if ($l -match 'Registered tunnel connection') { Out-Msg $tag '연결됨' 'Green'; continue }
        if ($l -match ' ERR |error|failed|429') { Out-Msg $tag $l 'Red'; continue }
        if ($l -match ' WRN ') { Out-Msg $tag $l 'DarkYellow'; continue }
        if ($script:Verbose) { Out-Msg $tag $l 'DarkGray' }
      }
    }
  }
}

function Watch-Procs {
  $now = Get-Date
  if ($script:Server -and $script:Server.P.HasExited -and -not $script:ServerRetryAt) {
    Pump-Logs
    if (Test-PortBusy $Port) {
      Say "포트 $Port 을(를) 다른 프로그램이 쓰고 있습니다. 다른 서버 창을 닫고 '재시작'을 입력하세요." 'Red'
      $script:ServerRetryAt = [datetime]::MaxValue
    } else {
      $script:ServerFails++
      $wait = [Math]::Min(30, 3 * $script:ServerFails)
      Say "서버가 꺼졌습니다. $wait 초 뒤 다시 켭니다." 'Red'
      $script:ServerRetryAt = $now.AddSeconds($wait)
    }
    Update-Title
  }
  if ($script:ServerRetryAt -and $now -ge $script:ServerRetryAt) { Start-Server }
  if ($script:Tunnel -and $script:Tunnel.P.HasExited -and -not $script:TunnelRetryAt) {
    Pump-Logs
    $lived = ($now - $script:Tunnel.Started).TotalSeconds
    $wait = if ($lived -gt 120) { 5 } else { 120 }
    Say "터널이 끊겼습니다. $wait 초 뒤 새 주소로 다시 엽니다. (바로 하려면 '터널')" 'DarkYellow'
    $script:Url = $null
    $script:TunnelRetryAt = $now.AddSeconds($wait)
    Update-Title
  }
  if ($script:TunnelRetryAt -and $now -ge $script:TunnelRetryAt) { Start-Tunnel }
}

# ---------------- 명령 ----------------
function Show-Help {
  Write-Host ''
  Write-Host ' 명령 (한글/영어 둘 다 됨)' -ForegroundColor White
  @(
    @('주소   url', '폰 접속 주소 다시 보기 + 클립보드 복사'),
    @('비번   pw', '비밀번호 바꾸기 (입력은 화면에 안 보임). 바꾸면 폰에서 다시 로그인'),
    @('비번 랜덤   pw random', '임의 비밀번호로 바꾸고 보여 주기'),
    @('비번보기   showpw', '지금 비밀번호 보기'),
    @('빌드   build', '코드·데이터 바뀐 것 반영 (npm run build:local 후 서버 재시작)'),
    @('재시작   restart', '서버만 다시 켜기'),
    @('터널   tunnel', '터널 새로 열기 (주소가 바뀜)'),
    @('상태   status', '서버·터널 상태'),
    @('자세히   verbose', '터널의 일반 로그도 보기/숨기기'),
    @('로그   logs', '로그 폴더 열기'),
    @('지우기   cls', '화면 지우기'),
    @('종료   quit', '서버·터널 끄고 나가기 (창을 닫아도 같이 꺼짐)')
  ) | ForEach-Object { Write-Host ('  {0,-22}' -f $_[0]) -NoNewline -ForegroundColor Cyan; Write-Host $_[1] }
  Write-Host ''
}

function Read-Secret([string]$prompt) {
  $s = Read-Host -Prompt $prompt -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}
function Set-Password([string]$pw) {
  [IO.File]::WriteAllText($PwFile, "$pw`n")
  Say '비밀번호를 바꿨습니다. 서버를 다시 켭니다 (기존 로그인은 모두 풀림).' 'Green'
  Stop-Proc $script:Server; Start-Server
}
function Change-Password([string]$arg) {
  if ($env:APP_PASSWORD) { Say 'APP_PASSWORD 환경변수가 설정돼 있어 파일 비밀번호가 무시됩니다. 환경변수를 지우세요.' 'Red'; return }
  if ($arg -in @('랜덤', 'random')) {
    $chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'.ToCharArray()
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] 12; $rng.GetBytes($bytes)
    $pw = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
    Set-Password $pw
    Write-Host "  새 비밀번호: $pw" -ForegroundColor Green
    return
  }
  $a = Read-Secret '  새 비밀번호 (4자 이상, 취소는 그냥 Enter)'
  if (-not $a) { Say '취소했습니다.'; return }
  if ($a.Length -lt 4) { Say '4자 이상으로 해 주세요.' 'Red'; return }
  $b = Read-Secret '  한 번 더'
  if ($a -ne $b) { Say '두 번 입력한 값이 다릅니다. 안 바꿨습니다.' 'Red'; return }
  Set-Password $a.Trim()
}

function Invoke-Build {
  Say '빌드 중... (1분 정도)'
  & $Npm run build:local 2>&1 | ForEach-Object { $_ -replace $AnsiRe, '' } | Select-Object -Last 3 | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray }
  if ($LASTEXITCODE -ne 0) { Say '빌드 실패. 위 메시지를 확인하세요. 서버는 이전 빌드로 계속 돕니다.' 'Red'; return }
  Say '빌드 완료. 서버를 다시 켭니다.' 'Green'
  Stop-Proc $script:Server; Start-Server
}

function Show-Status {
  $s = if ($script:Server -and -not $script:Server.P.HasExited) { "켜짐 (PID $($script:Server.P.Id), http://127.0.0.1:$Port)" } else { '꺼짐' }
  $t = if ($NoTunnel) { '끔' } elseif ($script:Tunnel -and -not $script:Tunnel.P.HasExited) { "켜짐 (PID $($script:Tunnel.P.Id)) $($script:Url)" } else { '꺼짐' }
  Say "서버: $s"
  Say "터널: $t"
  if ($script:TunnelRetryAt) { Say ("터널 다시 열기까지 {0:N0}초" -f ($script:TunnelRetryAt - (Get-Date)).TotalSeconds) }
}

function Invoke-LauncherCommand([string]$line) {
  $parts = $line.Trim() -split '\s+', 2
  $cmd = $parts[0].ToLower(); $arg = if ($parts.Count -gt 1) { $parts[1] } else { '' }
  switch -Regex ($cmd) {
    '^$' { return $true }
    '^(도움|도움말|help|\?|h)$' { Show-Help }
    '^(주소|url)$' {
      if ($script:Url) { try { Set-Clipboard -Value $script:Url } catch {}; Say "폰 접속 주소: $($script:Url)   (클립보드에 복사됨)" 'Green' }
      else { Say '아직 터널 주소가 없습니다.' }
    }
    '^(비번|pw|password)$' { Change-Password $arg }
    '^(비번보기|showpw)$' { if (Test-Path $PwFile) { Write-Host ("  지금 비밀번호: " + (Get-Content $PwFile -Raw).Trim()) -ForegroundColor Green } else { Say '비밀번호 파일이 없습니다 (서버가 처음 켜질 때 만듦).' } }
    '^(빌드|build)$' { Invoke-Build }
    '^(재시작|restart)$' { Stop-Proc $script:Server; $script:ServerFails = 0; Start-Server; Say '서버를 다시 켰습니다.' }
    '^(터널|tunnel)$' { Stop-Proc $script:Tunnel; Start-Tunnel }
    '^(상태|status)$' { Show-Status }
    '^(자세히|verbose)$' { $script:Verbose = -not $script:Verbose; Say ("터널 일반 로그 " + $(if ($script:Verbose) { '보이기' } else { '숨기기' })) }
    '^(로그|logs)$' { Start-Process explorer.exe $LogDir }
    '^(지우기|cls|clear)$' { Clear-Host }
    '^(종료|quit|exit|q)$' { return $false }
    default { Say "모르는 명령: $cmd  ('도움' 입력)" 'DarkYellow' }
  }
  return $true
}

# ---------------- 시작 ----------------
Clear-Host
Write-Host ''
Write-Host '  2027 정시 분석기 · 웹 실행기' -ForegroundColor White
Write-Host "  아무 글자나 치면 명령 입력이 시작됩니다. '도움' 으로 명령 목록." -ForegroundColor DarkGray
Write-Host ''
if (-not $Node) { Say 'Node.js를 찾을 수 없습니다.' 'Red'; Read-Host '엔터로 닫기'; exit 1 }
if (Test-PortBusy $Port) {
  Say "포트 $Port 에서 이미 다른 서버가 돌고 있습니다 (다른 창에서 npm run serve 등). 그 창을 닫고 다시 실행하세요." 'Red'
  Read-Host '엔터로 닫기'; exit 1
}

$dist = Join-Path $Root 'dist\index.html'
$needBuild = -not (Test-Path $dist)
if (-not $needBuild) {
  $built = (Get-Item $dist).LastWriteTime
  $newer = Get-ChildItem -Path (Join-Path $Root 'src'), (Join-Path $Root 'index.html') -Recurse -File | Where-Object { $_.LastWriteTime -gt $built } | Select-Object -First 1
  if ($newer) { $needBuild = $true; Say "빌드 이후 바뀐 파일이 있어 새로 빌드합니다 ($($newer.Name))." }
}
if ($needBuild) {
  & $Npm run build:local 2>&1 | Select-Object -Last 2 | ForEach-Object { Write-Host "    $($_ -replace $AnsiRe, '')" -ForegroundColor DarkGray }
  if ($LASTEXITCODE -ne 0) { Say '빌드 실패. 이전 빌드로 계속합니다.' 'Red' }
}

Start-Server
Start-Tunnel
[Console]::TreatControlCAsInput = $true
$running = $true
try {
  while ($running) {
    Pump-Logs
    Watch-Procs
    while ([Console]::KeyAvailable) {
      $k = [Console]::ReadKey($true)
      if ($k.Key -eq 'C' -and ($k.Modifiers -band [ConsoleModifiers]::Control)) { $running = $false; break }
      if ($k.Key -eq 'Enter') {
        $cmd = $script:Line
        Write-Host ''
        $script:Line = ''
        Flush-Pending
        if (-not (Invoke-LauncherCommand $cmd)) { $running = $false; break }
      } elseif ($k.Key -eq 'Escape') {
        Write-Host ' (취소)'; $script:Line = ''; Flush-Pending
      } elseif ($k.Key -eq 'Backspace') {
        if ($script:Line.Length -gt 0) {
          $script:Line = $script:Line.Substring(0, $script:Line.Length - 1)
          Write-Host "`r$(' ' * 60)`r명령> $($script:Line)" -NoNewline -ForegroundColor White
          if ($script:Line.Length -eq 0) { Write-Host "`r$(' ' * 60)`r" -NoNewline; Flush-Pending }
        }
      } elseif ($k.KeyChar -ne [char]0 -and -not [char]::IsControl($k.KeyChar)) {
        if ($script:Line.Length -eq 0) { Write-Host '명령> ' -NoNewline -ForegroundColor White }
        $script:Line += $k.KeyChar
        Write-Host $k.KeyChar -NoNewline -ForegroundColor White
      }
    }
    Start-Sleep -Milliseconds 150
  }
} finally {
  [Console]::TreatControlCAsInput = $false
  Write-Host ''
  Say '서버·터널을 끕니다.'
  Stop-Proc $script:Tunnel
  Stop-Proc $script:Server
}
