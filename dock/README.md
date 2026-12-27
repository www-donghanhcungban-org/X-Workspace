# X-Workspace Dock · Windows 11 x64

Dock là cửa sổ điều khiển tùy chọn của Companion. Dữ liệu mẫu chỉ có trong chế độ xem thử. Không cần quyền quản trị, không thay taskbar hoặc nhận phím tắt hệ thống.

## Gói Windows đã giải nén

- **Test.cmd** mở nhanh cửa sổ Win32 với 4 ô mẫu, thử tiếp quản, dừng, chạy lại và thu gọn rồi tự đóng. Kết quả OK kèm thời gian tạo cửa sổ tính từ trong ứng dụng. Không cần quyền quản trị, Chrome hoặc mạng.
- **Demo.cmd** mở Dock với bốn ô mẫu, không đăng nhập. Chọn ô để thấy trạng thái tiếp quản. Bấm Về lưới để đặt lại mẫu. CPU, RAM và lưu lượng mạng là dữ liệu máy đang chạy.
- **Start.cmd** hỏi địa chỉ trang Tổng quan dạng https://máy-chủ/app/UUID. Chọn 4–8 cửa sổ, nên bắt đầu với 4. Các lần sau có thể dùng lại thông số. Với máy chủ xa, cấu hình proxy đúng chính sách Companion. Không nhập khóa AI, cookie hoặc mật khẩu vào URL. Chrome for Testing được tải riêng lần đầu và kiểm tra cập nhật định kỳ.
- Đăng nhập trong cửa sổ Chrome, không đăng nhập vào thanh. Đóng bản Companion đang chạy trước khi đổi tùy chọn. Bấm q ở terminal để kết thúc phiên. Nếu đã dùng bản khác, cấu hình và profile trong thư mục người dùng được dùng chung.
- Đóng thanh chỉ đóng Dock. Trạng thái đã dừng được giữ lại. Dùng thanh trong Chrome để lấy lại quyền. Không xóa thư mục profile nếu muốn giữ đăng nhập. Không chia sẻ profile.
- Với máy đã dùng VPN toàn hệ thống và chủ động tắt proxy ứng dụng, dùng đúng tùy chọn Companion hiện hành qua PowerShell. Tắt proxy không được ghi nhớ.

## Dựng từ mã nguồn

Node 22.18+ hoặc 24 và Rust stable MSVC kèm Visual Studio C++ Build Tools. Từ gốc dự án, chạy trong PowerShell.

```powershell
npm ci --ignore-scripts
cargo test --locked --manifest-path dock/Cargo.toml
cargo build --locked --release --manifest-path dock/Cargo.toml
.\dock\target\release\x-workspace-dock.exe --demo
npm run companion -- --dock --url https://may-chu/app/UUID --windows 4 --proxy http://may-proxy:8888
```

Thay URL, UUID và địa chỉ proxy bằng giá trị của anh. Nếu đã nhớ cấu hình, chỉ cần `npm run companion -- --dock`. Bỏ `--dock` để quay lại chế độ cũ. Máy không phải Windows hoặc thiếu EXE vẫn dùng được Companion. Kiểm tra mã bằng `npm test -- tests/companion` và `cargo clippy --locked --manifest-path dock/Cargo.toml --all-targets -- -D warnings`. Test Rust trên Windows có mở cửa sổ thử rồi tự đóng.

## Tạo lại gói Windows

Sau khi chạy npm ci và dựng Rust Release, dùng Python 3.11+ và tệp node-v24.24.0-win-x64.zip từ [Node.js](https://nodejs.org/dist/v24.24.0/). Lệnh sau kiểm tra mã băm Node, chỉ đóng gói các phụ thuộc cần dùng từ package-lock.json cùng giấy phép và kiểm tra ZIP. Chọn tên đích chưa tồn tại.

```powershell
python dock/package.py node-v24.24.0-win-x64.zip X-Workspace-Dock-0.1.0-win-x64.zip
```

## Cách đọc thanh

- Bấm nhãn XW để mở hoặc thu gọn. Dùng Tab, Enter, Space và Esc. Nút Màn chuyển thanh qua các màn hình có sẵn. Nút Về lưới khôi phục bố cục Chrome, không tự tiếp tục agent.
- “Ô cần xem” là tín hiệu từng cửa sổ, không cộng số lượt. Chọn một ô có dấu › để yêu cầu tạm dừng và gọi cửa sổ đó lên. Nếu Windows không cho đưa lên trước, chọn ô bằng tay. Chỉ bấm Tiếp tục ở chính ô đó sau khi xong. Kiểm lại hội thoại trước khi gửi, thao tác đã phát đi có thể vẫn hoàn tất.
- Dừng nhóm chỉ giữ ô đang chạy. Chạy lại chỉ nhả ô còn do Dock giữ. Ô đang tiếp quản, bị lỗi hoặc dừng riêng không bị chạy lại.
- Tổng máy chủ cần phiên bản web có route Dock. Dữ liệu được lấy qua Chrome hiện tại, chỉ đọc. Máy chủ cũ hoặc mất quyền sẽ báo chưa cập nhật. Số nháp mở loại trừ các nháp đã gửi, đang gửi, chờ hủy hoặc chưa rõ đã gửi. Số đối soát chỉ dành cho quản trị và chủ sở hữu. Hermes đếm tác vụ chưa kết thúc của đúng chủ sở hữu khi kênh bật trong workspace này. AI hiển thị số lượt không bị chặn trong 24 giờ và trần số lượt của workspace nếu cấu hình AI và được phép. Giới hạn byte và từng mục đích vẫn áp dụng riêng.
- Tốc độ mạng cộng cả hai chiều qua giao diện đang hoạt động ngoài loopback. Máy dùng VPN có thể đếm cả giao diện vật lý và ảo. Chỉ lấy mẫu hệ thống lúc mở bảng.
- Chưa ký số. Xác minh nguồn và mã băm của gói trước khi dùng, không tắt bảo vệ Windows. Kiểm tra trực quan, trình đọc màn hình và mức tài nguyên trên máy của anh trước khi dùng cho dữ liệu khách hàng.
