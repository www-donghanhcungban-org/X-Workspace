---
title: Kiểm thử bản dev của dự án bằng trình duyệt
kind: index
updated: 2026-12-17
---

# Kiểm thử bản dev

Từ gốc repo với mã đã commit, chạy lệnh sau trên Linux x86_64 có CPython 3.15, Node 24 và Docker Compose v2. Lần đầu cần mạng để tải phụ thuộc, Chromium và image. Cổng 4317 trên loopback cần trống hoặc thuộc bản dev hiện tại của dự án.

```bash
bash tests_e2e/preview.sh
```

Lệnh tạo venv tạm, dựng artifact, triển khai ứng dụng và PostgreSQL, rồi mở Chromium. Bài kiểm trong `tests_e2e/pack_preview.py` đăng nhập, tạo ghi chú và đọc lại đúng ID qua một phiên trình duyệt mới. Khi đạt, kết quả nằm ở `dist/preview-browser.json`, kèm digest để đối chiếu với `docs/ops/DEPLOYS.json`. Tham số `--output FILE` đổi nơi lưu. Khi chạy lại, lệnh lưu bản kết quả trước ở file có đuôi `.previous.*`.

Mở <http://127.0.0.1:4317/> sau khi kiểm thử để dùng bản dev. Chạy `node scripts/dev-preview.mjs credentials` ở terminal riêng để xem tài khoản và `node scripts/dev-preview.mjs stop` để dừng dịch vụ.

Workflow `.github/workflows/dev-preview.yml` gọi cùng lệnh trên pull request và cho phép chạy thủ công bằng **Actions → dev-preview → Run workflow**. Artifact `dev-preview-evidence` chứa kết quả browser và receipt. Để chỉ chạy thủ công, bỏ sự kiện `pull_request` trong workflow của dự án.


## Prototype giao diện (chưa cần backend)

`python tests_e2e/pack_prototype.py` tự khởi động `node prototype/server.ts` trên một cổng loopback trống và đi luồng demo bằng Chromium ở 1280 và 390 CSS px: tài khoản lạ bị từ chối, đăng nhập demo, tạo ghi chú, tải lại, đặt lại, rồi các kịch bản rỗng, lỗi và đang tải. Bài kiểm đỏ khi trang gọi `/v1` qua mạng, gọi ra ngoài origin, báo lỗi console hoặc tràn ngang. Không cần Docker hay PostgreSQL; cần Node 24 và Playwright cài theo `requirements.txt`.

Thêm `--evidence THU_MUC_MOI` để lưu ảnh từng trạng thái và `manifest.json` (SHA-256 của ảnh và của các tệp trong `src/notes-ui/`, `prototype/`). Ghi SHA-256 của manifest vào `docs/design/DESIGN-BASELINE.md` khi trình duyệt thiết kế.

## Ma trận giao diện của starter

Repo khung chạy `python3 tests_e2e/pack_ui.py` sau khi cài Playwright theo tệp khoá và khởi chạy Chromium bằng `prepare-chromium.sh`. Runner dựng starter trong thư mục tạm, kiểm [cặp tương phản](../src/notes-ui/contrast-pairs.txt) và mở UI ở 1280, 390, 320 CSS px. Chromium đi hết các bước bằng bàn phím. Bản kiểm lưu ảnh và kết quả axe của trang đăng nhập, đang tải, rỗng, lỗi và lưu thành công. Trang được phục vụ kèm đúng CSP đọc từ `src/notes-ui.ts`; vi phạm CSP hoặc luật axe chưa kết luận được là đỏ. Ba đối chứng cố ý gây tràn ngang ở 320 px, xóa nhãn trường email và viết style thẳng trong thẻ.

Trên starter đã scaffold, `python3 tests_e2e/pack_preview.py --ui-matrix THU_MUC_MOI --axe TEP_AXE_DA_GHIM` chạy ma trận trên HTML/CSS/JS của starter với phản hồi API xác định. Lệnh `--output FILE` ở trên vẫn chạy trên bản dev đã triển khai thật và ghi biên nhận riêng.
