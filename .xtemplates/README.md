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

## Đồng bộ xw-3 (lần 2: v3.40.0)

Nguồn: [X-Templates v3.40.0](https://github.com/www-donghanhcungban-org/X-Templates/releases/tag/v3.40.0),
commit `b2184c9d2b934884ab6fd9d1660bb47ac3a67b46` (2026-12-11), hợp nhất ba phía với gốc v3.39.0 (`943ba624`). Chưa chạy
`xt.py release-verify` (attestation chưa xác minh). Quyết định D-097.

- Đã nhận: `scripts/` (mô-đun mới `xt_slots`, `xt_verify_pool`, `xt_progress`, `xt_cost_ingest`, `xt_merge_actor`, …;
  `xt_cpu_share`, `xt_resource_policy`, `xt_resource_registry` bị upstream thay bằng `xt_slots`/`xt_resource_baseline`),
  `framework/`, hook nhỏ (`session-start`, `subagent-*`, `permission-denied`, `post-tool-failure`, `pre-compact`) kèm đăng ký
  trong `settings.json`, agent và skill dự án đang dùng.
- Giữ vá riêng của dự án: `xt_release_binding.py` (tách khỏi `xt_flow.py`), chốt `--pr-json` ở `pr next`, mã AC
  `F-NNN/AC-NN` ở `xt_acceptance.py`, `xt.yaml` và bộ cổng npm.
- Chưa nhận: skill miền mới (`ui-*`, `ux-*`, …, nhắc tới trong `/ui-design`), gói `site-cms-ts`, `xt_pack.py`, `xt_eng/`,
  bộ cài, workflow upstream (trừ `pr-steward.yml`, xem dưới).
- **Bổ sung sau rà soát (cùng v3.40.0, upstream chưa có bản phát hành mới hơn):** lần đầu sót ba chỗ, đã vá:
  `.github/workflows/pr-steward.yml` lấy từ v3.40.0 (bộ lọc `issue_comment` đổi `xt-review v1` → `xt-review v`, nếu không
  bình luận `xt-review v2` do `pr reviewed` ghi bị bỏ qua; danh sách `workflows:` chỉnh theo dự án: bỏ `pack-web-api`, thêm 7 workflow có check trên PR mà upstream không có
  để steward được đánh thức khi chúng xong);
  `framework/11-autonomous-loop/orchestration-and-subagents.md` (bản cũ ghi sai effort/lượt của `reviewer-alt`; dòng
  `effort` nay ghi `reviewer` high, `reviewer-alt` xhigh theo agent thật — upstream còn ghi high, đã phản hồi về khung);
  skill `autopilot` thêm câu `loop wait` (ADR-0120).

## Đồng bộ xw-4 (hợp nhất vào xw-3 lần 2)

PR #101 ban đầu đồng bộ từ commit `89a9127f` của X-Templates (tổ tiên của `v3.40.0`, đã xác minh). Khi hợp nhất với
`main`, công cụ (`scripts/`, `dev-task.sh`, `settings.json`, skill `audit/autopilot/complete/ui-verify`) lấy theo
`v3.40.0` của main; phần của #101 được giữ: các skill miền mới (`ui-*`, `ux-*`…), tài liệu khung, chính sách phạm vi
review (ADR-0012, `merge_risk_paths` mở rộng và `immediate_review: off` trong `xt.yaml`), bước CI kiểm chính sách review
và runner e2e ghim `ubuntu-24.04`.

## Đồng bộ xw-5 (2026-12-17, D-174)

Ghép thay đổi từ v3.40.0 đến [v3.43.0](https://github.com/www-donghanhcungban-org/X-Templates/commit/2505dce98d12b7df54735a3963d7d09ca0042caf).
Đã xác minh nguồn bằng `python3 .xtemplates/scripts/xt.py release-verify --tag v3.43.0 --repo www-donghanhcungban-org/X-Templates`.
Guard tại ffbb7b43 đã trùng v3.40.0. Bản mới dùng guard v3.43.0 và bật QA-STATIC-022 trong CI.

Giữ chính sách review ADR-0012, đối chiếu báo cáo phát hành với checkout qua `xt_release_binding`,
quy ước nghiệm thu riêng và Vite 8.4.4 của mẫu web-api-ts (#197). Để quay về xw-4, revert toàn bộ PR này.

## Đồng bộ xw-6 (2026-12-25)

Ghép ba phía từ v3.43.0 đến [v3.51.0](https://github.com/www-donghanhcungban-org/X-Templates/commit/12c010c0dee397683fd3aa0c3e28f5de7267619c).
Đã xác minh nguồn bằng `python3 .xtemplates/scripts/xt.py release-verify --tag v3.51.0 --repo www-donghanhcungban-org/X-Templates`.

- Đã nhận: `scripts/`, `framework/` (thêm gói mẫu `web-app-ts`), hook, agent và skill dự án đang dùng. Guard xét thêm tool PowerShell và
  tool MCP cục bộ (`pre-mcp-local-guard.sh`); thiếu `python3` hoặc guard hỏng thì hook chặn thay vì cho qua (`fence.sh`).
- Giữ của dự án: `xt_release_binding.py`, hàm riêng ở `_lib.sh`, quyền trong `settings.json`, Vite 8.4.4 của mẫu web-api-ts (#197), chính sách
  review ADR-0012, `xt.yaml` và các workflow (riêng `pr-steward.yml` nhận thứ tự tìm `xt.py`).
- Chưa nhận: bộ cài và kiểu cài một tệp `xt.pyz`, `scripts/xt_eng/`, bước chờ CI và SBOM ở `release-tag.yml`, workflow riêng của repo khung.
- Chưa ghép lại `BLUEPRINT.md`: `doctor` cảnh báo thêm 11 mục, đổi chữ 10 mục. Làm ở PR riêng bằng `xt.py compose --refresh`.

Để quay về xw-5, revert toàn bộ PR này.

## Đồng bộ xw-7 (2026-12-27, D-185)

Ghép ba phía từ v3.51.0 đến [v3.52.0](https://github.com/www-donghanhcungban-org/X-Templates/commit/919b2e9b6e6798d3cf3ad2d2ee8cd89c047d7e13).
Đã xác minh nguồn bằng `python3 .xtemplates/scripts/xt.py release-verify --tag v3.52.0 --repo www-donghanhcungban-org/X-Templates`.

- Đồng bộ công cụ, thư viện, nghiên cứu, hook, agent và skill đang dùng. SessionStart dùng `session_context.py`.
  Gate đánh dấu log do test sinh ra. Giữ quyền dự án, chính sách review ADR-0012 và Vite 8.4.4 ở mẫu web-api-ts.
- Để chạy `autonomy-bench` trong bố cục dự án, dùng guard ở gốc và lấy riêng hàm thuần `merge_permissions` từ nguồn v3.52.0 (FB-011).
- Đặt `cleanup_after_merge: off` để chỉ dọn nhánh và worktree theo yêu cầu. Giữ phạm vi xw-6, tách việc làm mới blueprint sang PR riêng.

Để quay về xw-6, revert toàn bộ PR này.

## Đồng bộ xw-8 (2026-12-31)

Ghép ba phía từ v3.52.0 đến [v3.53.0](https://github.com/www-donghanhcungban-org/X-Templates/commit/0114cb11def6557f93c0b5107b3d201669c5db69).
Đã xác minh nguồn bằng `python3 .xtemplates/scripts/xt.py release-verify --tag v3.53.0 --repo www-donghanhcungban-org/X-Templates`.

- Đã nhận: `scripts/`, `framework/` (thêm `workflows/`), `research/`, guard và pin trong `_lib.sh`, skill đang dùng,
  3 bài kiểm Python mới (kèm `tests/nonet.py`, chỉnh đường dẫn cho bố cục dự án; không lấy
  `test_workflow_catalog.py` vì cần `install.py` và `.agents/` của repo khung), workflow `pr-events.yml` (ADR-0202) và `run-name` của CI (ADR-0208).
- Giữ của dự án: danh sách workflow của `pr-steward.yml` (thêm `pr-events`), nguyên `release-tag.yml`.
- Chưa nhận: `install.py`, `xt_eng/`, bộ kiểm của repo khung mà dự án không có, `.agents/`.

Để quay về xw-7, revert toàn bộ PR này.
