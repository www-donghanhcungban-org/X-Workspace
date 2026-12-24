---
status: accepted
implementation-status: in-progress
date: 2026-12-24
decision-makers: phiên chính (D-177, D-178)
consulted: docs/adr/0010-reliable-message-replies.md, docs/adr/0013-reply-context-binding.md, docs/adr/0014-reply-coverage-binding.md
informed: chủ dự án
---

# ADR-0016: Nguồn ngoài hội thoại chỉ vào ngữ cảnh trả lời khi được cho phép

## Bối cảnh

AI soạn nháp chỉ có tin của hội thoại đích, nên không nêu được chính sách của cửa hàng. Kho bằng chứng và sổ quyết định có nội dung đó, nhưng cũng chứa giá vốn, biên bản họp và bản sao tin nhắn của khách khác. Hai kho không ghi nội dung nào được nói với khách. Bản duyệt cũng chưa ghi phiên bản nguồn đã dùng.

## Yếu tố quyết định

- Quyền đọc của nhân viên không phải quyền chia sẻ với khách.
- Không rõ thì coi là nội bộ.
- Nguồn đổi sau khi duyệt thì phải duyệt lại.
- Có đường lùi, không sao chép nội dung nguồn.

## Các phương án đã cân nhắc

1. Tự suy ra audience từ loại nguồn hoặc dự án đã gắn. Không cần thao tác thêm nhưng đoán sai là lộ nội dung.
2. Thêm cột audience vào bằng chứng và quyết định. Ít bảng hơn, nhưng trạng thái chia sẻ nằm lẫn trong hai bảng dữ liệu gốc bất biến.
3. Bảng `reply_sources` riêng, mỗi dòng cho phép đúng một phiên bản. Thêm một bảng, nhưng mặc định là loại và thu hồi không chạm dữ liệu gốc.

## Quyết định

Chọn phương án 3 theo D-177.

- Không có dòng, hoặc audience khác `customer`, là nội bộ. Chỉ quản trị viên và chủ workspace đổi được, và mỗi lần đổi có audit.
- Chỉ nhận tài liệu nhập tay và quyết định dẫn một tài liệu còn tồn tại. Tin nhắn, GitHub và nguồn mất gốc bị loại ở cả lúc cho phép lẫn lúc đọc.
- Tài liệu có bản mới hoặc quyết định bị thay thế thì bản cũ ngừng được dùng, và người duyệt thấy cảnh báo.
- Loại `policy` làm căn cứ được cho cam kết trong nháp. Loại `reference` chỉ cung cấp thông tin.
- Tối đa 10 nguồn, mỗi nguồn 2000 ký tự, nên cả tập luôn vừa lời nhắc và không cần bước chọn theo độ liên quan.

Theo D-178, `revision` của ngữ cảnh gồm id, loại và băm của từng nguồn. Sổ gửi lưu danh sách này ở `context_sources`. Lần đọc cuối trước khi gửi lấy nguồn trong cùng truy vấn với đích, nháp và tin đến. Lệch hoặc thiếu thì dừng với `context_changed`.

## Hệ quả

- Số 0016 cũng đang được dùng ở nhánh `seeker/kind-hamilton-b279tt` (0016, 0017). Số ADR phải liên tục, nên nhánh merge sau đánh số lại.
- Đổi một nguồn làm mọi bản duyệt đang chờ của workspace phải xem lại, kể cả khi nháp không dùng nguồn đó.
- Nội dung nguồn được phép đi tới mô hình qua cổng AI sẵn có, với cùng điều kiện đồng ý và nhật ký.
- Nhập lại đúng nội dung cũ của tài liệu không tạo bản mới, nên hệ thống không nhận ra việc quay về bản cũ. Quản trị viên phải thu hồi bản đang dùng.
- Hệ thống chưa phát hiện hai nguồn mâu thuẫn nhau.
- Nháp AI chưa lưu phiên bản nguồn lúc soạn. Nếu nguồn đổi trước khi người duyệt mở trang, trang hiện nguồn mới cạnh nháp cũ.

## Xác nhận

`tests/conversations/reply-sources.test.ts`, `tests/actions/reply-sources-binding.test.ts` và `tests/ai/proposal-sources.test.ts`.

## Đường lùi và điều kiện đọc lại

Đưa mọi nguồn về nội bộ là quay lại hành vi cũ mà không cần đổi mã. Muốn lùi migration `0041` rồi `0040` thì dừng outbound trước. Đọc lại khi cần nguồn theo từng khách (đơn hàng, cửa hàng) hoặc cần hơn 10 nguồn.
