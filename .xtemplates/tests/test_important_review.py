"""PRs touching important data or accounts require review despite optional ordinary reviews."""
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / '.xtemplates' / 'scripts'))
import xt

class ImportantReviewTest(unittest.TestCase):
    def setUp(self):
        self.tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.base = Path(self.tmp)
        self.base.joinpath('xt.yaml').write_text('merge_autonomy: L3\nmerge_hard_exceptions: auto\nmerge_review: optional\nimmediate_review: off\ndelivery_phase: build\nmerge_risk_paths: "src/evidence/*"\n')
        git = ['git','-C',self.tmp,'-c','user.name=Test','-c','user.email=test@example.invalid']
        for args in (['init','-q'],['add','xt.yaml'],['commit','-qm','policy'],['update-ref','refs/remotes/origin/main','HEAD']):
            subprocess.run(git+args,check=True,capture_output=True)
        self.enterContext(patch.dict(os.environ, {'CLAUDE_PROJECT_DIR':self.tmp}))
        self.enterContext(patch.object(xt, 'project_dir', return_value=self.base))

    def decide(self, path, previous=None, reviews=None, labels=None):
        file = {'path':path,'additions':1,'deletions':0}
        if previous: file['previous'] = previous
        pr={'number':7,'state':'OPEN','isDraft':False,'mergeable':'MERGEABLE','mergeStateStatus':'CLEAN',
            'reviewDecision':'','headRefOid':'a'*40,'baseRefName':'main','labels':labels or [],
            'statusCheckRollup':[{'__typename':'CheckRun','name':'test','status':'COMPLETED','conclusion':'SUCCESS'}],
            'files':[file,{'path':'tests/test_example.py','additions':1,'deletions':0}], 'xtReviews':reviews or []}
        return xt._merge_eval(pr, refresh=False)[0]

    def test_ordinary_and_immediate_changes_do_not_require_review(self):
        for path in ('src/catalog/view.ts', '.github/workflows/ci.yml'):
            with self.subTest(path=path):
                self.assertEqual(self.decide(path)['verdict'], 'merge')

    def test_important_and_renamed_paths_require_review(self):
        for path, previous in [('src/auth/login.ts',None),('src/evidence/messages.ts',None),('docs/moved.ts','src/evidence/messages.ts')]:
            with self.subTest(path=path,previous=previous):
                result=self.decide(path,previous)
                self.assertEqual(result['verdict'],'review',result)
                self.assertFalse(result['eligible'])

    def test_worktree_cannot_remove_protection_from_target_policy(self):
        config = self.base / "xt.yaml"
        config.write_text(config.read_text().replace('merge_risk_paths: "src/evidence/*"', 'merge_risk_paths: ""'))
        self.assertEqual(self.decide("src/evidence/messages.ts")["verdict"], "review")

    def test_real_policy_covers_tasks_accounts_and_customer_messages(self):
        import fnmatch
        risk = xt._risk_globs(xt._xt_keys(ROOT))
        for path in ("src/tasks/service.ts", "src/accounts/service.ts", "src/inbox/service.ts", "src/db/schema.ts", "app/api/webhooks/telegram/route.ts"):
            with self.subTest(path=path):
                self.assertTrue(any(fnmatch.fnmatch(path, glob) for glob in risk))

    def test_sensitive_risk_label_requires_review(self):
        result = self.decide("src/catalog/view.ts", labels=[{"name": "risk:auth"}])
        self.assertEqual(result["verdict"], "review")

    def test_clean_review_is_bound_to_current_head(self):
        mark={'head':'b'*40,'clean':True,'at':'2026-12-10T10:00:00Z'}
        self.assertEqual(self.decide('src/auth/login.ts',reviews=[mark])['verdict'],'review')
        mark['head']='a'*40
        self.assertEqual(self.decide('src/auth/login.ts',reviews=[mark])['verdict'],'merge')


class GuardRegressionTest(unittest.TestCase):
    """T-5334: dữ liệu không tin cậy không được đi vào số học của shell con."""

    def test_tainted_child_arithmetic_is_blocked(self):
        sys.path.insert(0, str(ROOT / '.claude' / 'hooks'))
        import guard
        with patch.dict(os.environ, {'CLAUDE_PROJECT_DIR': str(ROOT), 'XT_GUARD_PHASE': 'harden', 'XT_GUARD_POLICY': 'strict'}):
            for command in (
                'export x="$(cat f)"; bash -c \'(( x ))\'',
                'env x="$(cat f)" bash -c \'(( x ))\'',
            ):
                with self.subTest(command=command):
                    result = guard.bash_decision(command, str(ROOT), str(ROOT))
                    self.assertEqual(result['decision'], 'deny')
                    self.assertEqual(guard.decide(result).code, guard.BUDGET)

    def test_tainted_match_and_array_scope_are_blocked(self):
        sys.path.insert(0, str(ROOT / ".claude" / "hooks"))
        import guard
        commands = (
            '[[ "$(cat f)" =~ .* ]]; (( BASH_REMATCH ))',
            'read -r x < f; (declare -A m); m=(["x"]=1)',
        )
        with patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": str(ROOT), "XT_GUARD_PHASE": "harden", "XT_GUARD_POLICY": "strict"}):
            for command in commands:
                with self.subTest(command=command):
                    result = guard.bash_decision(command, str(ROOT), str(ROOT))
                    self.assertEqual(result["decision"], "deny")
                    self.assertEqual(guard.decide(result).code, guard.BUDGET)

    def test_concatenated_loader_name_still_hits_guard(self):
        sys.path.insert(0, str(ROOT / ".claude" / "hooks"))
        import guard
        command = "python3 -c \"import runpy; f = getattr(runpy, 'run_' + 'path'); f('scripts/xt.py')\""
        with patch.dict(os.environ, {"CLAUDE_PROJECT_DIR": str(ROOT), "XT_GUARD_PHASE": "harden", "XT_GUARD_POLICY": ""}):
            raw = guard.bash_decision(command, str(ROOT))
            self.assertEqual(guard.apply_policy(raw)["decision"], "deny")
            self.assertEqual(guard.decide(raw).code, "STAGE_APPROVE")

    def test_dynamic_git_hook_config_is_blocked(self):
        sys.path.insert(0, str(ROOT / '.claude' / 'hooks'))
        import guard
        with patch.dict(os.environ, {'CLAUDE_PROJECT_DIR': str(ROOT), 'XT_GUARD_PHASE': 'harden', 'XT_GUARD_POLICY': 'strict'}):
            result = guard.bash_decision('git -c core.hooksPat?=h commit -m x', str(ROOT), str(ROOT))
            self.assertEqual(guard.decide(result).code, 'HOOK_BYPASS')
            self.assertNotEqual(guard.bash_decision('git -c core.pager=cat log', str(ROOT), str(ROOT))['decision'], 'deny')

    def test_constant_child_arithmetic_remains_allowed(self):
        sys.path.insert(0, str(ROOT / '.claude' / 'hooks'))
        import guard
        with patch.dict(os.environ, {'CLAUDE_PROJECT_DIR': str(ROOT), 'XT_GUARD_PHASE': 'harden', 'XT_GUARD_POLICY': 'strict'}):
            result = guard.bash_decision("export x=5; bash -c '(( x ))'", str(ROOT), str(ROOT))
            self.assertNotEqual(result['decision'], 'deny')

class VerifyPoolTest(unittest.TestCase):
    def test_parallel_gates_keep_order_and_propagate_failure(self):
        import threading
        from xt_verify_pool import verify_groups

        rendezvous = threading.Barrier(2, timeout=5)
        groups = [[{"id": "T-1", "gate": "first"}], [{"id": "T-2", "gate": "second"}]]
        seen = set()

        def run(gate):
            # Chỉ lần chạy đầu của mỗi Gate gặp nhau ở rào: Gate đỏ khi song song được chạy lại ĐỘC QUYỀN (một mình, v3.40.0).
            if gate not in seen:
                seen.add(gate)
                rendezvous.wait()
            return (1 if gate == "first" else 0, gate)

        rows = verify_groups(groups, {"T-1": "stale", "T-2": "stale"}, run, lambda text: text, 2)
        self.assertEqual([(r["task"], r["exit_code"]) for r in rows], [("T-1", 1), ("T-2", 0)])

if __name__ == "__main__":
    unittest.main()
