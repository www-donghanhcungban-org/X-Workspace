#!/usr/bin/env bash
# Từ worktree sạch: bash scripts/isolated-check.sh bash tests/isolated-coverage.sh
# Ba nhóm kiểm thử chạy chương trình giả lập. Giữ /tmp của Docker ở noexec.
set -euo pipefail
python3 - <<'PY'
import os
import subprocess
import tempfile

with tempfile.TemporaryDirectory(prefix=".coverage-", dir=os.getcwd()) as tmp:
    result = subprocess.run(["npm", "run", "test:coverage"], env={**os.environ, "TMPDIR": tmp})
    raise SystemExit(result.returncode)
PY
