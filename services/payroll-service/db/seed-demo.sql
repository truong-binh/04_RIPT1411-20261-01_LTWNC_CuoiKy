-- ===========================================================================
-- Dữ liệu DEMO bổ sung cho payroll-service. Nạp SAU seed-fake.sql.
-- Chạy lại nhiều lần được (ON CONFLICT / DELETE theo nhãn demo).
--
-- Gồm: 1 bản chính sách lương, kỳ lương 2 tháng ở trạng thái 'draft',
-- và dữ liệu đầu vào KPI/thưởng để bảng lương có số liệu khác nhau giữa các NV.
-- ===========================================================================

-- --- 1) Chính sách lương -------------------------------------------------
-- Giá trị trùng DEFAULT_PARAMS trong payrollConfig.service.js, chèn vào DB để
-- màn hình "Chính sách lương" có dữ liệu thật thay vì chỉ dùng mặc định ngầm.
DELETE FROM payroll_policies WHERE note LIKE '[demo]%';
INSERT INTO payroll_policies (effective_from, params, note, created_by)
VALUES (
  '2026-01-01',
  '{
     "si_employee_rate": 0.105,
     "si_company_rate": 0.215,
     "union_employee_rate": 0.005,
     "union_company_rate": 0.02,
     "self_deduction": 15500000,
     "dependent_deduction": 6200000,
     "tax_brackets": [[10000000,0.05],[30000000,0.1],[60000000,0.2],[100000000,0.3],[null,0.35]],
     "probation_tax_rate": 0.1,
     "probation_tax_threshold": 0,
     "lunch_per_day": 30000,
     "default_probation_rate": 0.85,
     "probation_lunch": true,
     "probation_rate_on_lunch": false,
     "probation_rate_on_allowance": true,
     "kpi_bo_bands": [[90,1],[80,0.9],[70,0.8],[60,0.7],[50,0.6],[0,0]],
     "kpi_bo_bands_by_dept": {}
   }'::jsonb,
  '[demo] Chính sách áp dụng từ 01/2026',
  'admin@demo.local'
);

-- --- 2) Kỳ lương ---------------------------------------------------------
-- Công chuẩn = số ngày không phải Chủ nhật: tháng 10 có 27, tháng 11 có 25.
-- Để ở 'draft' để demo được đủ vòng đời draft -> submitted -> reviewed -> approved.
INSERT INTO payroll_periods (month, standard_workdays, status, note, updated_at)
VALUES ('2026-10', 27, 'draft', 'Kỳ lương tháng 10/2026', now()),
       ('2026-11', 25, 'draft', 'Kỳ lương tháng 11/2026', now())
ON CONFLICT (month) DO UPDATE
  SET standard_workdays = EXCLUDED.standard_workdays,
      note = EXCLUDED.note,
      updated_at = now();

-- --- 3) Đầu vào KPI / thưởng / khấu trừ tháng 10 ------------------------
INSERT INTO payroll_inputs
  (employee_code, month, kpi_score, kpi_percent, business_bonus, incentive_bonus, other_deduction, advance_paid, arrears, arrears_note)
VALUES
  ('NV001','2026-10', 95, 100,        0,  1000000,       0, 2000000,       0, NULL),
  ('NV002','2026-10', 82,  90,        0,        0,  200000,       0,       0, NULL),
  ('NV003','2026-10', 88,  90,  3000000,        0,       0,       0,  500000, 'Truy lĩnh phụ cấp công tác tháng 9'),
  ('NV004','2026-10', 75,  80,        0,   500000,       0, 1000000,       0, NULL),
  ('NV005','2026-10', 65,  70,        0,        0,  150000,       0,       0, NULL),
  ('NV006','2026-10', 91, 100,        0,        0,       0,       0,       0, NULL),
  ('NV007','2026-10', 85,  90,  1500000,        0,       0,       0,       0, NULL),
  ('NV010','2026-10', 93, 100,  2000000,  1000000,       0,       0,       0, NULL)
ON CONFLICT (employee_code, month) DO UPDATE
  SET kpi_score = EXCLUDED.kpi_score,
      kpi_percent = EXCLUDED.kpi_percent,
      business_bonus = EXCLUDED.business_bonus,
      incentive_bonus = EXCLUDED.incentive_bonus,
      other_deduction = EXCLUDED.other_deduction,
      advance_paid = EXCLUDED.advance_paid,
      arrears = EXCLUDED.arrears,
      arrears_note = EXCLUDED.arrears_note;

-- --- 4) Đầu vào tháng 11 (ít hơn, để 2 tháng khác nhau rõ rệt) ----------
INSERT INTO payroll_inputs (employee_code, month, kpi_score, kpi_percent, incentive_bonus)
VALUES ('NV001','2026-11', 90, 100, 500000),
       ('NV003','2026-11', 86,  90, 0),
       ('NV010','2026-11', 97, 100, 1500000)
ON CONFLICT (employee_code, month) DO UPDATE
  SET kpi_score = EXCLUDED.kpi_score,
      kpi_percent = EXCLUDED.kpi_percent,
      incentive_bonus = EXCLUDED.incentive_bonus;
