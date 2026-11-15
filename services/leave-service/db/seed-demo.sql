-- ===========================================================================
-- Dữ liệu DEMO bổ sung cho leave-service. Nạp SAU seed-fake.sql.
-- Chạy lại nhiều lần được.
--
-- Lưu ý: cột `used` KHÔNG nằm ở đây. Quỹ phép tính theo công thức
--   remaining = entitled + adjusted - used
-- trong đó `used` lấy từ attendance-service (/internal/leave-usage).
-- Vì vậy chỉ cần seed-demo của attendance có mã 'P' là số liệu tự chạy.
-- File này chỉ thêm phần `adjusted` (điều chỉnh tay của HR) để demo.
-- ===========================================================================

-- NV001: thưởng thêm 2 ngày phép thâm niên -> entitled 12 + adjusted 2 - used 2 = 12
UPDATE leave_balances SET adjusted = 2, note = 'Thưởng phép thâm niên 2026', updated_at = now()
 WHERE employee_code = 'NV001' AND year = 2026;

-- NV005: bị trừ 1 ngày do ứng phép năm trước
UPDATE leave_balances SET adjusted = -1, note = 'Trừ phép ứng trước của năm 2025', updated_at = now()
 WHERE employee_code = 'NV005' AND year = 2026;

-- NV006: điều chỉnh tay theo biên bản HR
UPDATE leave_balances SET adjusted = 1, note = 'Bù phép theo biên bản HR ngày 2026-09-30', updated_at = now()
 WHERE employee_code = 'NV006' AND year = 2026;

-- Nhân viên thử việc/CTV: quỹ phép ít hơn
UPDATE leave_balances SET entitled = 6, note = 'CTV - quỹ phép theo hợp đồng', updated_at = now()
 WHERE employee_code IN ('NV016', 'NV017') AND year = 2026;

UPDATE leave_balances SET entitled = 0, note = 'Thực tập sinh - chưa phát sinh phép năm', updated_at = now()
 WHERE employee_code = 'NV018' AND year = 2026;

-- ===========================================================================
-- PHIẾU PHÊ DUYỆT (màn hình "Phê duyệt (Lark)")
-- Bình thường các phiếu này do webhook Lark đẩy về; bản demo nạp sẵn để màn hình
-- có dữ liệu. Đủ 4 trạng thái PENDING / APPROVED / REJECTED / CANCELED để 4 ô
-- thống kê đầu trang đều khác 0.
-- `detail` phải đúng hình dạng mà web đọc (xem describe() trong web/src/pages/Approvals.jsx).
-- ===========================================================================
DELETE FROM approvals WHERE external_id LIKE 'DEMO-%';
INSERT INTO approvals (source, external_id, type, title, requester, employee_code, status, detail, link_url, created_at, updated_at) VALUES
  ('lark','DEMO-0001','leave','Đơn xin nghỉ phép','Nguyễn Văn An','NV001','APPROVED',
   '{"code":"P","startDate":"2026-10-05","endDate":"2026-10-06","dates":["2026-10-05","2026-10-06"],"name":"Nghỉ phép năm"}'::jsonb,
   NULL,'2026-10-02 09:15+07','2026-10-03 10:02+07'),
  ('lark','DEMO-0002','leave','Đơn xin nghỉ nửa ngày','Trần Thị Bình','NV002','APPROVED',
   '{"code":"P/2","startDate":"2026-10-07","endDate":"2026-10-07","dates":["2026-10-07"],"name":"Nghỉ phép nửa ngày"}'::jsonb,
   NULL,'2026-10-06 14:20+07','2026-10-06 16:40+07'),
  ('lark','DEMO-0003','remedy','Quên chấm công vào','Hoàng Văn Em','NV005','APPROVED',
   '{"date":"2026-10-13","workType":1,"time":"08:05"}'::jsonb,
   NULL,'2026-10-13 18:30+07','2026-10-14 08:10+07'),
  ('lark','DEMO-0004','remedy','Quên chấm công ra','Vũ Thị Hoa','NV006','PENDING',
   '{"date":"2026-11-05","workType":2,"time":"17:45"}'::jsonb,
   NULL,'2026-11-05 20:10+07','2026-11-05 20:10+07'),
  ('lark','DEMO-0005','trip','Đăng ký công tác','Lê Hoàng Cường','NV003','APPROVED',
   '{"dates":["2026-10-12","2026-10-13","2026-10-14"],"reason":"Khảo sát kho Đà Nẵng"}'::jsonb,
   NULL,'2026-10-08 11:00+07','2026-10-09 09:30+07'),
  ('lark','DEMO-0006','trip','Đăng ký công tác','Lê Hoàng Cường','NV003','PENDING',
   '{"dates":["2026-11-17","2026-11-18"],"reason":"Làm việc với nhà cung cấp"}'::jsonb,
   NULL,'2026-11-13 08:45+07','2026-11-13 08:45+07'),
  ('lark','DEMO-0007','leave','Đơn xin nghỉ không lương','Đặng Minh Khoa','NV007','REJECTED',
   '{"code":"KL","startDate":"2026-10-28","endDate":"2026-10-29","dates":["2026-10-28","2026-10-29"],"name":"Nghỉ không lương"}'::jsonb,
   NULL,'2026-10-25 13:05+07','2026-10-26 09:00+07'),
  ('lark','DEMO-0008','wfh','Đăng ký làm việc từ xa','Ngô Thị Nga','NV010','CANCELED',
   '{"dates":["2026-11-20"],"reason":"Nhân viên tự huỷ"}'::jsonb,
   NULL,'2026-11-16 10:30+07','2026-11-18 15:12+07'),
  ('lark','DEMO-0009','leave','Đơn xin nghỉ phép','Nguyễn Văn An','NV001','PENDING',
   '{"code":"P","startDate":"2026-11-10","endDate":"2026-11-11","dates":["2026-11-10","2026-11-11"],"name":"Nghỉ phép năm"}'::jsonb,
   NULL,'2026-11-07 09:00+07','2026-11-07 09:00+07');
