#!/usr/bin/env bash
# Chạy bên trong container do isolated-check.sh tạo.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -f "$tmp/key" "$tmp/cert"; rmdir "$tmp"' EXIT
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
  -days 1 -subj /CN=localhost -keyout "$tmp/key" -out "$tmp/cert"
openssl x509 -in "$tmp/cert" -noout -checkend 0
test -r /etc/ssl/openssl.cnf
test ! -w /etc/ssl/openssl.cnf
