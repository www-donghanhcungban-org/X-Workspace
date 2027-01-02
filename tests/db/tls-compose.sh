#!/usr/bin/env bash
# Chạy trên máy thử với Docker cục bộ. Không nạp file .env hay dùng project đang chạy.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
project="xwtls$(openssl rand -hex 12)"
export POSTGRES_PASSWORD BETTER_AUTH_SECRET APP_SECRET_KEY
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
APP_SECRET_KEY=$(openssl rand -base64 32)
export BETTER_AUTH_URL=https://example.invalid
compose() { docker compose --env-file /dev/null -p "$project" -f docker-compose.yml "$@"; }
cleanup() { compose down --volumes; }
trap cleanup EXIT
compose up -d --wait --wait-timeout 60 db || { compose logs db-certs db; exit 1; }
# Chạy chính lệnh Docker dùng. Máy chủ vẫn nghe, nhưng thông tin đăng nhập sai
# phải ngăn app khởi động. Chỉ thay biến của tiến trình thử trong container tạm.
probe=$(docker inspect --format '{{index .Config.Healthcheck.Test 1}}' "$(compose ps -q db)")
compose exec -T db sh -c "$probe" >/dev/null
if compose exec -T -e POSTGRES_PASSWORD=wrong db sh -c "$probe" >/dev/null 2>&1; then
  echo "DB-SEC-003: kiểm tra sức khỏe nhận mật khẩu sai" >&2
  exit 1
fi
# Lần hai phải dùng lại khóa và chứng chỉ.
fingerprint() { compose exec -T db openssl x509 -in /keys/server/db.crt -noout -fingerprint -sha256; }
before=$(fingerprint)
compose run --rm --no-deps db-certs
test "$before" = "$(fingerprint)"
compose exec -T db sh -eu -c '
  if psql -Xw -U social -d social -c "select 1" >/tmp/socket 2>&1; then exit 1; fi
  grep -q "no password supplied" /tmp/socket
  export PGPASSWORD="$POSTGRES_PASSWORD"
  pg_dump -w -U social -d social -Fc -f /tmp/empty.dump
  pg_restore -l /tmp/empty.dump >/dev/null
  if PGSSLMODE=disable psql -h db -U social -d social -c "select 1" >/tmp/plain 2>&1; then exit 1; fi
  grep -q "no encryption" /tmp/plain
'
# Không đưa mật khẩu vào đối số hoặc in cấu hình ra log.
export DATABASE_URL
DATABASE_URL=$(compose config --format json | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).services.app.environment.DATABASE_URL')
docker run --rm -i --read-only --user node --cap-drop ALL --security-opt no-new-privileges \
  --network "${project}_default" -e DATABASE_URL -e DB_ALIAS="${project}-db-1" -v "${project}_dbtrust:/trust:ro" \
  -v "$PWD/node_modules:/app/node_modules:ro" -w /app \
  node@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 node <<'JS'
const {Client} = require("pg");
const assert = require("node:assert/strict");
async function connect(url) {
  const db = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  try {
    await db.connect();
    const result = await db.query("select ssl from pg_stat_ssl where pid=pg_backend_pid()");
    assert.equal(result.rows[0].ssl, true);
  } finally { await db.end(); }
}
(async () => {
  const url = process.env.DATABASE_URL;
  await connect(url);
  await assert.rejects(connect(url.split("&sslrootcert=")[0]), /self.signed|certificate|issuer/i);
  const bad = url.replace("@db:", "@"+process.env.DB_ALIAS+":");
  await assert.rejects(connect(bad), {code:"ERR_TLS_CERT_ALTNAME_INVALID"});
  console.log("DB-SEC-003: verified TLS and rejected untrusted issuer");
})().catch(e => {console.error(e.code || e.name); process.exitCode=1;});
JS
