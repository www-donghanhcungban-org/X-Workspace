# Kiểm ghép nâng và lùi ngày 28/12/2026

**T-5943 đạt trên kho tạm.** Sau #1536 (`9ff469c2`) và #1537 (`9832e4a3`), cây của main trùng cây
đã kiểm ở `7c1040c9`. Lệnh `git diff --exit-code 7c1040c9 9832e4a3` trả 0.

| Ca | Trước sửa | Sau sửa |
|---|---|---|
| T-5941 · thẻ 1.0.0, CLI in 11.0.0 | Diễn tập trả 0 | Trả 1 tại bước đọc phiên bản |
| T-5941 · chỉ giữ dòng đánh dấu trong PROGRESS.md | Diễn tập trả 0 | Trả 1 khi so toàn bộ byte |
| T-5942 · áp lại sau khi sao chép dự án và biên nhận | Nhận giao dịch cũ, trả 0 | Trả 2 với `STALE_PLAN`, giữ nguyên tệp và biên nhận. Ở gốc ban đầu trả cùng giao dịch |

Trên `7c1040c9`, chạy `python3 -m unittest tests.test_release_states.RollbackDrillTest tests.test_upgrade_rehearsal`
với TMPDIR riêng ngoài /tmp được 78/78, exit 0. Ca thiếu thẻ đòi diễn tập trả 1. Một lượt trước đó ở thư mục tạm
mặc định có lỗi Git khi thử phục hồi ngoài repo. Ca ấy qua khi chạy riêng trên cả mã gốc lẫn nhánh sửa, chưa rõ nguyên nhân.

`python3 scripts/xt_rollback_drill.py` trả 0 trên cả hai cây, lùi về thẻ `v3.52.0`.
CLI cũ báo phiên bản `3.52.0`, nhãn khớp, mã CLI và guard trùng bản cũ, PROGRESS.md trùng từng byte với trước khi lùi.
Diễn tập cài lại bằng thẻ trên dự án tạm. [Hoàn nguyên commit tại x-shop](2026-12-28-upgrade-x-shop.md) vẫn chưa được xác minh.
Giữ điều kiện thử và thứ tự kho theo [kế hoạch](../docs/autopilot/PLAN-harden-owner-2026-12-28.md).
