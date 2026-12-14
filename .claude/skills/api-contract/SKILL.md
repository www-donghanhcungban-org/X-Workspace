---
name: api-contract
description: Hợp đồng HTTP/gRPC/event, OpenAPI, schema request response, consumer/provider compatibility, versioning, lỗi có cấu trúc và contract testing; thiết kế hoặc thay đổi interface tích hợp.
argument-hint: "<phạm vi hoặc đầu ra cần làm>"
---

# api-contract

Dùng cho nhiệm vụ khớp mô tả. Đọc AGENTS.md và yêu cầu blueprint đang áp dụng trước; không tự tạo pha, reviewer hoặc cổng mới.

## Làm việc

1. Xác định consumer, protocol và version đang hỗ trợ; đọc schema nguồn sự thật, hành vi runtime và yêu cầu tương thích. Chọn contract-first hoặc trích xuất contract từ code hiện có, không duy trì hai nguồn độc lập.
2. Định nghĩa shape, kiểu/range, required/nullable, status/error, pagination, auth scope, timeout/idempotency phù hợp; minh họa happy path và dữ liệu không hợp lệ, không dùng ví dụ thay schema.
3. So diff với hợp đồng đã phát hành; xét đổi tên/xóa field, enum mới, nullability, semantics và behavior mà schema diff không thấy; lập chuyển tiếp nếu cần.
4. Chạy kiểm schema, provider và consumer/integration trên fixtures thực tế, cả sai kiểu, thiếu quyền và lỗi biên; kiểm generated client nếu repo có. Báo phạm vi/chưa kiểm và đường lùi.

## Kết quả

Giao thay đổi hoặc tài liệu cần thiết cho task, bằng chứng kiểm chứng (lệnh, output, fixture, phiên bản), giả định/rủi ro còn lại và điều kiện tiếp tục. Chỉ nói hoàn thành trong phạm vi đã kiểm; không chạy lại toàn bộ nghiên cứu hay audit nếu không cần.

## Đọc đúng phần cần

Trong repo khung dùng `framework/`; tại dự án cài khung dùng `.xtemplates/framework/`:

- `08-backend/api-design.md`
- `14-testing-quality/integration-and-contract.md`
- `05-architecture/integration-patterns.md`

Nguồn tham khảo phương pháp (không mặc định cài công cụ): <https://spec.openapis.org/oas/v3.2.0.html>, <https://docs.pact.io/>.
