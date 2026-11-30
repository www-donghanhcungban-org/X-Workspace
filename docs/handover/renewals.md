# Phụ thuộc có hạn — theo dõi gia hạn (PM-HANDOVER-009)

Mọi phụ thuộc có ngày hết hạn (domain, chứng chỉ, license, gói SaaS, khoá API, thẻ thanh toán) liệt kê ở đây, kèm ngày hết hạn và chủ gia hạn. Nhắc trước hạn ≥ 30 ngày (lịch hoặc CI — xem ghi chú từng dòng).

| Phụ thuộc                                            | Ngày hết hạn                                   | Chủ gia hạn             | Cách nhắc trước hạn                                                                                                                                 |
| ---------------------------------------------------- | ---------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tên miền (production)                                | (chưa áp dụng — chưa có bản triển khai thật)   | người triển khai        | registrar thường tự gửi email trước hạn; xác nhận bật tự động gia hạn khi triển khai thật                                                           |
| Chứng chỉ TLS (production)                           | (chưa áp dụng — chưa có bản triển khai thật)   | người triển khai        | dùng ACME/Let's Encrypt tự động gia hạn (90 ngày/chu kỳ) — không cần nhắc tay nếu bật đúng; kiểm bằng chứng ở `docs/RUNBOOK.md` khi triển khai thật |
| SocialAPI (gói dịch vụ)                              | (chưa áp dụng — chưa có hợp đồng thật, RK-001) | chủ dự án               | theo dõi email nhà cung cấp; thêm ngày thật vào dòng này khi có hợp đồng                                                                            |
| Cổng AI (nếu bật, tuỳ chọn)                          | (chưa áp dụng — tắt mặc định, ADR-0005)        | chủ dự án               | theo dõi hạn mức/hợp đồng nhà cung cấp AI nếu bật                                                                                                   |
| `package.json` / `package-lock.json` (phụ thuộc npm) | không có hạn cố định — theo dõi liên tục       | phiên autopilot/bảo trì | Dependabot (`.github/dependabot.yml` nếu có) + `/maintain` định kỳ, không phải lịch ngày cụ thể                                                     |

## Khi thêm phụ thuộc có hạn mới

Mỗi khi thêm một dịch vụ/license/khoá có ngày hết hạn (hợp đồng SaaS, chứng chỉ không tự gia hạn, thẻ thanh toán công ty): thêm một dòng vào bảng trên NGAY khi ký/mua, không để "làm sau" — ghi ngày hết hạn thật, chủ gia hạn, cách nhắc. Dự án hiện chưa triển khai thật (chưa có hợp đồng/thẻ thanh toán thật) nên bảng trên toàn placeholder; chủ dự án điền ngày thật khi triển khai thật (xem AGENTS.md §6, việc cần người: dịch vụ trả phí/khoá thật).
