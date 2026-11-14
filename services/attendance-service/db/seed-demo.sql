-- ===========================================================================
-- Dữ liệu DEMO bổ sung cho attendance-service. Nạp SAU seed-fake.sql.
-- Chạy lại nhiều lần được (UPDATE + ON CONFLICT), không làm hỏng dữ liệu cũ.
--
-- Mục đích: seed-fake.sql chỉ có mã 'X' (đi làm) nên không demo được quy tắc
-- nghiệp vụ. File này rải thêm P / P-nửa-buổi / KL / CT / L / NB / LB và thêm
-- tháng 11/2026 để demo chuyển kỳ.
-- ===========================================================================

-- --- 1) Tháng 10/2026: rải mã công đa dạng -------------------------------
-- Toán tử '||' trên jsonb ghi đè đúng các ngày liệt kê, giữ nguyên ngày khác.

-- NV001: nghỉ phép năm 2 ngày  -> quỹ phép used = 2
UPDATE attendance_records SET days = days || '{"2026-10-05":"P","2026-10-06":"P"}'::jsonb
 WHERE employee_code = 'NV001' AND month = '2026-10';

-- NV002: nửa ngày phép + nửa ngày làm (= 1 công), và 1 ngày nghỉ không lương
UPDATE attendance_records SET days = days || '{"2026-10-07":"P/2+X/2","2026-10-08":"KL"}'::jsonb
 WHERE employee_code = 'NV002' AND month = '2026-10';

-- NV003: đi công tác 3 ngày -> vẫn tính đủ công như đi làm
UPDATE attendance_records SET days = days || '{"2026-10-12":"CT","2026-10-13":"CT","2026-10-14":"CT"}'::jsonb
 WHERE employee_code = 'NV003' AND month = '2026-10';

-- NV004: nghỉ nợ 1 ngày -> có lương, KHÔNG phụ cấp; tháng 11 làm bù (LB)
UPDATE attendance_records SET days = days || '{"2026-10-15":"NB"}'::jsonb
 WHERE employee_code = 'NV004' AND month = '2026-10';

-- NV005: nghỉ không lương 2 ngày -> giảm công hưởng lương
UPDATE attendance_records SET days = days || '{"2026-10-19":"KL","2026-10-20":"KL"}'::jsonb
 WHERE employee_code = 'NV005' AND month = '2026-10';

-- NV006: 1 ngày phép + 1 nửa buổi phép
UPDATE attendance_records SET days = days || '{"2026-10-21":"P","2026-10-22":"P/2+X/2"}'::jsonb
 WHERE employee_code = 'NV006' AND month = '2026-10';

-- NV007: nghỉ lễ (giả lập, để minh hoạ mã L vẫn hưởng lương)
UPDATE attendance_records SET days = days || '{"2026-10-23":"L"}'::jsonb
 WHERE employee_code = 'NV007' AND month = '2026-10';

-- NV008: chỉ làm nửa ngày
UPDATE attendance_records SET days = days || '{"2026-10-26":"X/2"}'::jsonb
 WHERE employee_code = 'NV008' AND month = '2026-10';

-- NV009..NV018 giữ nguyên toàn 'X' -> nhóm đối chứng khi so bảng lương.

-- --- 2) Thêm tháng 11/2026 cho mọi nhân viên ------------------------------
-- Mặc định đi làm mọi ngày trừ Chủ nhật (dow = 0).
INSERT INTO attendance_records (employee_code, month, days)
SELECT r.employee_code, '2026-11',
       (SELECT jsonb_object_agg(to_char(d, 'YYYY-MM-DD'), 'X')
          FROM generate_series('2026-11-01'::date, '2026-11-30'::date, '1 day') AS d
         WHERE extract(dow FROM d) <> 0)
  FROM attendance_records r
 WHERE r.month = '2026-10'
ON CONFLICT (employee_code, month) DO NOTHING;

-- --- 3) Tháng 11/2026: vài biến động ------------------------------------
-- NV004 làm bù cho ngày nghỉ nợ tháng 10 -> KHÔNG tính lương (đã trả ở NB)
-- nhưng CÓ phụ cấp và ăn ca.
UPDATE attendance_records SET days = days || '{"2026-11-03":"LB"}'::jsonb
 WHERE employee_code = 'NV004' AND month = '2026-11';

UPDATE attendance_records SET days = days || '{"2026-11-10":"P","2026-11-11":"P"}'::jsonb
 WHERE employee_code = 'NV001' AND month = '2026-11';

UPDATE attendance_records SET days = days || '{"2026-11-12":"KL"}'::jsonb
 WHERE employee_code = 'NV002' AND month = '2026-11';

UPDATE attendance_records SET days = days || '{"2026-11-17":"CT","2026-11-18":"CT"}'::jsonb
 WHERE employee_code = 'NV003' AND month = '2026-11';
