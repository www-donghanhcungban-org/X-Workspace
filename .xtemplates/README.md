# .xtemplates/ — công cụ quy trình của X-Workspace

Công cụ quy trình **thuộc dự án X-Workspace**, tiếp quản ngày 2026-11-22 (ADR-0003). Tách từ phiên bản v3.35.0 của dự án X-Templates (https://github.com/www-donghanhcungban-org/X-Templates), commit `38698d4`; phiên bản hiện tại ghi trong `VERSION`.

- Sửa như mã của dự án: qua PR, cổng (`dev-task.sh gate-fast`, CI) và lý do trong commit khi chạm cổng/hook. Không còn `install.py`/`xt.py upgrade` quản lý; không chạy `install.py` đè lên thư mục này.
- `scripts/` — công cụ chạy được (`xt.py`, `dev-task.sh`, …), cần CPython 3.15.x (`uv python install 3.15`; CI ghim 3.15.2).
- `framework/` — thư viện yêu cầu (ID trong `BLUEPRINT.md`, mẫu tài liệu). `research/` — ghi chép nghiên cứu gốc.
- Tên thư mục `.xtemplates/` được giữ có chủ đích: `xt.py` nhận diện gốc dự án và guard bảo vệ hàng rào theo đúng đường dẫn này (ADR-0003 §Quyết định).
- Lấy bản sửa từ X-Templates: chép tay từng commit qua PR, ghi SHA nguồn trong mô tả commit.

## Đồng bộ xw-3

Nguồn: [X-Templates v3.39.0](https://github.com/www-donghanhcungban-org/X-Templates/releases/tag/v3.39.0),
commit `943ba624ae67c02af171ca84cedc4b6144f806c9`, xác minh attestation bằng `xt.py release-verify`.
Lấy phần thay đổi về cổng commit và mở PR nháp, trần reviewer, sổ lát, chờ việc nền, phân tích ký hiệu và
khay CPU. Bộ cài, công cụ đóng gói bản phân phối khung, metadata quản lý bản cài và cấu hình upstream
nằm ngoài phạm vi đồng bộ theo ADR-0003. Quyết định D-053 ghi phạm vi và đường lùi.

## Đồng bộ xw-4 (đang review)

Ứng viên lấy delta từ `943ba624ae67c02af171ca84cedc4b6144f806c9` tới `89a9127f5295dc57ae9061bc9f132aa319211f8a` trên nhánh main X-Templates (chưa phải release). Giữ cơ chế tiếp quản và các ngoại lệ review của X-Workspace; xem ADR-0012 và PROGRESS.md. Nhãn xw-4 xác định ứng viên của dự án; PR vẫn cần CI và review độc lập trước merge.
