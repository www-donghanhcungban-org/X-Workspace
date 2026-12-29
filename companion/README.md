# X-Workspace Companion

Mở 4–8 cửa sổ Chrome chia đều màn hình. Mỗi cửa sổ là một agent tự làm việc trên X-Workspace theo nhịp ngẫu nhiên như người. Agent soạn nháp, còn gửi tin luôn do bạn bấm.

## Chạy

Cần Node.js 22.18 trở lên và mã nguồn dự án đã `npm ci`. Mở trang Tổng quan của workspace, chép địa chỉ rồi chạy:

```bash
npm run companion -- --url https://may-chu/app/<mã workspace> --windows 8 --proxy http://may-proxy:8888
```

Companion nhớ các tuỳ chọn, nên các lần sau chỉ cần `npm run companion`. Gõ lại tuỳ chọn nào thì tuỳ chọn đó được thay; `--reset` để quên hết. Mật khẩu proxy và `--no-proxy` không được nhớ. Nếu dùng `--reset` kèm tuỳ chọn sai, Companion báo lỗi và giữ cấu hình cũ. Đang chạy rồi mà chạy lần nữa thì các cửa sổ đang có được gọi lên.

Lần đầu Companion tải Chrome bản ổn định mới nhất, rồi chờ bạn đăng nhập ở một cửa sổ bất kỳ. Các lần sau không phải đăng nhập lại, cho tới khi hết phiên.

| Tuỳ chọn       | Mặc định           | Ý nghĩa                                                                      |
| -------------- | ------------------ | ---------------------------------------------------------------------------- |
| `--windows`    | 4                  | Số cửa sổ, 4 đến 8                                                           |
| `--zoom`       | 50                 | Mức zoom trang, phần trăm                                                    |
| `--rest`       | `45s-8m`           | Khoảng nghỉ ngẫu nhiên giữa hai lượt                                         |
| `--hours`      | mọi lúc            | Chỉ làm trong giờ này theo giờ máy, vd `08:00-18:00`                         |
| `--roles`      | chia sẵn theo số ô | Vai từng cửa sổ: `replies` soạn nháp, `inbox` trực hộp thư, `posts` bài đăng |
| `--max-cycles` | không giới hạn     | Mỗi cửa sổ làm chừng này lượt rồi dừng                                       |

## Proxy/VPN

Mặc định Companion bắt buộc có proxy: mọi kết nối của Chrome, kể cả việc tải Chrome, đi qua đó. Proxy hỏng thì các cửa sổ dừng, không nối thẳng.

- Đặt bằng `--proxy http://máy:cổng` (nhận cả `https://` và `socks5://`).
- Proxy có mật khẩu thì đặt ở biến `XW_COMPANION_PROXY`, để mật khẩu không hiện trong danh sách tiến trình.
- Companion nhớ riêng proxy cho X-Workspace trên máy này và proxy cho máy chủ xa. Khi đổi đích, nếu chưa đặt proxy cho máy chủ xa, hãy nhập lại `--proxy`.
- Khi dùng `XW_COMPANION_PROXY`, Companion quên proxy cũ của đích đang mở và không ghi giá trị biến ra đĩa. Lần sau cần tiếp tục đặt biến hoặc chọn lại proxy.
- Tắt bằng `--no-proxy`. Dùng cách này khi cả máy đã nối VPN.
- X-Workspace chạy ngay trên máy này (`localhost`) thì không cần proxy.

## Điều khiển

- Thanh đen trên mỗi cửa sổ cho biết agent đang làm gì và có nút **Tạm dừng**, **Dừng tất cả**.
- **Phóng to** cho một cửa sổ chiếm cả màn hình để bạn xem kỹ; **Về lưới** trả nó về chỗ cũ. Bấm hai nút này không làm agent dừng.
- Bấm chuột hoặc gõ vào trang là bạn tiếp quản cửa sổ đó: agent dừng ngay. Xong việc thì bấm **Tiếp tục**.
- **Chạy tất cả** không động tới cửa sổ bạn đã dừng riêng hoặc đang tiếp quản.
- Tab bạn tự mở trong Chrome này không có agent. Khi bạn đang dùng tab đó, Companion không đóng trình duyệt để cập nhật.
- Cửa sổ bạn đã đóng thì không tự mở lại cho tới lần chạy sau.
- Ở terminal: `p` tạm dừng hoặc chạy tiếp tất cả, `q` thoát.

## Giới hạn

- Proxy là để đi qua mạng riêng của bạn, không phải để che việc tự động hoá.
- Agent chỉ thao tác trong X-Workspace, không mở Facebook, Zalo hay trang khác.
- Agent soạn nháp chỉ xem 150 hội thoại mới nhất.
- Soạn nháp cần AI đã bật ở máy chủ (`AI_BASE_URL`).
- Máy phải bật và không ở màn hình khoá để bạn theo dõi được.

## Dữ liệu trên máy

Mọi thứ nằm ở `~/.x-workspace/companion`: `chrome/` là trình duyệt, `profile/` là phiên đăng nhập, `settings.json` là tuỳ chọn đã nhớ (không có mật khẩu proxy; `--max-cycles` và `--no-proxy` không được nhớ; proxy `127.0.0.1` đã dùng cho máy chủ xa không tự áp cho X-Workspace chạy trên máy này), trên Linux và macOS, `control.sock` là kênh cục bộ để lần chạy sau gọi cửa sổ lên. Ai đọc được `profile/` thì dùng được phiên của bạn. Xoá thư mục này là gỡ sạch.

## Khi gặp lỗi

- **Có một Companion khác đang chạy:** đóng tiến trình cũ trước.
- **Linux báo lỗi sandbox** (Ubuntu 23.10 trở lên chặn): cho phép user namespace cho Chrome của Companion. Chỉ đặt `XW_COMPANION_NO_SANDBOX=1` trong container thử nghiệm.
- **Các cửa sổ chồng lên nhau trên Linux:** phiên Wayland cần có XWayland để Companion chia được màn hình.
- **Cửa sổ dừng vì lỗi lặp lại:** xem lý do ở terminal, sửa rồi bấm **Tiếp tục**.

### Gọi lại cửa sổ trên Windows

Tắt Companion trước khi nâng cấp từ bản dùng named pipe hoặc khi quay về bản đó. Hai phiên bản dùng kênh khác nhau nên không nhận ra nhau.

Bản đang chạy giữ khoá SQLite trên `control.windows.lock`. Lần chạy tiếp theo tạo một tệp rỗng trong `control.windows.requests/`. Cứ 250 ms, bản đang chạy kiểm tra yêu cầu mang đúng mã phiên trong `control.windows.owner`, gọi hiện cửa sổ rồi xoá tệp để xác nhận đã nhận. Bên gửi chờ khoảng 5 giây, thử lấy lại khoá nếu chủ đã thoát và báo lỗi nếu hết hạn. Phiên mới bỏ qua yêu cầu của phiên cũ. Windows nhả khoá khi tiến trình kết thúc. Tệp khoá có thể còn trên đĩa. Không xoá tệp này khi Companion đang chạy.

Giữ thư mục dữ liệu trong hồ sơ cá nhân trên ổ cục bộ, không cấp quyền ghi cho người dùng khác. Các tệp kế thừa quyền thư mục Windows. Kiểm tra cơ chế này bằng `node tests/companion/windows-control.mjs` với các thư mục thử tạm.
