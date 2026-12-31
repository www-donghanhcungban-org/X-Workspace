"""T-3709. Từ gốc repo chạy bằng python3 và ghi stdout vào result.json."""
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path
from statistics import median
from time import perf_counter_ns

guard = Path(".claude/hooks/guard.py")
hook = guard.with_name("pre-bash-guard.sh")
source = guard.read_bytes()
samples = []
for _ in range(7):
    start = perf_counter_ns()
    compile(source, str(guard), "exec")
    compile_ms = (perf_counter_ns() - start) / 1e6
    start = perf_counter_ns()
    run = subprocess.run(
        ["bash", str(hook)], input='{"tool_name":"Bash","tool_input":{"command":"ls"}}',
        capture_output=True, text=True, check=True, timeout=30,
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(Path.cwd())),
    )
    elapsed = (perf_counter_ns() - start) / 1e6
    if run.stdout.strip() or run.stderr.strip():
        raise RuntimeError("Hook không trả kết quả trống như dự kiến")
    samples.append([round(compile_ms, 3), round(elapsed, 3)])
print(json.dumps({
    "runs": len(samples), "python": sys.version.split()[0],
    "guard_bytes": len(source), "guard_sha256": hashlib.sha256(source).hexdigest(),
    "compile_ms_median": median(x for x, _ in samples),
    "hook_ms_median": median(y for _, y in samples),
    "samples_compile_hook_ms": samples,
    "decision": "giữ",
    "reason": "Giữ nạp nguồn theo AUD-SEC-074. Chưa có vùng cache được cách ly khỏi tác nhân ghi.",
}, ensure_ascii=False, indent=2))
