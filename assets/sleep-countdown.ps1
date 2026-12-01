<#
  倒计时睡眠（通用版 · 版权：luosedebai）
  由宿主以 -Seconds / -Reason 调用；窗口内按任意键取消，倒计时结束挂起本机。
#>
param([int]$Seconds = 300, [string]$Reason = '')

if ($Seconds -lt 5) { $Seconds = 5 }
$end = (Get-Date).AddSeconds($Seconds)
$title = $Host.UI.RawUI.WindowTitle

Write-Host ''
Write-Host ('  倒计时睡眠 · ' + $Seconds + ' 秒') -ForegroundColor Yellow
if ($Reason) { Write-Host ('  原因：' + $Reason) -ForegroundColor DarkGray }
Write-Host '  按任意键取消；倒计时结束将挂起本机。' -ForegroundColor DarkGray
Write-Host ''

$next = 0
try {
  while ((Get-Date) -lt $end) {
    if ([Console]::KeyAvailable) {
      [void][Console]::ReadKey($true)
      Write-Host '  已取消，不睡眠。' -ForegroundColor Green
      Start-Sleep -Milliseconds 600
      exit 0
    }
    $left = [int][Math]::Ceiling(($end - (Get-Date)).TotalSeconds)
    $Host.UI.RawUI.WindowTitle = '睡眠倒计时 ' + $left + 's'
    if ($left -le $next) {
      Write-Host ('  剩余 ' + $left + ' 秒') -ForegroundColor Cyan
      $next = $left - 30
    }
    Start-Sleep -Milliseconds 200
  }
} finally {
  $Host.UI.RawUI.WindowTitle = $title
}

Write-Host ''
Write-Host '  时间到，挂起本机…' -ForegroundColor Yellow
rundll32.exe powrprof.dll,SetSuspendState 0,1,0