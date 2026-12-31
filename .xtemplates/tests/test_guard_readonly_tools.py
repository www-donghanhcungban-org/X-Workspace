"""Phân biệt đối số dữ liệu với lệnh Git và đường dẫn ghi thật."""

import shlex
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / ".claude" / "hooks"))
import guard


class ReadOnlyToolsTest(unittest.TestCase):
    def check(self, cmd, allowed):
        result = guard.bash_decision(cmd, str(ROOT), str(ROOT))
        self.assertEqual(not result["decision"], allowed, result)

    def test_git_subcommand(self):
        args = "git --redact --no-banner --log-opts='--all --diff-merges=first-parent HEAD'"
        self.check(args, False)
        self.check("gitleaks " + args, True)
        self.check("other " + args, False)
        self.check("gitleaks " + args + " && git push --force", False)
        self.check("gitleaks git push --force", False)

    def test_markdown_data(self):
        for name in ("dev-task.sh", "README.md"):
            script = f'from pathlib import Path; p=Path("{name}"); p.write_text("Dùng `dev-task.sh` để kiểm tra")'
            self.check("python3 -c " + shlex.quote(script), name == "README.md")
        self.check(
            "python3 -c "
            + shlex.quote(
                'from pathlib import Path; Path("dev-task.sh").write_text("x")'
            ),
            False,
        )
        edit = (
            'from pathlib import Path; p=Path("README.md"); s=p.read_text(); '
            'p.write_text(s[:1]+"Dùng `dev-task.sh` để kiểm tra"+s[2:])'
        )
        self.check("python3 -c " + shlex.quote(edit), True)
        linked = edit.replace("Dùng", "`XT_SLOTS` Dùng").replace(
            "để kiểm tra", "với [ADR](docs/adr/a.md)"
        )
        self.check("python3 -c " + shlex.quote(linked), True)
        self.check(
            "python3 -c "
            + shlex.quote(
                linked.replace("README.md", ".xtemplates/scripts/__pycache__/bad.pyc")
            ),
            False,
        )
        same = "`XT_SLOTS` Dùng `dev-task.sh` với [ADR](docs/adr/a.md)"
        self.assertIn(
            same,
            guard._script_literals(
                linked.replace("README.md", same), frozenset({"python"})
            ),
        )
        self.assertIn(same, guard._script_literals(linked))
        self.assertIn(
            same,
            guard._script_literals(
                f'p.write_text(load("{same}"))', frozenset({"python"})
            ),
        )
