# Căn cứ bị rút và các tin cùng thời điểm

- [x] `T-719` Rút số tiền cùng nhóm cam kết, xử lý lời rút khi hai tin trùng thời điểm hoặc nguồn bị cắt. (nguồn: AUD-CODE-094, AUD-CODE-095; files: src/ai/commitments.ts, src/ai/reply-proposal.ts, tests/ai/reply-proposal.test.ts) — Gate: `npx vitest run tests/ai/commitments.test.ts tests/ai/reply-proposal.test.ts tests/ai/draft-safety.test.ts`

D-216 áp dụng với tin cửa hàng trong ngữ cảnh hội thoại. Khi có lời rút và xác nhận cùng thời điểm, lời rút thắng trong nhóm đó. Cửa hàng có thể xác nhận lại sau, cần nêu lại số tiền. Chỉ dùng căn cứ sau mốc tin bị cắt khi có nguy cơ thiếu lời rút. Có thể loại nhầm nếu phần bị cắt không liên quan.

Trên mẫu giả, hai ca số tiền và một thứ tự UUID lỗi tại 86d77580. Hai ca giới hạn 40 nguồn và 1.500 ký tự lỗi trước khi bổ sung mốc cắt. Sau sửa đạt 133 ca. Chưa có dữ liệu đại diện để đóng AUD-SEC-015.
