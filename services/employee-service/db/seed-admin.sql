-- Tài khoản admin demo cho bảo vệ (mật khẩu: admin123). Chạy sau init.sql.
DELETE FROM public.app_users WHERE lower(email) = lower('admin@demo.local');
INSERT INTO public.app_users (email, password_hash, role, full_name)
VALUES ('admin@demo.local', '$2a$10$11x7HAYo.Hskp7EfY8kKDO11/kum5ILBcRFM90Oay.LIS4I7XD3kq', 'admin', 'Quản trị (demo)');
