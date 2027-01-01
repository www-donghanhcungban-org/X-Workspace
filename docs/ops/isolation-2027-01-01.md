# Kiểm tra cách ly T-768 ngày 01/01/2027

D-248 · AUD-HAR-014 · mã nguồn 8fe6702a. Dùng worktree liên kết riêng, sạch, không chứa tệp môi trường hay dữ liệu thật. Trên Linux có Docker, CPython 3.15.2 và Node 24.21.0, chuẩn bị phụ thuộc bằng `npm ci --offline --no-audit --no-fund` từ cache cục bộ. Không đưa thông tin xác thực vào worktree.

## Chạy lại

Chỉ khởi tạo trên worktree mới chưa có vòng đang chạy. Dùng cùng worktree cho các lệnh sau để giữ trạng thái vòng. Mỗi lần gọi tạo container tạm mới.

```bash
bash scripts/isolated-check.sh python3 .xtemplates/scripts/xt.py doctor --fix
bash scripts/isolated-check.sh python3 .xtemplates/scripts/xt.py loop init --plan docs/autopilot/PLAN-harden-2027-01-01-container.md --blueprint BLUEPRINT.md --single-session
bash scripts/isolated-check.sh python3 .xtemplates/scripts/xt.py loop status
bash tests/isolated-check.sh
bash scripts/isolated-check.sh grep -E 'CapEff|NoNewPrivs|Seccomp:' /proc/self/status
bash scripts/isolated-check.sh npx vitest run tests/config/process-tooling.test.ts tests/retail/limits.test.ts tests/retention/export-route.test.ts
bash scripts/isolated-check.sh python3 .xtemplates/scripts/xt.py loop record --task T-768 -- python3 .xtemplates/scripts/xt.py doctor --json
```

## Kết quả và giới hạn

Vòng một phiên đã hoạt động khi kiểm. 53 ca đạt trên 3 tệp. TLS cục bộ đạt. Chỉ thấy giao diện mạng `lo`. Kho Git chung và /usr chỉ đọc, worktree và /tmp ghi được. Không có socket Docker. CapEff bằng 0, NoNewPrivs bằng 1 và Seccomp bằng 2.

Kết quả chỉ áp dụng cho lệnh chạy bằng trình bao Docker. Tiến trình điều phối trên máy chủ, hook Git và lệnh GitHub vẫn nằm ngoài container. Giữ AUD-HAR-014 mở đến khi môi trường điều phối cũng có cách ly. Không dùng kết quả này để chứng nhận máy chủ.

## Kết quả doctor trong vòng

```json
{
    "ok": true,
    "base": "<worktree>",
    "version": "xw-8 (tách từ X-Templates 3.35.0, đồng bộ v3.53.0 tại 0114cb11)",
    "fixed": [],
    "findings": [
        {
            "code": "orchestration",
            "level": "warn",
            "msg": "agent ngoài bộ của khung ghim model: complex-implementer.md (opus), coordinator.md (sonnet), lookup.md (haiku), maintainer.md (sonnet), mechanical-worker.md (haiku), security-reviewer.md (sonnet), spec-executor.md (sonnet), standard-worker.md (sonnet), tester.md (haiku), version-check.md (haiku) — chạy model đó dù phiên chính rẻ hơn; đổi `model:` thành `inherit` hoặc tầng của khung (LOOP-ORCH-022)",
            "fixable": false
        }
    ]
}
```
