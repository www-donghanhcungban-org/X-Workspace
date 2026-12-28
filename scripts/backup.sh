#!/usr/bin/env bash
# Sao lưu X-Workspace (DB-BACKUP-002): dump Postgres + kho blob, băm SHA256, xoay vòng. Chạy theo lịch (cron/systemd
# timer, xem docs/RUNBOOK.md §Backup), KHÔNG phụ thuộc người nhớ chạy. Thất bại: thoát khác 0, ghi FAILED vào thư mục
# sao lưu và gọi webhook cảnh báo nếu BACKUP_ALERT_WEBHOOK được đặt (kênh có người trực do chủ triển khai cấu hình).
#
# Biến: DATABASE_URL (bắt buộc), BACKUP_DIR (mặc định ./backups), BLOB_DIR (mặc định không sao lưu blob nếu trống),
#       BACKUP_KEEP (số bản giữ, mặc định 14), BACKUP_ALERT_WEBHOOK (URL https, tuỳ chọn).
set -euo pipefail

: "${DATABASE_URL:?thiếu DATABASE_URL}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_KEEP="${BACKUP_KEEP:-14}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

alert() {
  echo "SAO LƯU THẤT BẠI: $1" >&2
  printf '%s %s\n' "$stamp" "$1" > "$BACKUP_DIR/FAILED"
  if [ -n "${BACKUP_ALERT_WEBHOOK:-}" ]; then
    case "$BACKUP_ALERT_WEBHOOK" in
      https://*) curl -fsS -m 20 -X POST -H 'Content-Type: application/json' \
        -d "{\"text\":\"X-Workspace: sao lưu thất bại ($stamp): $1\"}" "$BACKUP_ALERT_WEBHOOK" >/dev/null || true ;;
      *) echo "BACKUP_ALERT_WEBHOOK phải là https, bỏ qua cảnh báo" >&2 ;;
    esac
  fi
}
trap 'alert "lệnh lỗi ở dòng $LINENO"' ERR

fail() { alert "$1"; exit 1; }
# Khóa chính thư mục, không để hai lượt cùng công bố hoặc xoay một bộ.
exec 9< "$BACKUP_DIR"
flock -n 9 || fail "không khóa được thư mục sao lưu"
[[ "$BACKUP_KEEP" =~ ^[1-9][0-9]{0,8}$ ]] || fail "BACKUP_KEEP phải là số nguyên dương tối đa 9 chữ số"
if [[ -n "${BLOB_DIR:-}" ]]; then
  [[ -d "$BLOB_DIR" && -r "$BLOB_DIR" && -x "$BLOB_DIR" ]] || fail "không đọc được BLOB_DIR"
  BLOB_DIR="$(cd -- "$BLOB_DIR" && pwd -P)"
  dest="$(cd -- "$BACKUP_DIR" && pwd -P)"
  [[ "$BLOB_DIR" != / && "$dest/" != "$BLOB_DIR/"* ]] || fail "thư mục sao lưu nằm trong kho tệp"
fi

dump="db-$stamp.dump"
blobs="blobs-$stamp.tgz"
manifest="SHA256SUMS-$stamp"
for file in "$dump" "$blobs" "$manifest"; do
  [[ ! -e "$BACKUP_DIR/$file" && ! -L "$BACKUP_DIR/$file" ]] || fail "trùng mốc sao lưu"
done

umask 077
stage="$(mktemp -d -- "$BACKUP_DIR/.backup.XXXXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
pg_dump --format=custom --file="$stage/$dump" "$DATABASE_URL"
pg_restore --list "$stage/$dump" >/dev/null
files=("$dump")
if [[ -n "${BLOB_DIR:-}" ]]; then
  tar czf "$stage/$blobs" -C "$(dirname -- "$BLOB_DIR")" -- "$(basename -- "$BLOB_DIR")"
  tar tzf "$stage/$blobs" >/dev/null
  files+=("$blobs")
fi
(cd "$stage" && sha256sum -- "${files[@]}" > "$manifest" && sha256sum -c "$manifest" >/dev/null)

# Chỉ bộ có bảng băm mới được công bố. Đưa bảng băm ra cuối cùng.
for file in "${files[@]}" "$manifest"; do
  mv -- "$stage/$file" "$BACKUP_DIR/$file"
done

# Tách bộ chỉ có DB khỏi bộ có cả kho tệp. Không xóa tệp lẻ hay tên lạ.
export LC_ALL=C
shopt -s nullglob
sets=()
for path in "$BACKUP_DIR"/SHA256SUMS-*; do
  key="${path##*/SHA256SUMS-}"
  [[ "$key" =~ ^[0-9]{8}T[0-9]{6}Z$ && "$key" < "$stamp" ]] || continue
  [[ -f "$path" && -f "$BACKUP_DIR/db-$key.dump" ]] || continue
  if [[ -n "${BLOB_DIR:-}" ]]; then
    [[ -f "$BACKUP_DIR/blobs-$key.tgz" ]] || continue
  else
    [[ ! -e "$BACKUP_DIR/blobs-$key.tgz" ]] || continue
  fi
  sets+=("$key")
done
for ((i=0; i <= ${#sets[@]} - BACKUP_KEEP; i++)); do
  key="${sets[i]}"
  rm -f -- "$BACKUP_DIR/SHA256SUMS-$key" "$BACKUP_DIR/db-$key.dump" "$BACKUP_DIR/blobs-$key.tgz"
done
rm -f -- "$BACKUP_DIR/FAILED"
echo "sao lưu xong: $stamp (${#files[@]} tệp)"
