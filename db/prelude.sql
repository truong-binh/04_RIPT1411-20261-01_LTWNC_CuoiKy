-- Chạy TRƯỚC init.sql của mọi DB. Định nghĩa hàm trigger mà các bản dump
-- (pg_dump theo bảng) tham chiếu nhưng không kèm theo.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
