-- ===========================================================================
-- Dữ liệu DEMO bổ sung cho employee-service. Nạp SAU seed-fake.sql.
-- Thêm hợp đồng lao động để màn hình chi tiết nhân viên không trống,
-- và để attendance-service có dữ liệu khi kiểm tra hợp đồng hết hạn.
-- Chạy lại nhiều lần được (xoá theo contract_number rồi chèn lại).
-- ===========================================================================

DELETE FROM employee_contracts WHERE contract_number LIKE 'HD-DEMO-%';

INSERT INTO employee_contracts
  (employee_code, emp_code, contract_type, contract_number, sign_date, start_date, end_date, company, note)
VALUES
  ('NV001','NV001','Không xác định thời hạn','HD-DEMO-001','2024-01-02','2024-01-15', NULL,
   'Công ty TNHH Mẫu Alpha','Chuyển từ HĐ 12 tháng sang vô thời hạn'),
  ('NV002','NV002','Xác định thời hạn 12 tháng','HD-DEMO-002','2026-02-20','2026-03-01','2027-02-28',
   'Công ty TNHH Mẫu Alpha', NULL),
  ('NV003','NV003','Xác định thời hạn 12 tháng','HD-DEMO-003','2026-05-10','2026-06-01','2027-05-31',
   'Công ty TNHH Mẫu Alpha', NULL),
  -- Hợp đồng SẮP HẾT HẠN -> dùng để demo cảnh báo hết hạn hợp đồng
  ('NV016','NV016','Hợp đồng cộng tác viên','HD-DEMO-016','2026-06-01','2026-06-15','2026-12-14',
   'Công ty TNHH Mẫu Beta','CTV - sắp hết hạn, cần gia hạn'),
  ('NV018','NV018','Hợp đồng thử việc','HD-DEMO-018','2026-09-25','2026-10-01','2026-12-31',
   'Công ty TNHH Mẫu Beta','Thực tập sinh');
