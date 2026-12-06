# 고속성장분석기(.xlsb)를 수식이 보존된 .xlsx 사본으로 변환합니다.
# 원본은 읽기 전용으로 열고, 매크로는 실행하지 않습니다(AutomationSecurity = ForceDisable).
# 사용: powershell -File scripts/convert-xlsb.ps1 -Src "<xlsb 경로>" -Dst "<xlsx 경로>"
param(
  [Parameter(Mandatory = $true)][string]$Src,
  [Parameter(Mandatory = $true)][string]$Dst
)
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false
$xl.DisplayAlerts = $false
$xl.AutomationSecurity = 3
try {
  $wb = $xl.Workbooks.Open((Resolve-Path $Src).Path, 0, $true)
  $wb.SaveAs([System.IO.Path]::GetFullPath($Dst), 51)
  $wb.Close($false)
  Write-Output "saved: $Dst"
} finally {
  $xl.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($xl) | Out-Null
}
