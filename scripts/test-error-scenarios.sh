#!/usr/bin/env bash
# Thử 2 kịch bản lỗi hạ tầng, ghi mã HTTP + thời gian phản hồi.
# Yêu cầu hệ thống đang chạy (docker compose up). Chạy: bash scripts/test-error-scenarios.sh
set -u
BASE="http://localhost:8080/api"
EMAIL="admin@demo.local"; PASS="admin123"

measure() { # $1 ten, $2 url, $3 token
  local out; out=$(curl -s -o /dev/null -w "%{http_code} %{time_total}" \
    -H "Authorization: Bearer $3" "$2")
  printf "%-40s -> HTTP %s  (%ss)\n" "$1" "${out%% *}" "${out##* }"
}

echo "== Đăng nhập lấy token =="
TOKEN=$(curl -s -X POST "$BASE/auth/login" -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
[ -z "$TOKEN" ] && { echo "Không đăng nhập được — kiểm tra admin/hệ thống."; exit 1; }
echo "OK."

echo; echo "===== KỊCH BẢN 1: TẮT attendance-service ====="
echo "(mong đợi 503/504 nhanh thay vì treo)"
docker compose stop attendance-service >/dev/null 2>&1; sleep 2
measure "matrix khi thiếu attendance" "$BASE/attendance/matrix?month=2026-10" "$TOKEN"
echo "-> bật lại..."; docker compose start attendance-service >/dev/null 2>&1; sleep 6

echo; echo "===== KỊCH BẢN 2: TREO leave-service (pause) ====="
echo "(mong đợi 504 timeout sau ~12s (GATEWAY_TIMEOUT_MS))"
docker compose pause leave-service >/dev/null 2>&1
measure "gọi /hr/leave khi leave treo" "$BASE/hr/leave?year=2026" "$TOKEN"
echo "-> gỡ treo..."; docker compose unpause leave-service >/dev/null 2>&1; sleep 4

echo; echo "===== ĐỐI CHỨNG: bình thường ====="
measure "matrix (bình thường)" "$BASE/attendance/matrix?month=2026-10" "$TOKEN"
measure "/hr/leave (bình thường)" "$BASE/hr/leave?year=2026" "$TOKEN"
echo "Xong."
