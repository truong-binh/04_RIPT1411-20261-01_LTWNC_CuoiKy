-- ===========================================================================
-- Phần 2 của dữ liệu DEMO cho attendance-service: lấp đầy các bảng còn trống.
-- Nạp SAU seed-demo.sql.
--
-- Bình thường 3 bảng này do việc ĐỒNG BỘ MÁY CHẤM CÔNG sinh ra (attendance_daily
-- = giờ quẹt từng ngày, device_sync_state = mốc đồng bộ, attendance_summary =
-- tổng hợp tháng). Không có máy thật nên nạp sẵn để màn hình có dữ liệu.
-- Chạy lại nhiều lần được.
-- ===========================================================================

-- --- Giờ quẹt từng ngày (màn hình Chấm công: click ô để xem/sửa giờ) -----
-- Sinh cho 6 nhân viên đầu, mọi ngày làm việc (trừ Chủ nhật) của tháng 10 và 11/2026,
-- chỉ ở những ngày mã công là đi làm (X hoặc X/2) — ngày nghỉ phép/không lương
-- thì không có giờ quẹt, đúng như thực tế.
DELETE FROM attendance_daily WHERE note = '[demo]';

INSERT INTO attendance_daily
  (employee_code, work_date, check_in, check_out, worked_minutes, diff_minutes, late, status, source, note, punches, lark_pushed)
SELECT
  r.employee_code,
  d::date,
  ci,
  co,
  EXTRACT(EPOCH FROM (co - ci))::int / 60 - 60            AS worked_minutes,  -- trừ 60 phút nghỉ trưa
  (EXTRACT(EPOCH FROM (co - ci))::int / 60 - 60) - 480    AS diff_minutes,    -- so với 8 tiếng
  ci > TIME '08:15'                                       AS late,
  r.days ->> to_char(d, 'YYYY-MM-DD')                     AS status,
  'device'                                                AS source,
  '[demo]'                                                AS note,
  to_jsonb(ARRAY[to_char(d, 'YYYY-MM-DD') || ' ' || to_char(ci, 'HH24:MI'),
                 to_char(d, 'YYYY-MM-DD') || ' ' || to_char(co, 'HH24:MI')]) AS punches,
  false
FROM attendance_records r
CROSS JOIN LATERAL generate_series(
    (r.month || '-01')::date,
    ((r.month || '-01')::date + INTERVAL '1 month - 1 day')::date,
    INTERVAL '1 day') AS d
CROSS JOIN LATERAL (
  SELECT
    -- giờ vào/ra lệch nhẹ theo mã nhân viên + ngày để dữ liệu không đều tăm tắp
    (TIME '08:00' + make_interval(mins => ((('x' || md5(r.employee_code || d::text))::bit(16)::int) % 35)))  AS ci,
    (TIME '17:30' + make_interval(mins => ((('x' || md5(d::text || r.employee_code))::bit(16)::int) % 50)))  AS co
) AS t
WHERE EXTRACT(dow FROM d) <> 0
  AND r.employee_code IN ('NV001','NV002','NV003','NV004','NV005','NV006')
  AND (r.days ->> to_char(d, 'YYYY-MM-DD')) IN ('X', 'X/2');

-- --- Mốc đồng bộ máy chấm công (màn hình Thiết bị) -----------------------
DELETE FROM device_sync_state WHERE device_sn LIKE 'DEMO-%';
INSERT INTO device_sync_state (device_sn, last_log_time, last_synced_at, total_synced) VALUES
  ('DEMO-ZK-VP1', '2026-11-30 18:12+07', '2026-11-30 23:05+07', 1486),
  ('DEMO-ZK-KHO', '2026-11-30 17:48+07', '2026-11-30 23:05+07',  742);

-- --- Tổng hợp công theo tháng -------------------------------------------
-- Tính thẳng từ attendance_records để số liệu khớp với bảng công, không bịa.
DELETE FROM attendance_summary;
INSERT INTO attendance_summary
  (employee_code, month, total_work_days, total_leave_days, unpaid_leave_days, late_days, meal_days, total_paid_days)
SELECT
  r.employee_code,
  r.month,
  SUM(CASE WHEN v = 'X' THEN 1 WHEN v = 'X/2' THEN 0.5 WHEN v = 'P/2+X/2' THEN 0.5 ELSE 0 END),
  SUM(CASE WHEN v = 'P' THEN 1 WHEN v IN ('P/2', 'P/2+X/2') THEN 0.5 ELSE 0 END),
  SUM(CASE WHEN v = 'KL' THEN 1 WHEN v = 'KL/2' THEN 0.5 ELSE 0 END),
  0,
  SUM(CASE WHEN v IN ('X', 'CT', 'LB') THEN 1 WHEN v IN ('X/2', 'P/2+X/2') THEN 0.5 ELSE 0 END),
  SUM(CASE WHEN v IN ('X', 'P', 'CT', 'L', 'NB') THEN 1
           WHEN v IN ('X/2', 'P/2', 'P/2+X/2') THEN 0.5 ELSE 0 END)
FROM attendance_records r, jsonb_each_text(r.days) AS e(k, v)
GROUP BY r.employee_code, r.month;

-- Cập nhật số ngày đi muộn từ giờ quẹt vừa tạo
UPDATE attendance_summary s
   SET late_days = x.n
  FROM (SELECT employee_code, to_char(work_date, 'YYYY-MM') AS m, count(*) AS n
          FROM attendance_daily WHERE late GROUP BY 1, 2) x
 WHERE s.employee_code = x.employee_code AND s.month = x.m;
