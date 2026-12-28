# Kiểm chứng điều khoản đổi trả

- [x] `T-682` Kiểm lời hứa theo loại điều khoản, giá trị, đơn vị, người phát biểu, nguồn và hiệu lực. Chuẩn hóa chữ số toàn chiều rộng. Đổi trả 7 ngày phải qua, 7 tháng hoặc 30 và 60 ngày phải bị chặn trong mẫu P01. Không lấy yêu cầu khách làm chính sách, không chấp nhận giá thiếu nguồn (nguồn: audit:AUD-CODE-071, AUD-CODE-072; dựa trên bản cục bộ T-688; files: src/ai/commitments.ts, src/ai/reply-proposal.ts, tests/ai/) — Gate: `npx vitest run tests/ai/reply-proposal.test.ts -t 'AUD-CODE-071|AUD-CODE-072'`
