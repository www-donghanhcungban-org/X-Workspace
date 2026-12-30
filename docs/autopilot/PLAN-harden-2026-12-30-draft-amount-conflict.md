# Số tiền và thời hạn mâu thuẫn

- [x] `T-720` Không để thứ tự UUID chọn giữa hai giá trị khác nhau cùng thời điểm. (nguồn: AUD-CODE-098, D-218; files: src/ai/commitments.ts, tests/ai/reply-proposal.test.ts) — Gate: `npx vitest run tests/ai/reply-proposal.test.ts tests/ai/commitments.test.ts tests/ai/draft-safety.test.ts`

Bốn ca đỏ ở f3309201. Đảo hai lời xác nhận khác nhau về tiền hoàn, giá bán hoặc thời hạn bảo hành đều phải từ chối nháp dựa trên một trong hai giá trị. Giữ giá trị trùng nhau sau chuẩn hoá, giữ nhóm độc lập, giữ thứ tự câu trong một tin và cho phép xác nhận muộn hơn. Chỉ kiểm trên dữ liệu giả.
