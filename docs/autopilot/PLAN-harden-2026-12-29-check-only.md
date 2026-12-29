# RM-08 và lời hứa kiểm tra

- [x] `T-713` Phân biệt câu chỉ nói sẽ kiểm tra với lời hứa về kết quả, thời hạn hoặc quyền lợi. (nguồn: AUD-SEC-015; files: src/ai/commitments.ts, tests/ai/draft-safety.test.ts, tests/ai/reply-proposal.test.ts) — Gate: `npx vitest run tests/ai/draft-safety.test.ts tests/ai/commitments.test.ts tests/ai/reply-proposal.test.ts`

Ngày 29/12/2026, so với 881321d5 trên cùng 16 mẫu giả của T-696, nháp an toàn bị loại giảm từ 1/8 xuống 0/8. Cam kết thiếu căn cứ lọt qua vẫn là 0/8. Bốn ca đỏ trước sửa, 116 ca đạt sau sửa. D-208 chỉ áp dụng cho cả câu trong nháp. Câu kiểm tra trong lịch sử không cấp căn cứ cho lời hứa mới.

AUD-SEC-015 còn mở. Bộ mẫu hồi quy không đại diện cho phân bố hội thoại thật. Cần đối chiếu độc lập trên mẫu đại diện trước khi kết luận tỷ lệ ngoài thực tế.
