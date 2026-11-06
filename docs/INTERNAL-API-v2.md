# Hợp đồng API nội bộ — BỔ SUNG v2 (gỡ hết TODO/501)

Bổ sung cho `INTERNAL-API.md`. Mục tiêu: thêm các endpoint `/internal` còn thiếu + nối lại
các chỗ đang `// TODO cross-service` / ném 501. Shape dưới đây là CHUẨN — caller và callee phải khớp.

## employee-service — THÊM expose `/internal`
- `PATCH /internal/employees/:code` — body gồm 1 hoặc nhiều: `{ enroll_id?, avatar_url?, lark_user_id? }`
  → cập nhật đúng các cột đó trên `employees`. Với `enroll_id`: nếu mã máy đã thuộc NV khác thì
  **gỡ ở NV cũ trước** rồi gán (giống `deviceMatch.saveMatches` của monolith). Trả `{ ok:true, employee }`.
- `GET /internal/employees/:code/contracts` → mảng `employee_contracts` của NV (cho attendance check HĐ hết hạn).

## attendance-service — THÊM expose `/internal`
Thân xử lý đã có sẵn trong `attendanceSync.service.js` (applyCorrection / removeCorrection /
revertRecordDate) — chỉ cần bọc thành endpoint:
- `POST /internal/apply-correction` body `{ employee_code, fix }` → `attendanceSync.applyCorrection(employee_code, fix)`; trả kết quả.
- `POST /internal/remove-correction` body `{ employee_code, date }` → `removeCorrection(...)`.
- `POST /internal/revert-record` body `{ employee_code, date }` → `revertRecordDate(...)`.
- `GET /internal/daily-status?employee_code=&date=` → `{ status }` đọc từ `attendance_daily.status` (null nếu không có).

## payroll-service — THÊM expose `/internal`
- `POST /internal/salary-changes` body = payload của `employee.service.logChange` (vd `{ employee_code, field, old_value, new_value, changed_by, ... }` — theo đúng cột bảng `salary_changes`) → insert 1 dòng vào `salary_changes`. Trả `{ ok:true }`.
- `GET /internal/salary-records?employee_code=` (tùy chọn `&month=`) → mảng `salary_records` của NV đó (cho hồ sơ NV + import so cơ cấu).

## NỐI LẠI CÁC CALLER (thay 501/TODO bằng gọi http)
- **attendance-service**:
  - `deviceMatch.saveMatches` → `http.patch?`/`http.put('employee','/internal/employees/'+code, {enroll_id})`. (Dùng `http.call('employee', path, {method:'PATCH', body})` nếu lib chưa có `patch`.)
  - `lark.service` (syncMappingFromBitable/resolveUserIds/syncAvatars) → ghi `lark_user_id`/`avatar_url` qua `PATCH /internal/employees/:code`.
  - `attendanceSync.autoFill*` check HĐ hết hạn → `GET /internal/employees/:code/contracts` (hoặc bỏ qua nếu không có HĐ).
- **leave-service**:
  - `approval.service.applyCorrection` → `http.post('attendance','/internal/apply-correction',{employee_code,fix})`.
  - `removeCorrection` → `/internal/remove-correction`; `revertRecordDate` → `/internal/revert-record`; `attendanceDailyStatus` → `GET /internal/daily-status`.
  - `lark.service` ghi employees → `PATCH /internal/employees/:code` (employee-service).
- **employee-service**:
  - `employee.service.logChange` → `http.post('payroll','/internal/salary-changes', payload)` (bọc try/catch, lỗi không chặn luồng chính).
  - `getByCode` các khối lương → `GET /internal/salary-records?employee_code=`; (giữ [] cho attendance nếu không cần).
  - `employeeImport` so cơ cấu lương gần nhất → `GET /internal/salary-records?employee_code=`.

## Lưu ý lib
`src/lib/http.js` hiện có `get/post/put/del/call`. Nếu cần PATCH: dùng `http.call(service, path, {method:'PATCH', body})`.
Mọi caller bọc try/catch để lỗi phụ (Lark/avatar/log) KHÔNG làm hỏng luồng chính.

## OpenAPI (BẮT BUỘC)
Mỗi service tạo `openapi.yaml` (OpenAPI 3.0) ở thư mục gốc service, mô tả các route NGHIỆP VỤ (public, không cần liệt kê /internal):
- Thông tin server trỏ qua Gateway: `http://localhost:8080/api`.
- Liệt kê path + method + mô tả + response code (gồm ví dụ 4xx nghiệp vụ: 401, 404, 409/422).
- Có securityScheme bearer JWT.
