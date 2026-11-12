# Ghi chú chuyển đổi Monolith → Microservices

Tách monolith Demo HCNS (1 backend Express + 1 Postgres) thành 4 service + API Gateway,
mỗi service một Postgres riêng. Logic nghiệp vụ và công thức lương được giữ nguyên;
các truy vấn JOIN chéo domain được thay bằng gọi HTTP nội bộ (`/internal/*`).

## Những gì đã làm
- **4 DB riêng**: schema tách từ Postgres theo nhóm bảng (đã gỡ 7 khóa ngoại trỏ sang DB khác, đều
  trỏ `employees`); dữ liệu là **FAKE/giả lập** (xem `seed-fake.sql`), không chứa thông tin thật.
- **employee-service**: hồ sơ NV, hợp đồng, phòng ban, tài khoản + **đăng nhập phát JWT**, file.
- **attendance-service**: chấm công, đồng bộ máy, bảng công, nghỉ lễ, cấu hình giờ; giữ `applyLeaveDates` (ghi mã nghỉ vào công) làm `/internal/apply-leave`.
- **leave-service**: quỹ phép, đơn nghỉ, phê duyệt, webhook Lark.
- **payroll-service**: tính lương (công thức **copy nguyên văn**), bảng lương, điều chỉnh, KPI, dashboard.
- **gateway**: JWT tập trung, định tuyến theo prefix, timeout + circuit breaker, phân biệt 503/504.

## Luồng cross-service chính (đã chạy)
- attendance.matrix/list → gọi employee `/internal/employees` + `/internal/departments`, gộp ở JS.
- leave.list → lấy "đã dùng phép" từ attendance `/internal/leave-usage` + roster từ employee.
- leave duyệt đơn → attendance `/internal/apply-leave` ghi mã P vào bảng công.
- payroll.preview/salary/dashboard → employee + attendance (`/internal/records`, `/internal/diff`) + leave.

## Endpoint `/internal` bổ sung (v2) — đã nối, các luồng phụ nay chạy được
Xem `INTERNAL-API-v2.md`. Đã thêm & nối:
- employee: `PATCH /internal/employees/:code` (enroll_id/avatar/lark_user_id), `GET /internal/employees/:code/contracts`.
- attendance: `POST /internal/apply-correction | remove-correction | revert-record`, `GET /internal/daily-status`.
- payroll: `POST /internal/salary-changes`, `GET /internal/salary-records`.

Nhờ đó các tính năng từng là TODO/501 đã hoạt động: ghép máy chấm công (ghi enroll_id), đồng bộ
avatar/lark_user_id, thu hồi/điều chỉnh phiếu Lark (bù/đảo công), lịch sử thay đổi lương, hồ sơ NV
hiển thị cơ cấu lương, import so cơ cấu. Đã test cả READ lẫn WRITE của các endpoint này (200 ok).

## Hạn chế còn lại (phần "Hạn chế" cho báo cáo)
Chỉ còn vài điểm đụng tới bài toán phân tán sâu hoặc tạo bản ghi chéo-domain:

1. **Tạo mới NV hàng loạt từ Lark Bitable** (`lark.syncMappingFromBitable`): tạo *hồ sơ NV mới* ở
   employee-service — cần endpoint CREATE nội bộ (hiện chỉ có PATCH cập nhật). Còn ném 501.
2. **Đổi mã NV lan sang các DB khác** (`renameEmployeeCode`): mã NV còn nằm ở DB attendance/leave/payroll;
   cần cơ chế sự kiện/hàng đợi để lan đổi. Hiện chỉ đổi trong DB employee.
3. **Ghi cơ cấu lương khi import hồ sơ**: đọc cơ cấu (salary-records) đã nối; phần *ghi* cơ cấu lương
   nền thuộc payroll chưa có endpoint write.
4. **payroll `/internal/diff`** cộng cả `diff_adjust` (theo logic canonical của attendance) — có thể lệch
   rất nhỏ so với path `preview` cũ nếu tháng có điều chỉnh tay.

## Hướng hoàn thiện
Thêm **hàng đợi thông điệp** (RabbitMQ) cho sự kiện "đổi mã NV"/"tạo NV" lan giữa các DB (điểm cộng BTL),
endpoint create/salary-structure-write còn thiếu, và CI/CD + giám sát tập trung.
