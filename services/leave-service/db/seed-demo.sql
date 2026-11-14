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
