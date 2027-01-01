#!/usr/bin/env bash
set -euo pipefail
bash scripts/isolated-check.sh bash -euc '
  test "$(ls /sys/class/net)" = lo
  test ! -w /usr
  test ! -w "$(git rev-parse --git-common-dir)"
  test ! -S /var/run/docker.sock
  test -w .
  test -w /tmp
  bash tests/isolated-tls.sh
  npm --version
  python3 .xtemplates/scripts/xt.py doctor
'
