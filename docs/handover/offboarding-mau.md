# Mẫu checklist thu hồi quyền khi người rời dự án (PM-HANDOVER-005)

Sao chép file này thành `offboarding-<tên>.md`, điền khi có người rời dự án (đổi vai trò, nghỉ việc, hết hợp đồng). Quyền phải thu hồi **trong ngày rời**, không trễ hơn.

- Người rời: `<tên>`
- Ngày rời (có hiệu lực): `<YYYY-MM-DD>`
- Người thực hiện thu hồi: `<tên>`

## Checklist (tick kèm ngày thật khi đã làm)

| Dịch vụ                              | Hành động thu hồi                                           | Đã làm (ngày) |
| ------------------------------------ | ----------------------------------------------------------- | ------------- |
| GitHub (tổ chức/repo)                | gỡ khỏi tổ chức hoặc hạ quyền truy cập repo                 | `[ ]`         |
| Cloud/hạ tầng triển khai (nếu có)    | thu hồi quyền SSH/console, xoá khoá truy cập                | `[ ]`         |
| Postgres (vai trò CSDL)              | `DROP ROLE`/đổi mật khẩu vai trò người đó từng dùng         | `[ ]`         |
| Kho secret dùng chung                | gỡ khỏi danh sách thành viên có quyền đọc                   | `[ ]`         |
| Dashboard giám sát/log (nếu có)      | gỡ tài khoản                                                | `[ ]`         |
| SocialAPI / nhà cung cấp mạng xã hội | gỡ khỏi danh sách người quản trị kết nối (nếu có)           | `[ ]`         |
| Tên miền / registrar                 | gỡ khỏi danh sách quản trị tên miền                         | `[ ]`         |
| Secret người đó từng thấy được       | xoay (rotate) toàn bộ, ghi vào [`accounts.md`](accounts.md) | `[ ]`         |

## Xác nhận cuối

- [ ] `gh api orgs/<org>/members` không còn tên người rời.
- [ ] Không còn secret nào người đó từng thấy mà chưa xoay.
- [ ] Bản sao file này (đã điền) lưu lại cùng ngày thực hiện, không xoá sau khi xong.
