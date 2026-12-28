#!/usr/bin/env bash
# Diễn tập khôi phục (DB-BACKUP-003, OPS-DR-008): khôi phục một bản dump vào CSDL TÁCH BIỆT, đo thời gian (RTO đo được),
# kiểm số dòng các bảng chính và lịch sử migration, rồi xoá CSDL tạm. KHÔNG chạm CSDL nguồn.
# Dùng: ADMIN_URL=postgres://user@host:port/postgres scripts/restore-drill.sh <db-*.dump>
# In một dòng bản ghi dạng bảng Markdown để dán vào docs/ops/restore-drills.md.
set -euo pipefail

dump="${1:?cần đường dẫn db-*.dump}"
: "${ADMIN_URL:?thiếu ADMIN_URL (kết nối tới CSDL quản trị, vd postgres://u@127.0.0.1:5432/postgres)}"
# Dùng URI có đường dẫn DB rõ ràng. Tham số truy vấn có thể ghi đè
# dbname hoặc chứa dấu / khiến phép thay tên trỏ sang đích khác.
if [[ ! "$ADMIN_URL" =~ ^postgres(ql)?://[^/?#]+/[^/?#]+$ ]]; then
  echo "ADMIN_URL cần dạng postgres://user@host:port/postgres, không có chuỗi truy vấn" >&2
  exit 1
fi
suffix="$(od -An -N16 -tx1 /dev/urandom | tr -d '[:space:]')"
[[ "$suffix" =~ ^[0-9a-f]{32}$ ]] || exit 1
name="xw_restore_drill_$suffix"
admin() { psql "$ADMIN_URL" -X -v ON_ERROR_STOP=1 -qAt "$@"; }
target_url="${ADMIN_URL%/*}/$name"

cleanup() {
  admin -c "DROP DATABASE IF EXISTS $name" >/dev/null || {
    echo "Không dọn được CSDL thử $name" >&2
    return 1
  }
}
# Chỉ đăng ký dọn khi chính lượt này đã tạo được CSDL.
admin -c "CREATE DATABASE $name"
trap cleanup EXIT
start=$(date +%s)
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$target_url" "$dump"
end=$(date +%s)
rto=$((end - start))

q() { psql "$target_url" -X -v ON_ERROR_STOP=1 -qAt -c "$1"; }
tables=$(q "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
migrations=$(q "SELECT count(*) FROM drizzle.__drizzle_migrations")
users=$(q 'SELECT count(*) FROM "user"')
messages=$(q "SELECT count(*) FROM messages")
audits=$(q "SELECT count(*) FROM audit_events")
[ "$tables" -gt 0 ]
[ "$migrations" -gt 0 ]

# Không báo thành công trước khi dọn. Nếu DROP lỗi, không thử lại mù.
trap - EXIT
cleanup

printf '| %s | %s | %ss | bảng=%s, migration=%s, user=%s, messages=%s, audit_events=%s | %s |\n' \
  "$(date -u +%F)" "$(basename "$dump")" "$rto" "$tables" "$migrations" "$users" "$messages" "$audits" "${DRILL_BY:-chưa ghi tên}"
