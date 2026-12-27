-- Đếm lần đăng nhập theo tài khoản, dùng chung cho mọi tiến trình. `account_ref` là HMAC, không phải email: người đọc được bảng
-- không dò ngược ra email. Email không có tài khoản cũng có dòng, nên bảng không cho biết ai có tài khoản.
CREATE TABLE sign_in_attempts (
  account_ref text PRIMARY KEY CHECK (account_ref ~ '^[0-9a-f]{64}$'),
  attempts integer NOT NULL CHECK (attempts >= 1),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sign_in_attempts_expires ON sign_in_attempts (expires_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON sign_in_attempts TO app_auth;
