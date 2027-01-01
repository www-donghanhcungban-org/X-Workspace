# Chứng chỉ thử trong Docker

- [x] `T-762` Kiểm tra cấu hình OpenSSL chỉ đọc và tạo chứng chỉ tạm khi ngắt mạng. (nguồn: AUD-HAR-014; files: scripts/isolated-check.sh, tests/isolated-check.sh, tests/isolated-tls.sh, docs/autopilot/DECISIONS.md, PROGRESS.md) — Gate: `bash tests/isolated-tls.sh`
- [x] `T-763` Chạy coverage với thư mục tạm cho chương trình giả lập trong worktree riêng. (nguồn: AUD-HAR-014; files: tests/isolated-coverage.sh, docs/autopilot/DECISIONS.md, PROGRESS.md) — Gate: `bash tests/isolated-coverage.sh`
