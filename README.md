# HCNS Microservices

Hệ thống Quản lý Nhân sự – Chấm công – Nghỉ phép – Tính lương (Demo HCNS),
tách từ monolith (1 backend + 1 Postgres) thành **kiến trúc microservices**:
API Gateway + 4 service nghiệp vụ độc lập, mỗi service một Postgres riêng, đóng gói Docker.

## Chạy toàn hệ thống (1 lệnh)

```bash
docker compose up --build
```

Chờ các service `healthy` (lần đầu build ~1–3 phút), rồi mở:

- **Web (React):** http://localhost:5173
- **API Gateway:** http://localhost:8080/api  (health: http://localhost:8080/api/health)

Đăng nhập demo: **admin@demo.local / admin123**

Tắt: `docker compose down` (thêm `-v` để xoá luôn dữ liệu DB).

## Kiến trúc

```
Web (React)  ──►  API Gateway (8080)  ──►  employee-service   (4001) ──► db_employee
                   JWT, định tuyến,        attendance-service (4002) ──► db_attendance
                   timeout, breaker        leave-service      (4003) ──► db_leave
                                           payroll-service    (4004) ──► db_payroll
```

| Thành phần | Cổng | DB riêng | Trách nhiệm |
|---|---|---|---|
| **api-gateway** | 8080 | – | Điểm vào duy nhất; xác thực JWT; định tuyến; timeout + circuit breaker; phân biệt 503/504 |
| **employee-service** | 4001 | db_employee | Hồ sơ NV, hợp đồng, phòng ban, tài khoản, **đăng nhập (phát JWT)**, file |
| **attendance-service** | 4002 | db_attendance | Chấm công, đồng bộ máy, bảng công, nghỉ lễ, cấu hình giờ |
| **leave-service** | 4003 | db_leave | Quỹ phép, đơn nghỉ, phê duyệt, webhook Lark |
| **payroll-service** | 4004 | db_payroll | Tính lương, bảng lương, điều chỉnh, KPI, dashboard |

Dữ liệu các service chỉ trao đổi qua **HTTP nội bộ** (`/internal/*`), không truy vấn chéo DB.
Chi tiết hợp đồng: [`docs/INTERNAL-API.md`](docs/INTERNAL-API.md).

## Quy tắc nghiệp vụ

Các quy tắc dưới đây được kiểm tra **ở phía server**; vi phạm trả **4xx kèm thông báo tiếng Việt**
theo định dạng lỗi thống nhất `{ "error": "..." }` (xem `src/lib/errorHandler.js` của mỗi service).

### 1. Hồ sơ nhân viên & tài khoản — employee-service

- **Mã nhân viên là duy nhất.** Tạo trùng mã → `400 "Mã nhân viên đã tồn tại"`.
- **Đổi mã sang mã đã tồn tại thì không ghi đè:** giao dịch `ROLLBACK` và báo *"đã tồn tại (cần gộp)"*,
  tránh làm mất hồ sơ của nhân viên cũ.
- **Tài khoản đăng nhập:** email là duy nhất, mật khẩu tối thiểu **6 ký tự**, vai trò phải thuộc danh
  sách hợp lệ — vi phạm trả `400`.
- **Chỉ `admin`** được tạo/sửa/xoá tài khoản → `403` (`src/lib/auth.js: requireAdmin`).
- **File đính kèm tối đa 20MB** → `400`.

Mã nguồn: `src/services/employee.service.js`, `src/services/auth.service.js`, `src/services/file.service.js`.

### 2. Chấm công — attendance-service

- Mỗi ngày công ghi bằng **mã công**: `X` đi làm · `P` phép năm · `KL` nghỉ không lương ·
  `CT` công tác · `L` nghỉ lễ · `NB` nghỉ nợ · `LB` làm bù.
- Hậu tố `/2` nghĩa là **nửa buổi (0,5 công)**; ghép hai nửa buổi bằng dấu `+`.
  Ví dụ `P/2+X/2` = nửa ngày phép + nửa ngày làm = **1 công**.
- **Công được tính lương:** `paid = X + P + CT + L + NB`. Trong đó:
  - `KL` (nghỉ không lương) **không** tính lương;
  - `LB` (làm bù) **không** tính lương vì đã trả ở `NB`, nhưng **vẫn** được phụ cấp và ăn ca.
- Mọi thay đổi bảng công đều ghi lại để `payroll-service` lấy qua `GET /internal/records`.

Mã nguồn: `src/services/attendanceCredit.js`, `src/services/timesheet.service.js`.

### 3. Quỹ phép năm — leave-service

- Công thức: **`remaining = entitled + adjusted − used`**, với `entitled` mặc định **12 ngày/năm**.
- **Tích luỹ phép:** nhân viên chính thức được **+1 ngày/tháng**, tối đa **12 ngày/năm**;
  `adjusted` là phần điều chỉnh tay của HR và luôn được giữ nguyên khi tích luỹ lại.
- `used` **không lưu trong db_leave** mà lấy từ attendance-service qua
  `GET /internal/leave-usage` (quy đổi `P` = 1 ngày, `P/2` = 0,5 ngày).
  Bảng công là **nguồn sự thật duy nhất** về số phép đã dùng — tránh hai service ghi lệch nhau.
- Phiếu nghỉ duyệt trên Lark chỉ được ghi nhận khi attendance-service xác nhận đã ghi bảng công;
  nếu attendance lỗi thì phiếu **không** bị đánh dấu đã xử lý để lần đồng bộ sau tự thử lại.

Mã nguồn: `src/services/leave.service.js`, `src/services/approval.service.js`.

### 4. Kỳ lương — payroll-service

- **Chốt bảng lương (`POST /payroll/compute`) bị từ chối khi tháng đó chưa có dữ liệu chấm công** →
  `400 "Chưa có dữ liệu chấm công tháng … — hãy chấm công trước khi tính lương"`.
  Riêng `GET /payroll/preview` vẫn xem trước được vì chỉ tính nháp, không ghi dữ liệu.
- **Vòng đời kỳ lương:** `draft → submitted → reviewed → approved`.
  Trả lại (`reject`) và mở khoá kỳ đã duyệt (`unlock`) đều đưa về `draft` và **bắt buộc ghi lý do**.
- **Phân quyền theo từng bước:** `preparer` gửi duyệt · `reviewer` kiểm tra · `approver` duyệt
  (`admin` làm được mọi bước). Gọi sai vai trò → `403`.
- Chuyển trạng thái **sai thứ tự** → `400` (ví dụ duyệt một kỳ còn ở `draft`).
  Kỳ đã `reviewed` thì `reviewer` không tự trả lại được — phải do `approver`.
- Gửi duyệt khi **chưa chốt bảng lương** tháng đó → `400`.
- Mọi lần chuyển trạng thái đều ghi `payroll_period_logs` (ai, thao tác, lý do, lúc nào).

Mã nguồn: `src/services/payrollConfig.service.js`, `src/services/payroll.service.js`.

## Độ tin cậy & xử lý lỗi

- Mọi lời gọi liên service có **timeout** (`SVC_TIMEOUT_MS=3000`) và **retry** có backoff (`SVC_RETRIES=2`).
- Phân biệt **lỗi nghiệp vụ 4xx** (không retry) với **lỗi hạ tầng 503/504** (retry / báo rõ).
- Mỗi service có `GET /health` (kiểm tra kết nối DB); Gateway có `GET /api/health` tổng hợp.
- Gateway có **circuit breaker** đơn giản: service lỗi liên tục sẽ bị ngắt tạm, trả 503 ngay.
- Địa chỉ service lấy từ **biến môi trường** (không hard-code).

## Kiểm thử

- **Postman:** import `postman/HCNS-Microservices.postman_collection.json` (14 request: thành công + lỗi 401/404/409). Chạy "2. Đăng nhập" trước để lấy token.
- **Kịch bản lỗi hạ tầng:**
  - Windows: `powershell -ExecutionPolicy Bypass -File scripts\test-error-scenarios.ps1`
  - Bash: `bash scripts/test-error-scenarios.sh`
  - Tự động: tắt attendance-service → gọi API → quan sát 503/504 nhanh; treo leave-service → quan sát 504 timeout; rồi so với lúc bình thường.
  - **Số liệu đo thực tế:** [`docs/ket-qua-kich-ban-loi.md`](docs/ket-qua-kich-ban-loi.md) — tắt service → `503` sau 2,6s; treo service → `504` sau 12,0s; đối chứng bình thường `200` trong 0,02–0,21s.

## Cấu trúc thư mục

```
hcn-micro/
├─ docker-compose.yml          # 4 Postgres + 4 service + gateway + web
├─ gateway/                     # API Gateway (Express + http-proxy-middleware)
├─ services/
│  ├─ employee-service/         #   src/ (lib, routes, services, controllers) + db/init.sql
│  ├─ attendance-service/
│  ├─ leave-service/
│  └─ payroll-service/
├─ web/                         # React (Vite) + nginx
├─ postman/                     # bộ test API
├─ scripts/                     # kịch bản lỗi
└─ docs/INTERNAL-API.md         # hợp đồng API nội bộ
```

Mỗi service có thư viện dùng chung `src/lib/`: `db.js` (pg), `http.js` (gọi liên service),
`auth.js` (JWT), `errorHandler.js`, `createApp.js`.

## Dữ liệu

Mỗi DB tự nạp theo thứ tự khi chạy lần đầu:
- `db/init.sql` — **chỉ schema** (CREATE TABLE/constraint/trigger), đã gỡ dữ liệu thật của công ty.
- `db/seed-fake.sql` — **dữ liệu FAKE** để demo (18 nhân viên mẫu, 6 phòng ban, bảng công/lương giả).
- `seed-admin.sql` (riêng employee) — tài khoản admin demo.

> Toàn bộ dữ liệu là **giả lập**, không chứa thông tin thật của bất kỳ cá nhân/công ty nào.

## Nhóm thực hiện

| Thành viên | GitHub | Phụ trách |
| --- | --- | --- |
| Nguyễn Quốc Việt | [@convitkeusao](https://github.com/convitkeusao) | API Gateway, giao diện web, tích hợp hệ thống |
| Trương Ái Bình | [@truong-binh](https://github.com/truong-binh) | Service `employee` |
| Dương Tuấn Kiệt | [@kietduong09](https://github.com/kietduong09) | Service `attendance` |
| Cao Đắc Duy | [@caodacduy](https://github.com/caodacduy) | Service `leave` |
| Đoàn Ngọc Thắng | [@kophaiezio](https://github.com/kophaiezio) | Service `payroll` |
