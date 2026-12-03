---
status: proposed
implementation-status: not-started
date: 2026-12-03
decision-makers: phiên chính (AGENTS.md §5, D-062)
consulted: docs/adr/0006-outbound-actions.md, docs/adr/0007-modular-monolith.md, docs/research/2026-12-03-business-chain-modules.md
informed: chủ dự án
---

# ADR-0009: Bật/tắt module và playbook AI theo workspace bằng registry trong mã và bảng Postgres

## Bối cảnh và vấn đề

Chủ dự án muốn mở rộng X-Workspace sang khoảng 30 module vận hành chuỗi bán lẻ (cửa hàng, siêu thị, TMĐT, nhượng quyền, marketing, POSM, CSKH, nhân sự) và cho admin bật/tắt từng phần ([kế hoạch](../work/2026-12-03-business-modules-plan/working.md)). Mỗi workspace dùng một tập module khác nhau; một số module xử lý dữ liệu nhạy cảm theo Luật BVDLCN 2025. Repo đã có hai cờ riêng lẻ trên bảng `workspaces` (`ai_cloud_enabled`, `outbound_enabled`) kèm cờ hệ thống `OUTBOUND_LIVE`, nhưng chưa có cơ chế chung.

## Yếu tố quyết định

- Kiểm ở server, không dựa vào ẩn giao diện (R-001).
- Tự host, không phụ thuộc dịch vụ ngoài (AGENTS.md §5).
- Tắt có hiệu lực ngay và không làm mất dữ liệu.
- Thêm module/playbook mới không cần migration.
- Test được trên PGlite trong cổng.

## Quyết định

1. Registry module/playbook khai báo trong mã (`src/modules/registry.ts`), có `dataClass`, `dependsOn`, `defaultEnabled`, `configSchema`.
2. Bảng `workspace_features(workspace_id, feature_key, enabled, config, updated_by, updated_at)`, khoá chính `(workspace_id, feature_key)`.
3. Hai khoá độc lập: biến môi trường `XW_MODULES_AVAILABLE` của người vận hành máy chủ và cờ theo workspace.
4. Quyền mới `modules.manage` (admin, owner) và `modules.manageSensitive` (owner).
5. `requireFeature()` gọi ở mọi trang, action, route, job của module; tìm kiếm và AI lọc tài liệu của module đang tắt. Job kiểm lại trước tác động ra ngoài; không giả định có thể thu hồi tác động đã gửi. Hủy webhook từ xa là bước riêng có trạng thái và xử lý lỗi, trong khi server chặn webhook của module đã tắt.
6. Tắt không xoá dữ liệu; xoá dữ liệu module là thao tác riêng của owner.

## Các phương án đã cân nhắc

- **OpenFeature + provider tự host**: chuẩn mở, có SDK server, nhưng thêm phụ thuộc và một lớp đánh giá cho nhu cầu hiện chỉ là bật/tắt theo workspace. Giữ làm đường mở rộng: `requireFeature()` là cổng duy nhất, có thể thay ruột bằng OpenFeature sau.
- **Dịch vụ cờ SaaS**: cần tài khoản ngoài, trái mặc định tự host.
- **Cột boolean trên `workspaces` cho từng module**: mỗi module một migration, không có playbook, không có cấu hình riêng.

## Hệ quả

- Tích cực: một cơ chế cho mọi module; audit đủ; workspace cũ không đổi hành vi vì module hiện có mặc định bật.
- Đánh đổi: mỗi request đọc thêm một truy vấn theo khoá chính; mỗi module mới phải nhớ gọi `requireFeature()` — giữ bằng test duyệt registry (mỗi route của module có test 404 khi tắt).
- Tiếp theo: spec F-006 và lát MOD-00.
