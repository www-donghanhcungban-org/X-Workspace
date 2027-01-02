#!/bin/sh
# Chỉ chạy trong dịch vụ khởi tạo với hai volume riêng. Không nhận mật khẩu DB.
set -eu
umask 077
if [ "$(id -u)" = 0 ]; then
  install -d -m 700 -o postgres -g postgres /keys/server
  install -d -m 755 -o postgres -g postgres /trust/client
  exec gosu postgres sh /bootstrap.sh
fi
key=/keys/server/db.key
cert=/keys/server/db.crt
ca=/trust/client/ca.crt
if [ ! -e "$key" ] && [ ! -e "$cert" ] && [ ! -e "$ca" ]; then
  dir=$(mktemp -d)
  trap 'rm -f "$dir/issuer.key" "$dir/request" "$dir/extensions"; rmdir "$dir"' EXIT
  openssl req -new -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
    -subj /CN=X-Workspace-DB-CA -days 730 -addext basicConstraints=critical,CA:TRUE \
    -addext keyUsage=critical,keyCertSign,cRLSign -keyout "$dir/issuer.key" -out "$ca"
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
    -subj /CN=db -keyout "$key" -out "$dir/request"
  printf '%s\n' 'basicConstraints=critical,CA:FALSE' 'subjectAltName=DNS:db' \
    'extendedKeyUsage=serverAuth' >"$dir/extensions"
  openssl x509 -req -in "$dir/request" -CA "$ca" -CAkey "$dir/issuer.key" \
    -set_serial 1 -days 365 -extfile "$dir/extensions" -out "$cert"
  chmod 644 "$ca"
fi
# Không tự thay gốc tin cậy khi thiếu một tệp hoặc hết hạn.
test -s "$key" && test -s "$cert" && test -s "$ca" || exit 1
openssl verify -purpose sslserver -verify_hostname db -CAfile "$ca" "$cert"
openssl pkey -in "$key" -pubout -out /tmp/server.pub
openssl x509 -in "$cert" -pubkey -noout -out /tmp/cert.pub
cmp /tmp/server.pub /tmp/cert.pub
