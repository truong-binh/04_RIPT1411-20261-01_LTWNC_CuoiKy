# Hợp đồng API nội bộ giữa các service (HCNS Microservices)

Mỗi service có DB Postgres riêng. Khi cần dữ liệu của domain khác, **gọi HTTP nội bộ**
(qua `src/lib/http.js`) tới service sở hữu dữ liệu — KHÔNG truy vấn chéo DB.

- Các endpoint `/internal/*` chạy trên mạng docker nội bộ, **không yêu cầu JWT**.
- Địa chỉ service lấy từ biến môi trường: `EMPLOYEE_URL`, `ATTENDANCE_URL`, `LEAVE_URL`, `PAYROLL_URL`.
- `http.get/post/put/del(service, path, body?, opts?)` tự timeout + retry, ném lỗi 4xx (nghiệp vụ) ngay,
  5xx/timeout thì retry rồi ném 503/504 (hạ tầng).

## Cổng & domain
| Service | Port | DB | Sở hữu bảng |
|---|---|---|---|
| employee-service | 4001 | db_employee | employees, employee_contracts, departments, employee_files, employee_imports, app_users, employees_dept_backup |
| attendance-service | 4002 | db_attendance | attendance_daily, attendance_records, attendance_summary, device_sync_state, app_settings |
| leave-service | 4003 | db_leave | leave_balances, approvals |
| payroll-service | 4004 | db_payroll | salary_records, salary_grades, salary_changes, contractor_salaries, payroll_periods, payroll_inputs, payroll_adjustments, payroll_period_logs, payroll_policies, arrears_details, ebitda_bonuses, kpi_details, kpi_imports |

## employee-service — expose `/internal`
- `GET /internal/employees?status=active` → `[{ ...mọi cột của employees }]` (đủ: employee_code, full_name, department, company, employee_type, status, enroll_id, resignation_date, auto_attendance, probation_end_date, join_date, contract_start_date, contract_type, lark_user_id, position, avatar_url, ...). Bỏ `status` để lấy tất cả.
- `GET /internal/employees/:code` → 1 object employees (hoặc 404).
- `GET /internal/departments` → `[{ id, name, kpi_group, active, attendance_input }]`.

## attendance-service — expose `/internal`
- `GET /internal/records?month=YYYY-MM` (tùy chọn `&employee_code=`) → `[{ employee_code, month, days, diff_adjust }]` (days = jsonb mã công theo ngày).
- `GET /internal/leave-usage?year=YYYY` → `[{ employee_code, used_days }]` (tổng P=1, P/2=0.5 trên mọi tháng của năm).
- `GET /internal/diff?month=YYYY-MM` → `[{ employee_code, diff_minutes }]` (tổng diff_minutes trong tháng, bỏ ngày nghỉ, + diff_adjust).
- `POST /internal/apply-leave` body `{ employee_code, dates:[...], code }` → ghi mã nghỉ (P, P/2, KL...) vào attendance_records, có đọc attendance_daily để ghép nửa buổi. Trả `{ months, days }`. (Chính là `leave.service.applyLeaveDates` của monolith — chỉ đụng bảng attendance nên đặt ở đây.)

## leave-service — expose `/internal`
- `GET /internal/balances?year=YYYY` → `[{ employee_code, entitled, adjusted, used, remaining }]` (cho payroll nếu cần).

## payroll-service — expose `/internal`
- (không bắt buộc)

## Ai gọi ai
- attendance → employee: `/internal/employees`, `/internal/departments` (thay cho JOIN employees/departments).
- leave → employee: `/internal/employees`; leave → attendance: `POST /internal/apply-leave`, `GET /internal/leave-usage`.
- payroll → employee: `/internal/employees`, `/internal/departments`; payroll → attendance: `/internal/records`, `/internal/diff`; payroll → leave: `/internal/balances`.
- dashboard (trong payroll) → employee: `/internal/employees`.

## Định tuyến tại API Gateway (prefix `/api`)
| Đường dẫn | Service |
|---|---|
| `/api/auth/*` (public) | employee |
| `/api/webhooks/*` (public, token) | leave |
| `/api/employees/*`, `/api/files/*` | employee |
| `/api/settings/departments*` | employee |
| `/api/settings/*` (attendance, holidays, company-legal) | attendance |
| `/api/attendance/*`, `/api/device/*` | attendance |
| `/api/hr/leave*`, `/api/hr/approvals` | leave |
| `/api/hr/*` (changes, arrears, ebitda, grades, kpi-details, contractor-salaries) | payroll |
| `/api/payroll/*`, `/api/salaries/*` | payroll |
| `/api/dashboard/*` | payroll |
