# Diễn tập nâng x-shop ngày 28/12/2026

**Dừng trước commit.** Chưa chứng minh được hoàn nguyên. Giữ nguyên kho đích và chưa chuyển sang xboss. Phạm vi theo [D-1006](../docs/autopilot/PLAN-upgrade-2026-12-27.md), chỉ dùng bản sao và dữ liệu giả.

| Mốc | Giá trị |
|---|---|
| Bản sao sạch của x-shop | `386f469a8fc3f294375f64ab3865fab17934cffb`, nhánh master |
| Khung cũ | 3.51.0 (`12c010c0`) |
| Ứng viên | Cây nguồn `7a636bd3` ghi phiên bản 3.52.0, chưa ký cho cây này |
| Môi trường so sánh | Node 26.13.1, pnpm 10.28.0, `pnpm --filter @x-shop/domain install --frozen-lockfile --ignore-scripts`, 926 gói trên mỗi bản sao |

## Kết quả

| Phép kiểm | Trước | Sau |
|---|---|---|
| `pnpm --filter @x-shop/domain test` | 302/302, 20 tệp, exit 0 | 302/302, 20 tệp, exit 0 |
| `python3 .xtemplates/scripts/xt.py ci-check` | 12 workflow, exit 0 | 12 workflow, exit 0 |
| `python3 .xtemplates/scripts/xt.py doctor --json` | exit 0, cảnh báo nguồn, sandbox và blueprint | exit 0, có thêm cảnh báo hai tệp cần gộp |
| `pnpm lint` | 641 lỗi, exit 1 | 641 lỗi, exit 1 |
| Tính tiền bằng mô-đun thật trên Node 24.21.0 | 53.998 đồng | 53.998 đồng |

Dùng `packages/domain/src/money/money.ts` nhân 19.999 đồng với 3, tính giảm 1.000 điểm cơ bản được 5.999 đồng, chia số còn lại thành 18.000, 17.999 và 17.999 đồng. Tổng ba phần bằng số phải trả. Cả hai lần đều từ chối 0,1 đồng.

Lần chạy toàn kho ban đầu thiếu Vitest và dùng Node 24.21.0 ngoài dải yêu cầu. Sau khi cài riêng phần domain, cổng commit qua kiểm định dạng rồi dừng ở lint. Để tách tác động của việc nâng, chạy lại lint với Node 26.13.1 trên hai bản sao cùng SHA và cùng phạm vi cài đặt. Đầu ra giống hệt nhau sau khi thay đường dẫn gốc bằng cùng một nhãn. Chưa biết kết quả khi cài đầy đủ backend và storefront. Chưa chạy kiểm tích hợp, CI từ xa hay đo USD và token.

## Phạm vi ghi và điểm dừng

`python3 scripts/install.py <bản-sao>` trả 0. Diff đã đưa vào index gồm 101 tệp. `git diff --cached --exit-code -- .github apps packages PROGRESS.md AGENTS.md` trả 0. Bộ cài thêm hai tệp đề xuất `AGENTS.md.xtemplates-new` và `xt.yaml.xtemplates-new`. Phần cấu hình thêm biến tắt PowerShell và chú thích trong xt.yaml. Cài lần hai trả 0, `git diff --exit-code` trả 0 và `git ls-files --others --exclude-standard` rỗng.

Không có commit nâng để revert. Khi thử khôi phục những tệp đã đưa vào index, PreToolUse chặn thao tác trên `.xtemplates` với mã `HOOK_BYPASS`. Không thử đường khác để thực hiện thao tác bị chặn. Cần môi trường được phép kiểm hoàn nguyên, giữ hook hoạt động. Trước khi triển khai tiếp, cài đủ phụ thuộc, chạy lại bộ kiểm ở cả hai mốc, xác minh commit nâng và commit hoàn nguyên, cài lại hook cũ và so với mốc ban đầu.
