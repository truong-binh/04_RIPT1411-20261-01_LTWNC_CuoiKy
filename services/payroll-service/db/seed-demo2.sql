-- ===========================================================================
-- Phần 2 của dữ liệu DEMO cho payroll-service: lấp đầy các bảng còn trống để
-- mọi màn hình đều có nội dung. Nạp SAU seed-demo.sql.
--
-- Giá trị phân loại lấy ĐÚNG theo hằng số trong web (Changes.jsx: change_type,
-- Bonuses.jsx) và theo kiểm tra trong payroll.service.js (kind), không tự đặt tên mới.
-- Chạy lại nhiều lần được: mọi dòng đều gắn nhãn '[demo]' và bị xoá trước khi chèn.
-- ===========================================================================

-- --- Biến động nhân sự (màn hình "Biến động nhân sự") ---------------------
-- LƯU Ý: cột month của salary_changes dùng định dạng MM/YYYY (khác các bảng khác
-- dùng YYYY-MM) vì employee-service sinh ra như vậy ở logChange(), và web sắp xếp
-- bằng monthKey() tách theo dấu '/'. Ghi sai định dạng thì dòng vẫn hiện nhưng
-- sắp xếp và bộ lọc tháng sẽ loạn.
DELETE FROM salary_changes WHERE note LIKE '[demo]%';
INSERT INTO salary_changes (month, employee_code, full_name, position, department, change_type, note, effective_date) VALUES
  ('10/2026','NV001','Nguyễn Văn An','Nhân viên','Kế toán','Điều chỉnh lương','[demo] Tăng lương định kỳ 2026','2026-10-01'),
  ('10/2026','NV004','Phạm Thị Dung','Nhân viên','Marketing','Điều chỉnh chức danh','[demo] Lên Chuyên viên Marketing','2026-10-01'),
  ('10/2026','NV016','Trương Thị Uyên','Cộng tác viên','Marketing','CBNV mới','[demo] Ký hợp đồng CTV','2026-10-01'),
  ('10/2026','NV018','Hồ Thị Xuân','Thực tập sinh','Nhân sự','CBNV mới','[demo] Nhận thực tập sinh kỳ mùa thu','2026-10-01'),
  ('11/2026','NV002','Trần Thị Bình','Nhân viên','Kho vận','Vào chính thức','[demo] Hết thử việc, lên chính thức','2026-11-01'),
  ('11/2026','NV009','Đỗ Văn Minh','Nhân viên','Chăm sóc khách hàng','Chuyển phòng ban','[demo] Chuyển từ CSKH sang Kho vận','2026-11-01'),
  ('11/2026','NV013','Phan Văn Sơn','Nhân viên','Kế toán','Điều chỉnh lương','[demo] Điều chỉnh theo khung lương mới','2026-11-01'),
  ('11/2026','NV015','Đinh Văn Tuấn','Nhân viên','Chăm sóc khách hàng','Nghỉ việc','[demo] Nghỉ việc theo nguyện vọng','2026-11-30'),
  ('11/2026','NV017','Mai Văn Việt','Cộng tác viên','Kỹ thuật','Đổi loại hợp đồng','[demo] Chuyển CTV sang thử việc','2026-11-15');

-- --- Khung lương theo ngạch (màn hình "Ngạch lương") ----------------------
DELETE FROM salary_grades WHERE group_name = '[demo]';
INSERT INTO salary_grades (grade, group_name, title, steps, allowance_phone, allowance_fuel, allowance_attendance, allowance_meal_per_day, allowance_responsibility) VALUES
  ('NV1','[demo]','Nhân viên',
   '{"Bậc 1":8000000,"Bậc 2":9000000,"Bậc 3":10000000,"Bậc 4":11000000,"Bậc 5":12000000,"Bậc 6":13000000,"Bậc 7":14000000}',
   200000, 300000, 300000, 30000, 0),
  ('CV1','[demo]','Chuyên viên',
   '{"Bậc 1":12000000,"Bậc 2":13500000,"Bậc 3":15000000,"Bậc 4":16500000,"Bậc 5":18000000,"Bậc 6":19500000,"Bậc 7":21000000}',
   300000, 500000, 300000, 30000, 500000),
  ('TP1','[demo]','Trưởng phòng',
   '{"Bậc 1":20000000,"Bậc 2":22000000,"Bậc 3":24000000,"Bậc 4":26000000,"Bậc 5":28000000,"Bậc 6":30000000,"Bậc 7":32000000}',
   500000, 800000, 300000, 30000, 3000000);

-- --- Lương CTV / thực tập (màn hình "CTV & Thực tập") ---------------------
DELETE FROM contractor_salaries WHERE note LIKE '[demo]%';
INSERT INTO contractor_salaries (employee_code, month, company, salary_monthly, salary_hourly, standard_days, work_days, work_hours, total_income, other_plus, advance_paid, pre_tax_income, personal_income_tax, net_received, company_cost, note) VALUES
  ('NV016','2026-10','Công ty TNHH Mẫu Beta', 8000000, NULL, 27, 25, 200,  7407407, 300000, 0,  7707407,  770741, 6936666,  7707407,'[demo] CTV Marketing'),
  ('NV017','2026-10','Công ty TNHH Mẫu Beta',     NULL, 60000, 27, 22, 176, 10560000,      0, 0, 10560000, 1056000, 9504000, 10560000,'[demo] CTV Kỹ thuật tính theo giờ'),
  ('NV018','2026-10','Công ty TNHH Mẫu Beta', 4000000, NULL, 27, 27, 216,  4000000,      0, 0,  4000000,       0, 4000000,  4000000,'[demo] Thực tập sinh, chưa tới ngưỡng thuế'),
  ('NV016','2026-11','Công ty TNHH Mẫu Beta', 8000000, NULL, 25, 24, 192,  7680000,      0, 0,  7680000,  768000, 6912000,  7680000,'[demo] CTV Marketing'),
  ('NV017','2026-11','Công ty TNHH Mẫu Beta',     NULL, 60000, 25, 20, 160,  9600000, 500000, 0, 10100000, 1010000, 9090000, 10100000,'[demo] CTV Kỹ thuật tính theo giờ');

-- --- Thưởng EBITDA (màn hình "Thưởng & Điều chỉnh") -----------------------
DELETE FROM ebitda_bonuses WHERE note LIKE '[demo]%';
INSERT INTO ebitda_bonuses (month, employee_code, full_name, position, company, department, role, join_date, bonus, deduction, final_bonus, note) VALUES
  ('2026-10','NV001','Nguyễn Văn An','Nhân viên','Công ty TNHH Mẫu Alpha','Kế toán','Thành viên','2024-02-01', 3000000,      0, 3000000,'[demo] Đạt chỉ tiêu quý 3'),
  ('2026-10','NV003','Lê Hoàng Cường','Nhân viên','Công ty TNHH Mẫu Alpha','Chăm sóc khách hàng','Thành viên','2024-05-01', 2500000, 500000, 2000000,'[demo] Trừ do trễ tiến độ 1 dự án'),
  ('2026-10','NV010','Ngô Thị Nga','Nhân viên','Công ty TNHH Mẫu Alpha','Marketing','Nhóm trưởng','2024-03-15', 5000000,      0, 5000000,'[demo] Vượt KPI nhóm'),
  ('2026-10','NV006','Vũ Thị Hoa','Nhân viên','Công ty TNHH Mẫu Alpha','Nhân sự','Thành viên','2024-06-01', 2000000,      0, 2000000,'[demo] Hoàn thành tuyển dụng đúng hạn');

-- --- Khoản cộng/trừ thủ công -------------------------------------------
-- kind hợp lệ (payroll.service.js): bonus / deduction / arrears_plus / arrears_minus
DELETE FROM payroll_adjustments WHERE note LIKE '[demo]%';
INSERT INTO payroll_adjustments (month, employee_code, kind, name, amount, note, created_by) VALUES
  ('2026-10','NV002','bonus',        'Thưởng sáng kiến kho',           1500000,'[demo] Cải tiến quy trình nhập kho','admin@demo.local'),
  ('2026-10','NV005','deduction',    'Trừ vi phạm nội quy',             500000,'[demo] Đi muộn quá số lần cho phép','admin@demo.local'),
  ('2026-10','NV003','arrears_plus', 'Truy lĩnh phụ cấp công tác',      500000,'[demo] Bù phụ cấp tháng 9','admin@demo.local'),
  ('2026-10','NV007','arrears_minus','Truy thu tạm ứng',                800000,'[demo] Thu hồi tạm ứng tháng 8','admin@demo.local'),
  ('2026-11','NV010','bonus',        'Thưởng chiến dịch Black Friday', 4000000,'[demo] Vượt doanh số chiến dịch','admin@demo.local');

-- --- Truy thu / truy lĩnh chi tiết ---------------------------------------
DELETE FROM arrears_details WHERE note LIKE '[demo]%';
INSERT INTO arrears_details (month, employee_code, full_name, position, department, amount_shortage, amount_excess, note) VALUES
  ('2026-10','NV003','Lê Hoàng Cường','Nhân viên','Chăm sóc khách hàng',      0, 500000,'[demo] Trả thiếu phụ cấp công tác tháng 9'),
  ('2026-10','NV007','Đặng Minh Khoa','Nhân viên','Kế toán',             800000,      0,'[demo] Trả thừa do tính nhầm ngày công tháng 8'),
  ('2026-11','NV012','Lý Thị Quỳnh','Nhân viên','Nhân sự',                    0, 300000,'[demo] Bù tiền ăn ca tháng 10');

-- --- Lịch sử import KPI + chi tiết ---------------------------------------
DELETE FROM kpi_details WHERE sheet LIKE '[demo]%';
DELETE FROM kpi_imports WHERE file_name LIKE 'demo-%';
INSERT INTO kpi_imports (id, month, file_name, row_count, created_by, created_at) VALUES
  ('11111111-1111-4111-8111-111111111111','2026-10','demo-kpi-thang-10.xlsx', 5,'admin@demo.local','2026-11-01 09:12+07'),
  ('22222222-2222-4222-8222-222222222222','2026-11','demo-kpi-thang-11.xlsx', 2,'admin@demo.local','2026-12-01 08:40+07');
INSERT INTO kpi_details (month, sheet, employee_code, full_name, data) VALUES
  ('2026-10','[demo] BO','NV001','Nguyễn Văn An',  '{"Diem KPI":95,"Xep loai":"A","Ghi chu":"Hoan thanh xuat sac"}'),
  ('2026-10','[demo] BO','NV002','Trần Thị Bình',  '{"Diem KPI":82,"Xep loai":"B","Ghi chu":"Dat"}'),
  ('2026-10','[demo] BO','NV004','Phạm Thị Dung',  '{"Diem KPI":75,"Xep loai":"B","Ghi chu":"Can cai thien tien do"}'),
  ('2026-10','[demo] BO','NV005','Hoàng Văn Em',   '{"Diem KPI":65,"Xep loai":"C","Ghi chu":"Duoi muc tieu"}'),
  ('2026-10','[demo] SALES','NV010','Ngô Thị Nga', '{"Diem KPI":93,"Doanh so":520000000,"Xep loai":"A"}'),
  ('2026-11','[demo] BO','NV001','Nguyễn Văn An',  '{"Diem KPI":90,"Xep loai":"A","Ghi chu":"On dinh"}'),
  ('2026-11','[demo] SALES','NV010','Ngô Thị Nga', '{"Diem KPI":97,"Doanh so":680000000,"Xep loai":"A"}');
