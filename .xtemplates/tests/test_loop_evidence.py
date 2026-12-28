"""Kiểm tra bằng chứng Gate trên checkout mới, không cần nhật ký của người viết."""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class LoopEvidenceTest(unittest.TestCase):
    def test_checked_task_needs_matching_successful_gate(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            # xt xác định dự án từ vị trí script. Không dùng script của cây thật.
            scripts = root / ".xtemplates" / "scripts"
            shutil.copytree(
                Path(__file__).resolve().parents[1] / "scripts",
                scripts,
                ignore=shutil.ignore_patterns("__pycache__"),
            )

            def loop(*args, code=0):
                result = subprocess.run(
                    [sys.executable, str(scripts / "xt.py"), "loop", *args],
                    cwd=root, capture_output=True, text=True, timeout=60,
                )
                self.assertEqual(result.returncode, code, result.stderr + result.stdout)
                return result.stdout

            plan = root / "PLAN.md"
            gate = "test -s sample.txt"
            plan.write_text(f"- [x] `T-001` Kiểm thử (files: sample.txt) — Gate: `{gate}`\n", encoding="utf-8")
            loop("init", "--plan", plan.name)

            def verdict():
                return json.loads(loop("status", "--json"))["verdict"]

            self.assertEqual(verdict(), "verify")
            loop("record", "--task", "T-001", "--", *gate.split(), code=1)
            self.assertEqual(verdict(), "verify")
            (root / "sample.txt").write_text("ok", encoding="utf-8")
            loop("record", "--task", "T-001", "--", *gate.split())
            evidence = json.loads((root / ".autopilot/evidence/T-001.json").read_text(encoding="utf-8"))
            self.assertEqual(evidence["cmd"], gate)
            self.assertEqual(evidence["exit_code"], 0)
            self.assertEqual(verdict(), "done")


if __name__ == "__main__":
    unittest.main()
