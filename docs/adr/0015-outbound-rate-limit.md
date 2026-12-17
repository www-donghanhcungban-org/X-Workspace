---
status: accepted
implementation-status: in-progress
date: 2026-12-17
decision-makers: phiên chính (D-162, D-165)
consulted: docs/adr/0006-outbound-actions.md, docs/adr/0010-reliable-message-replies.md
informed: chủ dự án
---

# ADR-0015: Xử lý từ chối muộn và giới hạn gửi tin

## Bối cảnh

Worker có thể nhận phản hồi sau khi hệ thống đã chuyển lượt gửi bị gián đoạn sang `send_unknown`. Nếu chỉ xét mã HTTP 429 và thời gian chờ, worker có thể gửi thêm một POST hoặc mở khóa nháp dù chưa biết lượt gửi đầu có tác động hay không.

## Các phương án đã cân nhắc

1. Coi mọi HTTP 429 là từ chối chắc chắn và thử lại khi có `Retry-After`. Phương án này có thể gửi trùng.
2. Dùng cùng điều kiện xác nhận chưa gửi cho mỗi lần thử lại POST và khi ghi kết quả cuối. Mã chưa rõ phải chờ đối soát.
3. Giữ mọi phản hồi muộn ở `send_unknown`. Phương án này khóa cả nháp đã có bằng chứng bị từ chối.

## Quyết định

Chọn phương án 2. Quyết định này thay thế phần phân loại 429 và từ chối muộn trong [ADR-0006](0006-outbound-actions.md).

Theo [tài liệu SocialAPI](https://docs.social-api.ai/guides/rate-limits.md) đối chiếu ngày 2026-12-17, chỉ coi 429 là chưa gửi khi mã là `ratelimit.exceeded`, `publishing.velocity_limit`, `platform.{platform}.throttled` hoặc thuộc nhóm `messaging.*`. Thử lại POST còn cần thời gian chờ hợp lệ và ngân sách thử lại. Dừng ngay khi mã thiếu, sai kiểu hoặc chưa rõ tác động, kể cả `platform.*.rate_limit`.

Khi chính lần gửi bị từ chối chắc chắn và chưa có biên nhận, worker có thể chuyển hành động đang gửi, đang yêu cầu hủy hoặc chưa rõ sang `failed` hoặc `blocked`. Nếu đã có quyết định cuối, giữ nguyên quyết định đó.

## Hệ quả và đường lùi

Một số nháp chờ đối soát lâu hơn. Kiểm bằng `npx vitest run tests/actions/ledger-stuck.test.ts tests/providers/send.test.ts tests/providers/socialapi/post-retry.test.ts` với nhà cung cấp giả. Khi hoàn nguyên, giữ `OUTBOUND_LIVE=false` và kiểm các hành động chưa rõ trước khi bật lại.
