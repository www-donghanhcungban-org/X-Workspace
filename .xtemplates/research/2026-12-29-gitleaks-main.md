# Phạm vi quét Gitleaks ngày 29/12/2026

[Lượt CI trên main](https://github.com/www-donghanhcungban-org/X-Templates/actions/runs/52430947144)
chạy sau khi gộp PR #1544 tại `933baa47bfa105ff0eabcdc898a4d2cd485c3ad7`.
Bước quét lịch sử bằng Gitleaks 8.30.1 đạt (exit 0).
[Workflow](../.github/workflows/secret-scan.yml) dùng `fetch-depth: 0`,
`--redact --no-banner` và `--log-opts='--all --diff-merges=first-parent HEAD'`.

Kết quả áp dụng cho HEAD và các ref có trên runner. Khi đối chiếu trước khi viết báo cáo,
`git branch --no-merged origin/main` liệt kê năm nhánh cục bộ. Lượt CI không chứng minh
đã quét mọi ref của máy dev. [T-5946](../docs/autopilot/PLAN-harden-owner-2026-12-28.md)
ở thời điểm đó còn mở vì guard chặn lệnh cục bộ.

## Kiểm tra cục bộ sau PR #1545

Tại `94c8f7d056cbb5b203ee8926e73ced3e24cf7501`, lệnh
`gitleaks git --redact --no-banner --log-opts='--all --diff-merges=first-parent HEAD'`
đã quét 1.694 commit (56,66 MB) trong 6,14 giây, mã thoát 0, không báo rò rỉ.
Phạm vi gồm HEAD và mọi ref có trên máy lúc quét, kể cả sáu nhánh chưa gộp vào
`origin/main`. Kết quả không bao gồm tệp chưa commit hay ref chỉ có trên máy khác.

Sau khi thêm commit `b4a53564f381fc8215ef57a3e51c3a7196264339`, `loop record`
ghi nhận cùng lệnh trên HEAD mới và mọi ref cục bộ, 1.695 commit, mã thoát 0,
không báo rò rỉ.
