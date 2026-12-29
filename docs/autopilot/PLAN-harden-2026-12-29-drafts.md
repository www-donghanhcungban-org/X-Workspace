# Đo lỗi lọc cam kết trong nháp RM-08

- [x] `T-696` Đo riêng nháp vô hại bị chặn và cam kết thiếu căn cứ bị lọt trên cùng mẫu giả. Kiểm cả hai câu trong sổ và căn cứ bị phủ định. (nguồn: AUD-SEC-015; files: tests/ai/draft-safety.test.ts) — Gate: `npx vitest run tests/ai/draft-safety.test.ts tests/ai/commitments.test.ts tests/ai/reply-proposal.test.ts`

Trên bộ giả ở T-696, lớp kiểm cam kết chặn nhầm 1/8 nháp an toàn («Shop đảm bảo sẽ kiểm tra kỹ»), cho qua «gửi luôn ảnh thật» và để lọt 0/8 nháp cần chuyển người. Giữ D-143. AUD-SEC-015 còn mở đến khi có đánh giá độc lập trên mẫu đại diện.
