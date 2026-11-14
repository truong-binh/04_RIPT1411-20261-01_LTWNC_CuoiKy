# Thử 2 kịch bản lỗi hạ tầng, ghi mã HTTP + thời gian phản hồi.
# Yêu cầu: hệ thống đang chạy (docker compose up) và có tài khoản admin.
# Chạy:  powershell -ExecutionPolicy Bypass -File scripts\test-error-scenarios.ps1

$ErrorActionPreference = "Continue"
$BASE  = "http://localhost:8080/api"
$EMAIL = "admin@demo.local"
$PASS  = "admin123"

function Invoke-Measured($name, $url, $token) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $code = 0
  try {
    $h = @{}; if ($token) { $h["Authorization"] = "Bearer $token" }
    $r = Invoke-WebRequest -Uri $url -Headers $h -Method GET -TimeoutSec 30 -UseBasicParsing
    $code = $r.StatusCode
  } catch {
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode } else { $code = "ERR" }
  }
  $sw.Stop()
  "{0,-40} -> HTTP {1}  ({2:N2}s)" -f $name, $code, ($sw.Elapsed.TotalSeconds)
}

Write-Host "== Đăng nhập lấy token ==" -ForegroundColor Cyan
try {
  $login = Invoke-RestMethod -Uri "$BASE/auth/login" -Method POST -ContentType "application/json" `
    -Body (@{ email = $EMAIL; password = $PASS } | ConvertTo-Json)
  $TOKEN = $login.access_token
  Write-Host "OK, có token." -ForegroundColor Green
} catch {
  Write-Host "Không đăng nhập được — kiểm tra tài khoản admin / hệ thống đã chạy chưa." -ForegroundColor Red
  exit 1
}

Write-Host "`n===== KỊCH BẢN 1: TẮT attendance-service =====" -ForegroundColor Yellow
Write-Host "(mong đợi: gateway trả 503/504 NHANH thay vì treo)"
docker compose stop attendance-service | Out-Null
Start-Sleep -Seconds 2
Invoke-Measured "payroll khi thiếu attendance" "$BASE/attendance/matrix?month=2026-10" $TOKEN
Write-Host "-> bật lại attendance-service..."
docker compose start attendance-service | Out-Null
Start-Sleep -Seconds 6

Write-Host "`n===== KỊCH BẢN 2: TREO leave-service (pause) =====" -ForegroundColor Yellow
Write-Host "(mong đợi: gateway timeout -> 504 sau ~12s (GATEWAY_TIMEOUT_MS) thay vì chờ vô hạn)"
docker compose pause leave-service | Out-Null
Invoke-Measured "gọi /hr/leave khi leave treo" "$BASE/hr/leave?year=2026" $TOKEN
Write-Host "-> gỡ treo leave-service..."
docker compose unpause leave-service | Out-Null

Write-Host "`n===== ĐỐI CHỨNG: mọi service bình thường =====" -ForegroundColor Green
Start-Sleep -Seconds 4
Invoke-Measured "matrix (bình thường)" "$BASE/attendance/matrix?month=2026-10" $TOKEN
Invoke-Measured "/hr/leave (bình thường)" "$BASE/hr/leave?year=2026" $TOKEN
Write-Host "`nXong." -ForegroundColor Cyan
