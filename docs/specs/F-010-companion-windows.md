---
status: approved
approved_by: phiên chính (D-178)
approved_at: 2026-12-24
feature: F-010
requirements: [R-010]
---

# SPEC F-010 — Companion: 4–8 cửa sổ Chrome cho agent

Trạng thái: Approved for implementation

Chương trình chạy trên máy người dùng (`npm run companion`), mở 4–8 cửa sổ Chrome thật chia đều màn hình. Mỗi cửa sổ là một agent làm việc trên X-Workspace theo nhịp ngẫu nhiên giống người: di chuột, cuộn, đọc, bấm, nghỉ. Người dùng nhìn thấy mọi thao tác, tạm dừng hoặc tiếp quản bất cứ lúc nào, và là người duy nhất gửi tin. Lý do chọn hướng này: [ADR-0016](../adr/0016-companion-windows.md); căn cứ số liệu: [nghiên cứu](../research/2026-12-24-companion-windows.md); cách dùng: [companion/README.md](../../companion/README.md).

## 1. Phạm vi

Vai của cửa sổ:

- **Soạn nháp** (`replies`): mở hội thoại chưa xem, đọc, bấm "Nhờ AI gợi ý nháp" nếu khách đang chờ, đọc lại nháp rồi để người duyệt.
- **Trực hộp thư** (`inbox`): đồng bộ một tài khoản, lọc và đọc tin chưa xử lý.
- **Trông bài đăng** (`posts`): đọc bài mới, báo bài lỗi.

Không làm: gửi tin, đăng bài, bỏ nháp, đánh dấu đã xử lý; thao tác trên Facebook, Instagram, Zalo hay trang ngoài X-Workspace; giấu dấu hiệu tự động hoá, giả vân tay trình duyệt, vượt CAPTCHA (D-040, D-178).

## 2. Tiêu chí chấp nhận

### AC-01 — Mở và chia cửa sổ

- Given địa chỉ một workspace và số cửa sổ từ 4 đến 8 (mặc định 4)
- When chạy Companion
- Then mở đúng số cửa sổ riêng (không phải tab), phủ kín màn hình, không tràn, không hẹp hơn 500 px; trang thu nhỏ 50% theo mặc định; chưa đăng nhập thì chờ người đăng nhập ở một cửa sổ bất kỳ rồi các cửa sổ khác tự vào theo.

### AC-02 — Nhân Chrome mới nhất

- Given máy có hoặc chưa có bản Chrome của Companion
- When khởi động, và mỗi 6 giờ khi đang chạy
- Then dùng bản ổn định mới nhất Google công bố, tải về nếu thiếu; có bản mới khi đang chạy thì tải trước, rồi mở lại khi các cửa sổ xong lượt và không có người đang giữ cửa sổ nào; mất mạng thì dùng bản đã tải kèm cảnh báo.

### AC-03 — Nhịp ngẫu nhiên có biên

- Given khoảng nghỉ, giờ làm việc đã đặt
- When agent làm nhiều lượt
- Then khoảng nghỉ phân bố log-normal trong biên, thời gian đọc theo độ dài chữ, có giải lao 5–10 phút sau 45–70 phút, không làm ngoài giờ; các cửa sổ không chạy đồng loạt.

### AC-04 — Không gửi, không bấm ngoài danh sách cho phép (ca lỗi)

- Given trang có nút "Yêu cầu gửi" hoặc nút đổi thành nút khác ngay lúc bấm
- When agent bấm
- Then chỉ liên kết trong workspace, "Nhờ AI gợi ý nháp" và "Đồng bộ …" có hiệu lực; mọi cú bấm khác bị từ chối trước khi nhấn chuột hoặc bị huỷ trong trang; không có yêu cầu gửi nào được tạo.

### AC-05 — Tạm dừng và tiếp quản

- Given agent đang làm hoặc đang nghỉ
- When người bấm chuột, gõ phím vào trang, hoặc bấm Tạm dừng
- Then agent của cửa sổ đó dừng ngay, bỏ lượt dở, không để trang agent đang mở thay mất trang người vừa gõ, giữ hội thoại để cửa sổ khác không chen vào, chỉ chạy lại khi người bấm Tiếp tục; cửa sổ khác không bị ảnh hưởng. "Chạy tất cả" không chạy lại cửa sổ người đã dừng riêng hay đang tiếp quản; cửa sổ có người đang dùng, kể cả tab người tự mở, thì không bị đóng; cửa sổ người đã đóng thì không tự mở lại.

### AC-06 — Tham số sai và lỗi lặp lại (ca lỗi)

- Given địa chỉ không phải workspace, không phải https, tham số ngoài khoảng; hoặc máy chủ lỗi liên tục
- When chạy
- Then tham số sai bị từ chối trước khi mở Chrome; năm lượt lỗi liên tiếp thì cửa sổ dừng và chờ người.

### AC-07 — Không làm trùng

- Given nhiều cửa sổ cùng vai
- When cùng xem danh sách hội thoại
- Then mỗi hội thoại chỉ một cửa sổ nhận; đã có nháp mở thì không soạn thêm, kể cả khi người vừa lưu nháp trong lúc AI soạn (máy chủ kiểm); không có tin mới thì không đọc lại; AI tắt hoặc hết ngân sách thì mọi cửa sổ nghỉ nhờ AI 30 phút; trong lúc đó mỗi hội thoại chỉ được đọc một lần; vừa trả lời xong mà khách chưa nhắn thêm thì không soạn nữa; người lưu hoặc gửi bản của mình thì nháp AI chưa ai sửa bị đóng; AI lỗi với riêng một hội thoại thì chỉ hội thoại đó bị lùi giờ, lỗi 3 lần thì để người trả lời; hai hội thoại khác nhau lỗi liên tiếp thì AI nghỉ chung, xong thử hội thoại khác trước.

### AC-08 — Mở một lần là chạy, mở lần nữa không báo lỗi

- Given Companion đã chạy một lần với các tuỳ chọn
- When chạy `npm run companion` không kèm gì, hoặc chạy khi đang có một Companion
- Then lần sau dùng lại địa chỉ, số cửa sổ, zoom, nhịp, giờ, vai và proxy không mật khẩu; không nhớ mật khẩu proxy và `--no-proxy`; điều gõ lần này thắng; `--reset` quên hết. Đang chạy rồi thì các cửa sổ được đưa lên trước, không mở thêm.

### AC-09 — Phóng to một cửa sổ

- Given các cửa sổ đang chia lưới
- When người bấm "Phóng to" rồi "Về lưới" trên thanh của một cửa sổ
- Then cửa sổ đó chiếm vùng làm việc của màn hình rồi trở về đúng ô; mỗi lúc chỉ một cửa sổ phóng to; hai nút này không tính là tiếp quản.

## 3. Ca biên

| Nhóm                  | Ca                                                | Hành vi                                                                                                             | AC           |
| --------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------ |
| Rỗng/null             | chưa có hội thoại, tin hay bài                    | ghi "không có … mới", nghỉ rồi xem lại                                                                              | AC-07        |
| Cực đại/độ dài        | tin rất dài; chạy nhiều ngày; danh sách dài       | đọc tối đa 45 giây một mục; trí nhớ giữ 5.000 mục gần nhất; mỗi lượt lật tối đa 5 trang, tức 150 hội thoại mới nhất | AC-03, AC-07 |
| Trùng lặp/idempotency | hai cửa sổ cùng chọn một hội thoại; khởi động lại | chỉ một cửa sổ giữ; nháp đang mở chặn soạn thêm                                                                     | AC-07        |
| Song song             | người và agent cùng thao tác một cửa sổ           | người thắng: agent dừng, cú bấm lệch đích bị huỷ                                                                    | AC-04, AC-05 |
| Mất mạng giữa chừng   | mất mạng khi hỏi bản Chrome; máy chủ chớp mất     | dùng bản đã tải; lượt lỗi được thử lại, năm lần thì dừng                                                            | AC-02, AC-06 |
| Thời gian/múi giờ     | ca qua nửa đêm, đúng giờ kết thúc, đổi giờ mùa hè | theo giờ máy người dùng; đúng giờ kết thúc là nghỉ                                                                  | AC-03        |
| Quyền                 | thành viên không được trả lời; phiên hết hạn      | báo thiếu quyền; hết phiên thì chờ đăng nhập lại; quyền vẫn do máy chủ kiểm                                         | AC-01, AC-04 |
| Tiền/đơn vị           | không có tiền                                     | không áp dụng — Companion không đọc hay tính số tiền                                                                | AC-04        |

## 4. Dữ liệu và bảo mật

- Hồ sơ Chrome ở `~/.x-workspace/companion/profile`, quyền 0700, chứa cookie phiên. Không lưu mật khẩu, tắt lời mời lưu mật khẩu.
- Terminal chỉ in số cửa sổ, vai và kết quả; không in tên hay nội dung khách. Trí nhớ mục đã xem chỉ nằm trong RAM.
- Không có điểm cuối, bảng hay quyền mới ở máy chủ. Máy chủ chỉ thêm một phép kiểm: một hội thoại không có nháp AI nằm cạnh nháp của người. Mọi thao tác đi qua giao diện với quyền của người đăng nhập.

## 10. Câu hỏi mở

- [x] Agent chạy trên trang của nền tảng hay chỉ trong X-Workspace — Đã quyết: D-178.
- [x] Lấy Chrome mới nhất từ đâu — Đã quyết: D-179.

## 12. Truy vết

Hàm thuần và chốt cho phép: `tests/companion/companion.test.ts`. Trình duyệt thật: `e2e/companion.spec.ts`. Khoá khi tạo nháp: `tests/actions/drafts.pg.test.ts`. Việc tải Chrome thật từ Google và năm lỗi liên tiếp thì dừng chưa có test tự động.

## Thay đổi

| Ngày       | Thay đổi          |
| ---------- | ----------------- |
| 2026-12-24 | Tạo spec (D-178). |
| 2026-12-25 | AC-08, AC-09.     |
