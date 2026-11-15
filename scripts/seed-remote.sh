#!/usr/bin/env bash
# Nạp schema + dữ liệu mẫu lên 4 database từ xa (Neon/Supabase/…).
# Bản docker-compose tự nạp qua /docker-entrypoint-initdb.d; bản deploy phải chạy tay.
#
# Cách dùng — đặt 4 biến rồi chạy:
#   export DB_EMPLOYEE="postgresql://...neon.tech/db_employee?sslmode=require"
#   export DB_ATTENDANCE="..."
#   export DB_LEAVE="..."
#   export DB_PAYROLL="..."
#   bash scripts/seed-remote.sh
#
# Không cần cài psql: nếu máy không có, script tự chạy psql trong Docker
# (image postgres:17-alpine), truyền file SQL qua stdin nên không phải mount ổ đĩa.
#
# Chạy lại lần 2 sẽ báo "already exists" vì init.sql dùng CREATE TABLE.
# Muốn làm lại sạch: xoá database trên Neon rồi tạo lại.
set -u

if command -v psql >/dev/null 2>&1; then
  run_sql() { local u="$1"; shift; psql "$u" -v ON_ERROR_STOP=1 -q "$@"; }
  echo "Dùng psql cài sẵn trên máy."
elif command -v docker >/dev/null 2>&1; then
  run_sql() { local u="$1"; shift; docker run --rm -i postgres:17-alpine psql "$u" -v ON_ERROR_STOP=1 -q "$@"; }
  echo "Không có psql — dùng psql trong Docker (postgres:17-alpine)."
else
  echo "Cần psql hoặc Docker. Cài một trong hai rồi chạy lại."; exit 1
fi

fail=0
load() {           # $1 = tên service, $2 = connection string
  local svc="$1" url="$2" dir="services/$1-service/db"
  if [ -z "$url" ]; then echo "BỎ QUA $svc — chưa đặt biến môi trường."; return; fi
  echo
  echo "===== $svc ====="
  # Thứ tự bắt buộc: prelude (hàm trigger) -> init (schema) -> seed-fake -> seed-demo -> seed-demo2 -> seed-admin
  for f in db/prelude.sql "$dir/init.sql" "$dir/seed-fake.sql" "$dir/seed-demo.sql" "$dir/seed-demo2.sql" "$dir/seed-admin.sql"; do
    [ -f "$f" ] || continue
    printf '  %-46s' "$f"
    if run_sql "$url" < "$f" >/dev/null 2>/tmp/seed_err; then
      echo "OK"
    else
      echo "LỖI"; fail=1; sed 's/^/      /' /tmp/seed_err | head -6
    fi
  done
}

load employee   "${DB_EMPLOYEE:-}"
load attendance "${DB_ATTENDANCE:-}"
load leave      "${DB_LEAVE:-}"
load payroll    "${DB_PAYROLL:-}"

echo
echo "===== Kiểm tra sau khi nạp ====="
check() { [ -n "$2" ] && { printf '  %-12s' "$1"; echo "SELECT '$3 = ' || count(*) FROM $3;" | run_sql "$2" -t 2>/dev/null | tr -d ' \r' | head -1; }; }
check employee   "${DB_EMPLOYEE:-}"   employees
check attendance "${DB_ATTENDANCE:-}" attendance_records
check leave      "${DB_LEAVE:-}"      leave_balances
check payroll    "${DB_PAYROLL:-}"    salary_records
echo
[ "$fail" = "0" ] && echo "Hoàn tất, không có lỗi." || echo "CÓ LỖI ở trên — đọc kỹ thông báo trước khi deploy."
