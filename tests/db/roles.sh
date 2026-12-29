#!/usr/bin/env bash
# AUD-CFG-003. Chỉ dùng cụm PostgreSQL tạm, không nhận chuỗi kết nối của máy chủ.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
docker run --rm -i --network none --user postgres \
  --mount "type=bind,source=$root/scripts/db-roles.sql,target=/roles.sql,readonly" \
  postgres:16 bash -seu <<'CHECK'
set -o pipefail
db=$(mktemp -d)
initdb --no-locale -D "$db" -A trust >/dev/null
pg_ctl -D "$db" -o "-k $db -c listen_addresses=''" -w start >/dev/null
trap 'pg_ctl -D "$db" -m fast -w stop >/dev/null' EXIT
psql -X -h "$db" -U postgres -d postgres -v ON_ERROR_STOP=1 -v dbname=postgres \
  -v migrate_password=test-only -v app_password=test-only <<'SQL'
CREATE TABLE before_setup(id bigserial);
\i /roles.sql
CREATE TABLE admin_only(id bigserial);
SET ROLE xw_migrate;
CREATE TABLE after_setup(id bigserial, value text);
RESET ROLE;
SELECT has_table_privilege('xw_app','after_setup','SELECT') AS app_reads_migration,
       has_table_privilege('xw_app','admin_only','SELECT') AS app_reads_admin;
SET ROLE xw_app;
INSERT INTO before_setup DEFAULT VALUES;
INSERT INTO after_setup(value) VALUES ('test');
UPDATE after_setup SET value = 'verified' WHERE id = 1;
DO $$
BEGIN
  IF (SELECT value FROM after_setup WHERE id = 1) IS DISTINCT FROM 'verified'
    OR has_table_privilege('admin_only','SELECT,INSERT,UPDATE,DELETE')
    OR has_sequence_privilege('admin_only_id_seq','USAGE')
    OR has_table_privilege('after_setup','TRUNCATE')
    OR has_schema_privilege('public','CREATE') THEN
    RAISE EXCEPTION 'Quyền xw_app sai phạm vi';
  END IF;
END $$;
DELETE FROM after_setup WHERE id = 1;
SQL
CHECK
