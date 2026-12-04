#!/usr/bin/env bash
# Next build và typegen cùng ghi .next/types; tuần tự hóa chúng trong gate-par.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  build) task=build ;;
  typecheck) task=type-check ;;
  *) printf 'Cần build hoặc typecheck\n' >&2; exit 2 ;;
esac
exec flock .next-gate.lock npm run "$task"
