#!/usr/bin/env bash
# Sao lưu Compose khi toàn bộ writer đã dừng. Không tự dừng/khởi động app.
set -euo pipefail
umask 077

: "${BACKUP_DIR:?thiếu BACKUP_DIR}"
if [ "${BACKUP_WRITERS_STOPPED:-}" != 1 ]; then
  echo 'Phải dừng mọi writer và đặt BACKUP_WRITERS_STOPPED=1 trước khi sao lưu.' >&2
  exit 1
fi
if [ ! -d "$BACKUP_DIR" ] || [ ! -w "$BACKUP_DIR" ] || [ ! -x "$BACKUP_DIR" ]; then
  echo 'BACKUP_DIR phải là thư mục đã tồn tại và có thể ghi.' >&2; exit 1
fi
if ! services=$(docker compose ps --status running --services); then
  echo 'Không kiểm tra được trạng thái Compose.' >&2; exit 1
fi
if ! printf '%s\n' "$services" | grep -Fxq db; then
  echo 'CSDL không chạy.' >&2; exit 1
fi
if printf '%s\n' "$services" | grep -Fxq app; then
  echo 'Container app vẫn chạy; không thể sao lưu nhất quán.' >&2
  exit 1
fi
stage=$(mktemp -d "$BACKUP_DIR/.staging-XXXXXXXX")
# Staging để lại khi lỗi để không xoá nhầm dữ liệu; không coi là bản sao lưu đã hoàn thành.
started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if ! docker compose exec -T db pg_dump -U social -Fc social > "$stage/db.dump"; then
  echo 'Dump CSDL thất bại.' >&2; exit 1
fi
if ! docker compose exec -T db pg_restore --list < "$stage/db.dump" > /dev/null; then
  echo 'Dump CSDL không hợp lệ.' >&2; exit 1
fi
if ! docker compose exec -T db pg_restore --data-only --table=evidence_blobs --file=- < "$stage/db.dump" > "$stage/evidence-blobs.sql"; then
  echo 'Không đọc được metadata blob từ bản dump.' >&2; exit 1
fi
if ! docker compose run --rm --no-deps -T --entrypoint tar app -czf - -C /data blobs > "$stage/blobs.tgz"; then
  echo 'Sao lưu volume blob thất bại.' >&2; exit 1
fi
if ! docker compose run --rm --no-deps -T --entrypoint tar app -tzf - < "$stage/blobs.tgz" > /dev/null; then
  echo 'Archive blob không hợp lệ.' >&2; exit 1
fi
script_dir=$(cd -- "$(dirname -- "$0")" && pwd)
if ! python3 "$script_dir/backup-verify-blobs.py" "$stage/evidence-blobs.sql" "$stage/blobs.tgz" "$stage/blob-manifest.csv"; then
  echo 'Bộ sao lưu thiếu hoặc hỏng blob được tham chiếu.' >&2; exit 1
fi
if ! services=$(docker compose ps --status running --services); then
  echo 'Không kiểm tra được trạng thái Compose sau khi sao lưu.' >&2; exit 1
fi
if printf '%s\n' "$services" | grep -Fxq app; then
  echo 'Container app đã chạy lại trong lúc sao lưu; bộ này không nhất quán.' >&2; exit 1
fi
completed_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf 'started_at=%s\ncompleted_at=%s\n' "$started_at" "$completed_at" > "$stage/backup-times.txt"
(cd "$stage" && sha256sum db.dump blobs.tgz blob-manifest.csv evidence-blobs.sql backup-times.txt > SHA256SUMS)
# Đồng bộ artifact và thư mục staging trước rename; lỗi phải dừng thay vì báo thành công.
python3 - "$stage" <<'PY'
import os, sys
from pathlib import Path
stage = Path(sys.argv[1])
for name in ('db.dump', 'blobs.tgz', 'blob-manifest.csv', 'evidence-blobs.sql', 'backup-times.txt', 'SHA256SUMS'):
    with (stage / name).open('rb') as f:
        os.fsync(f.fileno())
fd = os.open(stage, os.O_RDONLY | os.O_DIRECTORY)
try:
    os.fsync(fd)
finally:
    os.close(fd)
PY
name="$(date -u +%Y%m%dT%H%M%SZ)-${stage##*.staging-}"
mv -T --no-clobber -- "$stage" "$BACKUP_DIR/$name"
if [ -e "$stage" ]; then
  echo 'Tên bộ sao lưu đã tồn tại; không ghi đè.' >&2; exit 1
fi
python3 - "$BACKUP_DIR" <<'PY'
import os, sys
fd = os.open(sys.argv[1], os.O_RDONLY | os.O_DIRECTORY)
try:
    os.fsync(fd)
finally:
    os.close(fd)
PY
# COMPLETE chỉ ghi nhận artifact đã được kiểm; nó không chứng minh lần fsync marker cuối đã thành công.
# Consumer phải có receipt mã thoát 0 của lần chạy và kiểm checksum, không chỉ dựa vào marker.
python3 - "$BACKUP_DIR/$name" <<'PY'
import os, sys
from pathlib import Path
directory = Path(sys.argv[1])
temp = directory / '.COMPLETE.tmp'
marker = directory / 'COMPLETE'
try:
    with temp.open('x', encoding='ascii') as f:
        f.write('ok\n')
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, marker)
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
except OSError:
    # Không để lại marker nếu bước cuối thất bại; bản và bản cũ vẫn được giữ để kiểm tra.
    try:
        marker.unlink(missing_ok=True)
    except OSError:
        pass
    raise
PY
printf 'Bộ sao lưu đã tạo: %s\n' "$name"
