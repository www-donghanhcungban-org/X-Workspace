"""Kiểm tra bố cục công cụ của dự án sau khi đồng bộ X-Templates."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / ".xtemplates" / "scripts"))
import xt
from xt_autonomy_bench import BenchEnv


class BenchLayoutTest(unittest.TestCase):
    def test_loads_project_guard(self):
        guard = BenchEnv(ROOT, xt).module("guard")
        self.assertEqual(Path(guard.__file__), ROOT / ".claude/hooks/guard.py")

    def test_unproven_rule_survives_without_installer(self):
        rule = "Bash(git merge *)"
        settings = {"permissions": {"ask": [rule]}}
        bench = BenchEnv(ROOT, xt)
        report = bench.module("install").merge_permissions({}, settings)
        self.assertEqual(report["ask_unproven"], [rule])
        self.assertEqual(settings["permissions"]["ask"], [rule])
