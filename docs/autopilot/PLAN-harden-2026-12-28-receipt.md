# Giữ biên nhận đăng bài

- [x] `T-685` Tách lỗi đăng khỏi lỗi lưu kết quả. Khi đã có biên nhận, giữ mã để đối soát nếu còn ghi được. Khi chưa xác minh, không báo thất bại chắc chắn hay tự đăng lại. Thử lỗi DB ngay sau phản hồi và sau khi worker khởi động lại (nguồn: audit:AUD-CODE-076; files: src/posts/service.ts, tests/posts/, docs/specs/) — Gate: `npx vitest run tests/posts/service.test.ts -t AUD-CODE-076`
