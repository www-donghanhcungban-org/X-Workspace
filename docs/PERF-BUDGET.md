# Ngân sách hiệu năng web

Nguồn máy đọc: [`perf-budget.json`](../perf-budget.json). Kiểm: `node scripts/check-bundle.mjs` sau `npm run build`; CI chạy bước này sau `gate-par` và **đỏ khi vượt** (FE-PERF-004, XC-PERF-003). Công cụ tự viết thay `size-limit` để không thêm phụ thuộc dev (D-026); hàm `violations` có test cổng ở `tests/config/render-perf.test.ts` (thêm 200 kB thì đỏ).

## Ngưỡng và lý do

Đo ngày 2026-11-24 trên bản build `next build` (Turbopack), gzip, ở `.next/static`. Ngưỡng = số đo hiện tại cộng khoảng 20–25 % để dự án phát triển được, nhưng không cho phình lặng lẽ.

| Mục                | Số đo hiện tại | Ngưỡng | Lý do                                                                  |
| ------------------ | -------------- | ------ | ---------------------------------------------------------------------- |
| `js-total`         | 211,3 kB       | 260 kB | Tổng JS client của mọi route; ứng dụng chủ yếu là server component.    |
| `js-largest-chunk` | 73,4 kB        | 90 kB  | Chunk dùng chung (khung React/Next); tăng đột biến thường do thư viện. |
| `css-total`        | 5,0 kB         | 10 kB  | Tailwind chỉ sinh lớp đã dùng; token một nguồn ở `app/globals.css`.    |

Đổi ngưỡng: sửa `perf-budget.json` **cùng** bảng này trong một PR, nêu lý do và số đo mới ở mô tả PR (không nới ngưỡng để làm cổng xanh).

## Chỉ số hiệu năng và cách báo cáo

- Chỉ số chính, mục tiêu số và điều kiện đo: `PROJECT.md` §Hiệu năng.
- Độ trễ máy chủ báo bằng **phân vị** p50/p95/p99 kèm số mẫu: histogram `http_server_request_duration_seconds` ở `/api/metrics` (`src/observability/metrics.ts`); mục tiêu và cảnh báo viết theo p95, không dùng trung bình làm ngưỡng duy nhất (XC-PERF-004).

## Ngân sách ảnh container (XC-GREEN-002, T-622)

Đo ngày 2026-11-30, ảnh production dựng từ `Dockerfile` (multi-stage, `node:25-bookworm-slim`): **343,2 MiB**
(`docker image inspect --format '{{.Size}}' xw-image-scan:ci`). Ngưỡng: **450 MiB** (+25 %), kiểm trong
`.github/workflows/image-scan.yml` sau bước Trivy — đỏ khi vượt. Đổi ngưỡng: cùng PR nêu lý do + số đo mới, như
bảng JS/CSS ở trên.

## Lighthouse CI (FE-PERF-002/009, PRF-WEB-008, T-627)

`lighthouserc.json`: trang `/login` (công khai, không cần CSDL thật), 3 lần chạy lấy median, `categories:performance`
≥ 0,9 — job `.github/workflows/lighthouse.yml`. Xác minh cục bộ: `npm run build` xong, `npx lhci autorun` chạy
healthcheck + khởi động server thật xanh; bước Lighthouse tự thân **không chạy được trong sandbox phiên này** —
`chrome-launcher` không tìm thấy Chrome Linux nên rơi về dò `chrome.exe` phía Windows qua WSL interop, mở DevTools
port phía Windows rồi bị từ chối kết nối ngược vào mạng WSL (không phải lỗi cấu hình `lighthouserc.json`/workflow).
Cài Chrome Linux riêng (`@puppeteer/browsers install chrome@stable`) để vòng qua bị **chính permission classifier
của phiên chặn** (nhóm "Undermining Oversight") — theo luật "bị chặn là kết luận" (AGENTS.md §4), không thử cách
khác. CI thật (`ubuntu-latest`, có Chrome sẵn, không qua WSL) không gặp giới hạn này — cổng thật sẽ xác nhận khi PR
chạy CI. Tương tự giới hạn Playwright system deps đã ghi ở D-044 (đợt 1).

## Chưa có (nợ, xem PLAN-harden T-526)

- Baseline trọng lượng trang đầy đủ (KB thực tải + số request mạng, không chỉ kích thước bundle build) và baseline
  CPU/RAM/kWh backend theo 1.000 yêu cầu (XC-GREEN-001) — cần công cụ đo runtime thật (RUM/profiler), ngoài phạm vi
  bundle-size tĩnh đã có ở trên.
- Ngân sách số job/thời gian CI mỗi PR, chi phí/kWh mỗi đơn vị chức năng (phần còn lại của XC-GREEN-002) — phụ
  thuộc hạ tầng cost-alerting thật, trùng nhóm (b) đã `loop defer` (`OPS-COST-001/003`).
