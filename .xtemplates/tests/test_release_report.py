"""Kiểm schema trước khi ràng buộc báo cáo vào checkout của X-Workspace."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import xt
import xt_release_ops


class ReleaseReportTest(unittest.TestCase):
    def test_schema_before_checkout_binding(self):
        candidate = {"head": "a" * 40, "content": "source", "digest": "digest"}
        report = {
            "promotion": {"state": "approved"},
            "rows": [{"id": "deploy", "result": "PASS", "level": "BLOCKER"}],
            "head": candidate["head"],
            "subject": candidate,
        }
        with tempfile.TemporaryDirectory() as directory, patch(
            "xt_release_binding.bind_release_document", return_value={"verdict": "GO"}
        ) as bind:
            base = Path(directory)
            path = base / "report.json"
            for schema in (None, True, 4.0, "4", 999):
                path.write_text(json.dumps(dict(report, schema=schema)))
                self.assertFalse(xt_release_ops.release_report(base, str(path), candidate, xt))
            bind.assert_not_called()
            report["schema"] = xt.RELEASE_SCHEMAS[-1]
            path.write_text(json.dumps(report))
            self.assertTrue(xt_release_ops.release_report(base, str(path), candidate, xt))
            bind.assert_called_once_with(xt, base, report)
            bind.return_value = {"verdict": "NO-GO"}
            self.assertFalse(xt_release_ops.release_report(base, str(path), candidate, xt))
