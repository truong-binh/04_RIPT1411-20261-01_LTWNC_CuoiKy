#!/usr/bin/env bash
# Nạp schema + dữ liệu mẫu lên 4 database từ xa (Neon/Supabase/…).
# Bản docker-compose tự nạp qua /docker-entrypoint-initdb.d; bản deploy phải chạy tay.
#
# Cách dùng — đặt 4 biến rồi chạy:
#   export DB_EMPLOYEE="postgres://...neon.tech/db_employee?sslmode=require"
#   export DB_ATTENDANCE="..."
#   export DB_LEAVE="..."
#   export DB_PAYROLL="..."
#   bash scripts/seed-remote.sh
#
# Cần có psql. Script CHẠY ĐƯỢC NHIỀU LẦN: init.sql dùng CREATE TABLE nên lần 2
# sẽ báo "already exists" — muốn làm lại sạch thì xoá database trên Neon rồi tạo lại.
set -u
command -v psql >/dev/null || { echo "Thiếu psql. Cài PostgreSQL client rồi chạy lại."; exit 1; }

load() {           # $1 = tên service, $2 = connection string
  local svc="$1" url="$2" dir="services/$1-service/db"
  [ -z "$url" ] && { echo "BỎ QUA $svc — chưa đặt biến môi trường."; return; }
  echo "===== $svc ====="
  for f in db/prelude.sql "$dir/init.sql" "$dir/seed-fake.sql" "$dir/seed-admin.sql"; do
    [ -f "$f" ] || continue
    printf '  %-45s' "$f"
    if psql "$url" -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null 2>/tmp/seed_err; then
      echo "OK"
    else
      echo "LỖI"; sed 's/^/      /' /tmp/seed_err | head -5
    fi
  done
}

load employee   "${DB_EMPLOYEE:-}"
load attendance "${DB_ATTENDANCE:-}"
load leave      "${DB_LEAVE:-}"
load payroll    "${DB_PAYROLL:-}"

echo
echo "Xong. Kiểm tra nhanh số nhân viên:"
[ -n "${DB_EMPLOYEE:-}" ] && psql "$DB_EMPLOYEE" -t -c "SELECT 'employees = ' || count(*) FROM employees;"
