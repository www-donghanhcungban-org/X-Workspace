-- Dừng tạo workspace, thêm thành viên và xóa tài khoản trước khi lùi ràng buộc.
ALTER TABLE "members" DROP CONSTRAINT IF EXISTS "members_user_id_user_id_fk";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797415888907;
