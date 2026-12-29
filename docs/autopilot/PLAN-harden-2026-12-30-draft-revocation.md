# Cam kết cửa hàng đã rút lại

- [x] `T-718` Loại nháp dựa vào cam kết đã bị phủ định, giữ nhóm khác và cho phép cửa hàng xác nhận lại. (nguồn: RM-05, RM-08, D-214; files: src/ai/commitments.ts, tests/ai/commitments.test.ts, tests/ai/reply-proposal.test.ts) — Gate: `npx vitest run tests/ai/commitments.test.ts tests/ai/reply-proposal.test.ts tests/ai/draft-safety.test.ts`

Tại 01346e46, cửa hàng đồng ý hoàn tiền, sau đó nói đơn này không hoàn tiền. Khi khách nhắc lại, luồng tạo nháp vẫn trả `proposed: true`. D-214 yêu cầu từ chối với `unsupported_commitment`. Các ca kiểm tra thứ tự câu trong cùng tin, ký tự vô hình và câu hỏi dùng dấu hỏi toàn chiều rộng.

Giới hạn của D-143 vẫn còn. Một câu phủ định có thể làm mất căn cứ của nhiều nhóm trong câu và chưa phân biệt được từng sản phẩm. Dữ liệu kiểm thử là giả. AUD-SEC-015 vẫn cần đo trên mẫu đại diện được chấm độc lập.
