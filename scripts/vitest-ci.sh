#!/usr/bin/env bash
set -euo pipefail
# Xếp hàng qua DevQueue (devq) khi chạy cục bộ: mỗi lúc chỉ một tác vụ nặng, các phiên AI khác không tranh CPU/RAM.
# Bỏ qua khi: ở CI, đã nằm trong một job devq, XT_DEVQ=off, không có devq hoặc daemon không phản hồi (không bao giờ làm
# test đỏ vì hàng đợi hỏng). Biến: XT_DEVQ_MEMORY (mặc định 6G), XT_DEVQ_TIMEOUT (giây, mặc định 1800).
if [ -z "${CI:-}" ] && [ -z "${DEVQUEUE_JOB_ID:-}" ] && [ "${XT_DEVQ:-auto}" != off ] \
  && command -v devq >/dev/null 2>&1 && devq status --json >/dev/null 2>&1; then
  echo '[vitest-ci] xếp hàng qua devq (XT_DEVQ=off để chạy trực tiếp)' >&2
  exec devq run --memory "${XT_DEVQ_MEMORY:-6G}" --timeout "${XT_DEVQ_TIMEOUT:-1800}" -- bash "$0" "$@"
fi
shard="${XT_CI_SHARD_INDEX:-}"
case "$shard" in
  "")
    if [ "${XT_CI_COVERAGE_SHARD:-}" = "1" ]; then
      echo 'Thiếu chỉ số shard coverage' >&2
      exit 2
    fi
    ;;
  [1-8]) set -- "--shard=$shard/8" "$@" ;;
  *) echo 'XT_CI_SHARD_INDEX phải là số từ 1 đến 8' >&2; exit 2 ;;
esac
node node_modules/vitest/vitest.mjs run "$@"
