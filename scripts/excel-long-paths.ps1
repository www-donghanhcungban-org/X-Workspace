<#
  Sửa lỗi Excel "file path is more than 259 characters" trên toàn máy.
    Chạy thường : xem trước -> hỏi xác nhận -> sửa -> ghi nhật ký
    -Auto       : không hỏi, CHỈ tạo lối tắt, không đổi tên file (dùng khi cài dự án)
    -Undo       : hoàn tác lần sửa gần nhất
    -Path a,b   : chỉ quét các thư mục/ổ này (mặc định: mọi ổ cứng và USB)
    -Quiet      : không mở Notepad hiện kết quả
  Không xóa file, không sửa nội dung file.
#>
param(
  [string[]]$Path,
  [switch]$Auto,
  [switch]$Undo,
  [switch]$Quiet,
  [int]$Limit = 259,
  [int]$Goal = 240,
  [string]$LinkRoot = "$env:SystemDrive\XL"
)
$ErrorActionPreference = 'Stop'
$LogDir = "$env:LOCALAPPDATA\SuaDuongDanExcel"

function Get-ShortName([string]$Name, [int]$Max, [string]$Seed) {
  # Rút gọn phần tên, giữ đuôi file; mã 6 ký tự từ đường dẫn cũ để tránh trùng tên.
  if ($Name.Length -le $Max) { return $Name }
  $ext = $Name.Substring($Name.LastIndexOf('.'))
  $md5 = [Security.Cryptography.MD5]::Create()
  $hash = $md5.ComputeHash([Text.Encoding]::UTF8.GetBytes($Seed))
  $tag = '~' + (-join ($hash[0..2] | ForEach-Object { $_.ToString('x2') }))
  $cut = $Name.Substring(0, $Max - $ext.Length - $tag.Length)
  if ([char]::IsHighSurrogate($cut[$cut.Length - 1])) { $cut = $cut.Substring(0, $cut.Length - 1) }
  return $cut.TrimEnd(' ', '.') + $tag + $ext
}

function Get-LinkPlan([string]$File, [int]$Limit, [int]$LinkLen) {
  # Giữ nguyên tên file, chỉ mở qua lối tắt; $null nếu đi qua lối tắt vẫn quá dài.
  $i = $File.LastIndexOf('\')
  $dir = $File.Substring(0, $i)
  $name = $File.Substring($i + 1)
  $anchor = $dir
  while ($anchor.Length -gt 200) { $anchor = $anchor.Substring(0, $anchor.LastIndexOf('\')) }
  $rest = $dir.Substring($anchor.Length)
  if ($anchor.Length -le 3 -or ($LinkLen + $rest.Length + 1 + $name.Length) -gt $Limit) { return $null }
  return [pscustomobject]@{ File = $File; Dir = $dir; NewName = $name; Anchor = $anchor; Rest = $rest }
}

function Get-Plan([string]$File, [int]$Goal, [int]$LinkLen) {
  # Ưu tiên đổi tên file. Thư mục quá dài thì mở qua lối tắt cố định (junction).
  $i = $File.LastIndexOf('\')
  $dir = $File.Substring(0, $i)
  $name = $File.Substring($i + 1)
  $minName = 30
  $room = $Goal - $dir.Length - 1
  if ($room -ge $minName) {
    return [pscustomobject]@{ File = $File; Dir = $dir; NewName = (Get-ShortName $name $room $File); Anchor = $null; Rest = '' }
  }
  $anchor = $dir
  while ($anchor.Length -gt 200) { $anchor = $anchor.Substring(0, $anchor.LastIndexOf('\')) }
  $rest = $dir.Substring($anchor.Length)
  $room = $Goal - $LinkLen - $rest.Length - 1
  if ($room -lt $minName -or $anchor.Length -le 3) { return $null }
  return [pscustomobject]@{ File = $File; Dir = $dir; NewName = (Get-ShortName $name $room $File); Anchor = $anchor; Rest = $rest }
}

function Initialize-Native {
  if ('XlPath.Native' -as [type]) { return }
  Add-Type -Namespace XlPath -Name Native -MemberDefinition @'
[DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern bool MoveFileW(string from, string to);
[DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern uint GetFileAttributesW(string path);
[DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern bool RemoveDirectoryW(string path);
'@
}
function ConvertTo-LongPath([string]$P) {
  if ($P.StartsWith('\\')) { return '\\?\UNC\' + $P.Substring(2) }
  return '\\?\' + $P
}
function Test-Exists([string]$P) {
  return [XlPath.Native]::GetFileAttributesW((ConvertTo-LongPath $P)) -ne [uint32]::MaxValue
}
function Move-Long([string]$From, [string]$To) {
  # MoveFileW không ghi đè: nếu tên đích đã có thì báo lỗi.
  if (-not [XlPath.Native]::MoveFileW((ConvertTo-LongPath $From), (ConvertTo-LongPath $To))) {
    $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    throw "Không đổi tên được (mã lỗi Windows $code; 32 = file đang mở, 5 = không có quyền)"
  }
}

function Find-LongFile([string[]]$Roots, [int]$Limit) {
  # robocopy /L chỉ liệt kê, không chép; đọc được đường dẫn dài hơn 260.
  $skip = @('Windows', 'Program Files', 'Program Files (x86)', 'ProgramData', 'AppData',
            '$Recycle.Bin', 'System Volume Information')
  foreach ($r in $Roots) {
    Write-Host "Đang quét $r ..."
    $out = [IO.Path]::GetTempFileName()
    robocopy $r "$env:SystemDrive\__khong_tao__" '*.xls*' '*.xlt*' '*.csv' /L /S /XJ /FP /NC /NS /NDL /NJH /NJS /NP /R:0 /W:0 /XD $skip "/UNILOG:$out" | Out-Null
    Get-Content -LiteralPath $out -Encoding Unicode | ForEach-Object { $_.Trim() -replace '^\\\\\?\\', '' } |
      Where-Object { $_ -match '^([A-Za-z]:\\|\\\\)' -and $_.Length -gt $Limit -and $_ -notmatch '\\~\$[^\\]*$' }
    Remove-Item -LiteralPath $out
  }
}

function Add-Log([string]$Action, [string]$Old, [string]$New) {
  [pscustomobject]@{ Action = $Action; Old = $Old; New = $New } |
    Export-Csv -LiteralPath $script:Log -Append -NoTypeInformation -Encoding UTF8
}

function Get-Link([string]$Anchor) {
  # Dùng lại lối tắt đã có cho cùng thư mục, nếu chưa có thì tạo mới.
  if (-not (Test-Path -LiteralPath $LinkRoot)) { New-Item -ItemType Directory -Path $LinkRoot | Out-Null }
  foreach ($d in Get-ChildItem -LiteralPath $LinkRoot -Directory) {
    if ($d.LinkType -eq 'Junction' -and @($d.Target)[0] -eq $Anchor) { return $d.FullName }
  }
  $n = 1
  while (Test-Exists ('{0}\{1:d3}' -f $LinkRoot, $n)) { $n++ }
  $link = '{0}\{1:d3}' -f $LinkRoot, $n
  $env:XL_L = $link; $env:XL_T = $Anchor
  # Truyền qua biến môi trường để tên thư mục có &, %, ngoặc không bị cmd hiểu nhầm.
  cmd.exe /d /v:on /c 'mklink /J "!XL_L!" "!XL_T!" >nul'
  if ($LASTEXITCODE -ne 0) { throw 'Không tạo được lối tắt (ổ mạng không hỗ trợ, hoặc thiếu quyền)' }
  Add-Log 'Link' $Anchor $link
  return $link
}

function Invoke-Undo {
  $last = Get-ChildItem -Path $LogDir -Filter '*.csv' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
  if (-not $last) { Write-Host 'Không có lần sửa nào để hoàn tác.'; return }
  $rows = @(Import-Csv -LiteralPath $last.FullName -Encoding UTF8)
  [array]::Reverse($rows)
  $bad = 0
  foreach ($r in $rows) {
    try {
      if ($r.Action -eq 'Rename') {
        if ((Test-Exists $r.Old) -and -not (Test-Exists $r.New)) { continue }
        Move-Long $r.New $r.Old
      } elseif (Test-Exists $r.New) {
        $a = [XlPath.Native]::GetFileAttributesW((ConvertTo-LongPath $r.New))
        if (-not ($a -band 0x400)) { throw 'Không còn là lối tắt, bỏ qua' }
        # Chỉ gỡ lối tắt, thư mục thật giữ nguyên.
        if (-not [XlPath.Native]::RemoveDirectoryW((ConvertTo-LongPath $r.New))) { throw 'Không gỡ được lối tắt' }
      }
      Write-Host "Đã hoàn tác: $($r.New)"
    } catch { $bad++; Write-Host "LỖI: $($r.New) - $_" -ForegroundColor Red }
  }
  if ($bad -eq 0) { Rename-Item -LiteralPath $last.FullName -NewName ($last.Name + '.da-hoan-tac') }
  else { Write-Host "$bad mục chưa hoàn tác được. Đóng Excel rồi chạy lại." -ForegroundColor Yellow }
}

function Invoke-Fix {
  $list = $Path
  if (-not $list) {
    $list = [IO.DriveInfo]::GetDrives() | Where-Object { $_.IsReady -and "$($_.DriveType)" -in 'Fixed', 'Removable' } | ForEach-Object { $_.Name }
  }
  $roots = $list | ForEach-Object { $p = $_.TrimEnd('\'); if ($p -match '^[A-Za-z]:$') { "$p\" } else { $p } }
  $files = @(Find-LongFile $roots $Limit | Sort-Object -Unique)
  if (-not $files) { Write-Host "Không có file Excel nào dài quá $Limit ký tự." -ForegroundColor Green; return }

  $plans = @(); $skipped = @()
  foreach ($f in $files) {
    $linkLen = $LinkRoot.Length + 4
    $p = if ($Auto) { Get-LinkPlan $f $Limit $linkLen } else { Get-Plan $f $Goal $linkLen }
    if ($p) { $plans += $p } else { $skipped += $f }
  }
  Write-Host "`nTìm thấy $($files.Count) file bị lỗi. Dự kiến:`n"
  foreach ($p in $plans) {
    Write-Host $p.File
    if ($p.File -ne "$($p.Dir)\$($p.NewName)") { Write-Host "   đổi tên -> $($p.NewName)" -ForegroundColor Cyan }
    if ($p.Anchor) { Write-Host "   mở qua lối tắt $LinkRoot\...$($p.Rest)\$($p.NewName)" -ForegroundColor Cyan }
  }
  foreach ($f in $skipped) { Write-Host "KHÔNG tự sửa được (thư mục quá dài): $f" -ForegroundColor Yellow }
  if (-not $plans) { return }
  if (-not $Auto) {
    Write-Host "`nLưu ý: file trong OneDrive/thư mục chung sẽ đổi tên với cả người dùng chung;"
    Write-Host 'công thức ở file khác đang trỏ tới tên cũ sẽ phải cập nhật. Hãy đóng Excel trước.'
    if ((Read-Host 'Gõ C rồi Enter để sửa, phím khác để thoát') -notmatch '^\s*c\s*$') { Write-Host 'Chưa thay đổi gì.'; return }
  }

  New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $script:Log = "$LogDir\$stamp.csv"
  $ok = @(); $bad = @()
  foreach ($p in $plans) {
    try {
      $dir = $p.Dir
      if ($p.Anchor) { $dir = (Get-Link $p.Anchor) + $p.Rest }
      $new = "$($p.Dir)\$($p.NewName)"
      if ($new -ne $p.File) { Move-Long $p.File $new; Add-Log 'Rename' $p.File $new }
      $open = "$dir\$($p.NewName)"
      if ($open.Length -gt $Limit -or -not (Test-Exists $open)) { throw "Không thấy file tại $open" }
      $ok += $open
    } catch { $bad += "$($p.File) - $_" }
  }
  # Lần tự chạy không tạo gì mới thì im lặng, không ghi thêm báo cáo.
  if ($Auto -and -not (Test-Path -LiteralPath $script:Log)) { return }
  $report = "$LogDir\$stamp-ket-qua.txt"
  $failed = $bad.Count + $skipped.Count
  @("ĐÃ SỬA $($ok.Count) FILE - mở theo đường dẫn sau:") + $ok + '' + "CHƯA SỬA ĐƯỢC: $failed" + $bad + $skipped |
    Set-Content -LiteralPath $report -Encoding UTF8
  Write-Host "`nĐã sửa $($ok.Count) file, chưa sửa được $failed. Xem: $report" -ForegroundColor Green
  if (-not $Quiet) { Start-Process notepad.exe -ArgumentList "`"$report`"" }
}

# Hai lần `npm ci` chạy gần nhau: chỉ một tiến trình được sửa tại một thời điểm.
$mutex = New-Object Threading.Mutex($false, 'Local\SuaDuongDanExcel')
$owned = $false
try {
  try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
  if (-not $owned) { Write-Host 'Một lần quét khác đang chạy, thử lại sau.'; exit 1 }
  Initialize-Native
  if ($Undo) { Invoke-Undo } else { Invoke-Fix }
} finally {
  if ($owned) { $mutex.ReleaseMutex() }
  $mutex.Dispose()
}
