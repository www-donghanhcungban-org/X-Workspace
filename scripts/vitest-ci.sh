#!/usr/bin/env bash
set -euo pipefail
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
