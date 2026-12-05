---
status: proposed
implementation-status: not-started
date: 2026-12-06
decision-makers: phiên chính (AGENTS.md §5, D-072; quyết định bổ sung thiết kế vào kế hoạch)
consulted: docs/research/2026-12-06-reliable-messaging-agent.md, docs/adr/0002-x-workspace-direction.md, docs/adr/0005-ai-gateway.md, docs/adr/0006-outbound-actions.md, docs/adr/0007-modular-monolith.md
informed: chủ dự án
---

# ADR-0010: Phản hồi tin nhắn dựa trên ngữ cảnh theo người nhận và phê duyệt có phiên bản

## Bối cảnh

Chủ dự án yêu cầu nghiên cứu repo rồi bổ sung ý tưởng đọc/trả lời tin nhắn đáng tin cậy. Nền `25ee146` đã có provider, evidence/search, AI hỏi đáp, nháp và sổ hành động; chưa có AI soạn phản hồi hội thoại hoặc browser connector. Nghiên cứu chỉ ra các khoảng trống về bản người duyệt đã xem, phạm vi nguồn đối ngoại, freshness, quyền lúc thực thi và đối soát bằng hash/thời gian.

ADR này **đề xuất hướng triển khai**, chưa thay hợp đồng được chấp nhận ở ADR-0006, chưa đổi scope hoặc bật chức năng. [Kế hoạch chi tiết](../work/2026-12-06-reliable-messaging-agent/working.md) ghi các thay đổi semantics, phụ thuộc, AC và điều kiện chuyển sang code.

## Tiêu chí

- Đúng người nhận, đúng nguồn và không tạo tác động lặp khi kết quả chưa rõ.
- Quyền actor đọc nguồn và quyền chia sẻ nguồn cho người nhận đều phải hợp lệ.
- Giữ ranh giới model chỉ đề xuất; mọi hành động có tác động do server kiểm soát.
- Tận dụng modular monolith, PostgreSQL, pg-boss, ModelPort và ledger hiện có.
- Kiểm được bằng dữ liệu tổng hợp và fault injection trước khi cần tài khoản thật.

## Các phương án đã cân nhắc

1. **Mở rộng pipeline hiện tại bằng reply context, approval có phiên bản và đối soát mạnh** — đề xuất chọn.
2. Browser agent đọc và tự gửi trên giao diện — phụ thuộc session/UI, identity và receipt chưa chứng minh, không phù hợp đường gửi mặc định.
3. Nhiều model Reader/Writer/Reviewer, Redis/BullMQ và bộ nhớ vector riêng — tăng thành phần nhưng không tự sửa các khoảng trống về quyền, version và side effect.

## Quyết định đề xuất

1. Server xây ngữ cảnh theo workspace, tài khoản ổn định, channel/app namespace, hội thoại và người nhận. Kèm tin mục tiêu, revision, coverage, liên kết nghiệp vụ, bằng chứng có phiên bản, quyền chia sẻ và policy/playbook version.
2. Retrieval lọc nguồn được phép **trước** model. Hỏi đáp nội bộ và trả lời khách không dùng chung phạm vi mặc định; admin có quyền đọc không tự có quyền tiết lộ mọi nguồn cho khách.
3. Model qua gateway hiện hữu chỉ trả proposal: text, claim/source reference, thông tin thiếu/mâu thuẫn và lý do cần người. Kiểm cả dữ kiện trong text bị model bỏ khỏi danh sách claim; dữ kiện quan trọng thiếu binding phải chặn hoặc chuyển người. Model không chọn đích, có provider secret hay công cụ gửi. Consent cloud kiểm cho lời gọi model, quyền outbound kiểm cho gửi tin; chúng không thay thế nhau. Một model là baseline; reviewer thêm sau eval.
4. Người duyệt xác nhận đúng version/hash đã xem. Approval gắn nội dung, đích, ngữ cảnh/nguồn, actor/policy và thời hạn; thay đổi có liên quan làm hết hiệu lực. `expectedVersion` phải được kiểm nguyên tử với dữ liệu server.
5. Gia cố ledger hiện tại: kiểm binding idempotency ở mọi nhánh cạnh tranh, quota nguyên tử, serialization theo hội thoại, quyền/capability/feature/context kiểm lại trước gửi. Không tạo outbox thứ hai.
6. Giữ `send_unknown`, không tự gửi lại sau timeout/crash. Receipt/correlation phải chứng minh được liên hệ với action/account/conversation; hash/thời gian chỉ là ứng viên. Một remote message không xác nhận hai action. Accepted không tự thành delivered/read. Trước mở yêu cầu mới sau resolve, phải loại trừ executor cũ gọi send muộn và xử lý request còn đang bay; hết lease hoặc người chưa thấy tin không đủ để mở gửi lại.
7. Kiểm retry ở cả transport/SDK, không lấy một lần claim trong ledger làm bằng chứng một HTTP attempt. Không cam kết exactly-once ở provider thiếu idempotency; lease/fencing không làm giao dịch DB nguyên tử với nền tảng ngoài.
8. Chế độ đầu: đọc và nháp, sau đó người duyệt gửi. Tự gửi phạm vi hẹp cần scope/grant/eval và rà lại các mục agent miễn theo D-029. Giữ consent cloud, retention/xóa/xuất và điều kiện module/cửa hàng hiện có.
9. OA/native là nhánh ưu tiên khi đúng loại tài khoản/quyền. Zalo cá nhân qua browser chỉ thuộc MC-R1; không được mặc định dùng đăng nhập thành công làm bằng chứng đọc đủ hoặc được tự gửi.

## Ảnh hưởng tới quyết định hiện hữu

- **ADR-0002/0007:** giữ một codebase, Postgres/pg-boss, nguồn gốc làm sự thật; không thêm dịch vụ hoặc vector mặc định.
- **ADR-0005/D-029:** giữ model không có send tool; caller drafting mới cần spec và cập nhật boundary tests có bảo đảm tương đương. Tool-calling/tự quyết hành động phải mở lại các mục blueprint đã miễn.
- **ADR-0006:** trước triển khai sửa tường minh hợp đồng preview version, invalidation, đối soát và ý nghĩa delivery. Không tuyên bố các bảo đảm mới đã có trong ledger hiện tại.
- **D-068/F-006:** hoàn tất các gate trước khi cho tắt module và quảng cáo dừng tác động có hiệu lực.
- **D-071/F-007:** storage vùng/cửa hàng chưa thay thế ACL runtime; playbook dùng dữ liệu đó phải chờ quyền tương ứng.
- **D-039/D-040/MC-R1:** browser cá nhân cần nghiên cứu khả thi và tái quyết phạm vi trước code/live.

## Hệ quả và đánh đổi

Người dùng có thể xem nguồn và đúng bản sắp gửi; hệ thống ưu tiên chuyển người khi thiếu dữ liệu. Đổi lại có thêm stale approvals/handoff, cần quản lý source revision và chi phí đánh giá. Không tránh được mọi race với người đang thao tác trên nền tảng ngoài; điểm đã phát sinh tác động phải giữ bằng chứng, không giả vờ thu hồi.

Schema/citation đúng chưa chứng minh mệnh đề đúng. Các số liệu có cấu trúc kiểm bằng mã; diễn giải còn cần người hoặc đánh giá hỗ trợ. Local model, nhiều model hay model mới hơn không tự là chứng nhận chất lượng.

## Triển khai, kiểm và đường lùi

[RM-00…RM-10/RM-R1 và AC-RM-01…24](../work/2026-12-06-reliable-messaging-agent/working.md) nối vào MC/MOD, không thay chúng. Cạnh tranh phải kiểm trên PostgreSQL nhiều worker; CI dùng provider giả, live pilot có hồ sơ quyền riêng.

Chỉ chấp nhận ADR và đổi implementation-status khi các lát tương ứng có bằng chứng; thay đổi tài liệu này không tự cấp quyền live. Revert đề xuất không tác động runtime. Khi triển khai, migration giữ lịch sử/unknown; dữ liệu legacy thiếu context không tự được cấp approval. Dừng outbound và kiểm tương thích schema/state trước rollback; không requeue unknown hay xóa ledger.
