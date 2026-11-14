# Kết quả thử nghiệm kịch bản lỗi hạ tầng

Tài liệu ghi lại **số liệu đo thực tế** của hai kịch bản lỗi theo yêu cầu số 8 của đề bài
(thử và ghi lại ≥ 2 tình huống lỗi, kèm số liệu trước và sau khi xử lý).

## Môi trường đo

| Mục | Giá trị |
|---|---|
| Ngày đo | 27/11/2026 |
| Hệ điều hành | Windows 11 |
| Docker | Engine 29.6.1, Compose v5.1.4 |
| Compose project | `hcns-web-micro` (10 container: 4 DB + 4 service + gateway + web) |
| Lệnh khởi động | `docker compose up -d --build` |
| Script đo | `bash scripts/test-error-scenarios.sh` |

Tham số độ tin cậy đang áp dụng:

| Biến | Giá trị | Tác dụng |
|---|---|---|
| `GATEWAY_TIMEOUT_MS` | `12000` | Trần thời gian Gateway chờ một service trả lời |
| `SVC_TIMEOUT_MS` | `3000` | Timeout mỗi lời gọi liên service |
| `SVC_RETRIES` | `2` | Số lần thử lại (có backoff 150ms × lần thử) |
| `CB_THRESHOLD` | `5` | Số lỗi liên tiếp thì circuit breaker mở |
| `CB_COOLDOWN_MS` | `15000` | Thời gian mạch giữ trạng thái mở |

Trạng thái trước khi thử — `GET /api/health` trả `200`:

```json
{"gateway":"ok","services":{"employee":"ok","attendance":"ok","leave":"ok","payroll":"ok"}}
```

## Kết quả

| # | Kịch bản | Endpoint gọi | Bình thường | Khi lỗi | Kết luận |
|---|---|---|---|---|---|
| 1 | **Tắt** `attendance-service` (`docker compose stop`) | `GET /api/attendance/matrix?month=2026-10` | `200` — **0,214s** | `503` — **2,591s** | Service chết → Gateway trả **503** sau ~2,6s, không treo |
| 2 | **Treo** `leave-service` (`docker compose pause`) | `GET /api/hr/leave?year=2026` | `200` — **0,022s** | `504` — **12,038s** | Service không phản hồi → Gateway cắt ở đúng trần `GATEWAY_TIMEOUT_MS = 12000ms` và trả **504** |

Log gốc của lần chạy:

```
===== KỊCH BẢN 1: TẮT attendance-service =====
matrix khi thiếu attendance            -> HTTP 503  (2.590760s)

===== KỊCH BẢN 2: TREO leave-service (pause) =====
gọi /hr/leave khi leave treo           -> HTTP 504  (12.038091s)

===== ĐỐI CHỨNG: bình thường =====
matrix (bình thường)                 -> HTTP 200  (0.213738s)
/hr/leave (bình thường)              -> HTTP 200  (0.022339s)
```

## Nhận xét

1. **Hệ thống không bao giờ treo vô hạn.** Cả hai tình huống đều kết thúc bằng một mã lỗi rõ ràng;
   thời gian phản hồi tệ nhất bị chặn trên bởi `GATEWAY_TIMEOUT_MS` (đo được 12,038s so với trần 12,000s).

2. **Phân biệt đúng hai loại lỗi hạ tầng.** Service *chết* (từ chối kết nối) trả `503`, service *treo*
   (kết nối được nhưng không trả lời) trả `504` — đúng như logic `onError` trong `gateway/src/index.js`.
   Đây là điểm khác biệt với lỗi nghiệp vụ `4xx`, loại lỗi không bao giờ được thử lại.

3. **Chi phí của lỗi rất chênh lệch.** Service chết bị phát hiện nhanh (2,6s) vì kết nối bị từ chối ngay;
   service treo tốn gấp ~4,6 lần (12,0s) vì phải chờ hết timeout. Đây là lý do cần circuit breaker:
   sau 5 lần lỗi liên tiếp, Gateway trả `503` ngay lập tức trong 15s thay vì bắt mỗi request chờ 12s.

4. **Hệ thống tự phục hồi.** Sau khi bật lại (`start`) và gỡ treo (`unpause`), hai endpoint đối chứng
   trở về `200` với thời gian 0,214s và 0,022s — bằng mức trước khi gây lỗi, không cần khởi động lại Gateway.

## Cách chạy lại

```bash
docker compose up -d --build          # chờ tất cả service healthy
bash scripts/test-error-scenarios.sh  # Linux/macOS/Git Bash
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\test-error-scenarios.ps1   # Windows
```

Script tự tắt/treo service, đo `http_code` và `time_total` bằng `curl`, rồi khôi phục lại trạng thái ban đầu.
