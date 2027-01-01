# Nguồn và giấy phép của ảnh/minh hoạ (UX-VISUAL-007)

Mọi tệp ảnh trong `public/` và `docs/assets/` phải có đúng một hàng dưới đây; `tests/config/design-system.test.ts` so khớp 100% và đỏ khi thiếu hoặc thừa. Không có ảnh do AI tạo (nếu thêm: ghi cột Ghi chú `AI tạo` và gắn nhãn trong giao diện).

| Tệp                                         | Nguồn                                      | Giấy phép / quyền dùng                                                  | Ghi chú                                                                             |
| ------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `docs/assets/donate-vietqr-techcombank.png` | Mã VietQR của chủ dự án (tài khoản ủng hộ) | Tài sản của chủ dự án, dùng trong tài liệu                              | Chứa thông tin tài khoản ngân hàng đã công khai có chủ ý; không dùng trong ứng dụng |
| `public/file.svg`                           | Mẫu `create-next-app` (Next.js, Vercel)    | MIT (Next.js)                                                           | Chưa dùng trong giao diện; đề xuất gỡ                                               |
| `public/globe.svg`                          | Mẫu `create-next-app` (Next.js, Vercel)    | MIT (Next.js)                                                           | Chưa dùng trong giao diện; đề xuất gỡ                                               |
| `public/next.svg`                           | Logo Next.js trong mẫu `create-next-app`   | MIT cho mã mẫu; logo là nhãn hiệu của Vercel (chưa xác minh điều khoản) | Chưa dùng trong giao diện; đề xuất gỡ                                               |
| `public/vercel.svg`                         | Logo Vercel trong mẫu `create-next-app`    | Nhãn hiệu của Vercel (chưa xác minh điều khoản)                         | Chưa dùng trong giao diện; đề xuất gỡ                                               |
| `public/window.svg`                         | Mẫu `create-next-app` (Next.js, Vercel)    | MIT (Next.js)                                                           | Chưa dùng trong giao diện; đề xuất gỡ                                               |

Geist và Geist Mono © 2024 The Geist Project Authors. Các bản WOFF2 trong `public/fonts/` được giữ nguyên từ bản build Next.js của dự án qua Google Fonts ngày 2027-01-01. Các dải Unicode trong `app/globals.css` đi kèm đúng từng tệp. Xem [Geist](https://github.com/google/fonts/tree/main/ofl/geist), [Geist Mono](https://github.com/google/fonts/tree/main/ofl/geistmono) và [giấy phép SIL OFL 1.1](../../public/fonts/OFL.txt).
