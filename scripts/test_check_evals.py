#!/usr/bin/env python3
"""scripts/check_evals.sh の重複・類似警告の回帰テスト。"""
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IGNORE = shutil.ignore_patterns(".git", "__pycache__")


class CheckEvalsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._baseline_tmp = tempfile.TemporaryDirectory()
        cls.baseline = Path(cls._baseline_tmp.name) / "repo"
        shutil.copytree(ROOT, cls.baseline, ignore=IGNORE)

    @classmethod
    def tearDownClass(cls):
        cls._baseline_tmp.cleanup()

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.repo = Path(self.tmp.name) / "repo"
        shutil.copytree(self.baseline, self.repo)
        self.script = self.repo / "scripts" / "check_evals.sh"

    def run_check(self):
        return subprocess.run(
            ["bash", str(self.script)],
            capture_output=True,
            text=True,
        )

    def load_eval(self, skill):
        path = self.repo / "evals" / skill / "evals.json"
        return path, json.loads(path.read_text(encoding="utf-8"))

    def save_eval(self, path, data):
        path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    def test_baseline_passes_with_similarity_warnings(self):
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("OK: 21 スキルの eval 構造チェック合格", result.stdout)
        self.assertIn("WARN: 高類似", result.stdout)
        self.assertIn("閾値 0.50", result.stdout)

    def test_normalized_cross_skill_should_trigger_duplicate_fails(self):
        path, data = self.load_eval("schnee-learn")
        data["should_trigger"].append("このＰＲ、マージして大丈夫")
        self.save_eval(path, data)
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("should_trigger", result.stdout)
        self.assertIn("正規化後に同一", result.stdout)
        self.assertIn("schnee-review", result.stdout)

    def test_normalized_same_skill_should_trigger_duplicate_fails(self):
        path, data = self.load_eval("schnee-review")
        data["should_trigger"].append("このＰＲ、マージして大丈夫")
        self.save_eval(path, data)
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("同一スキル内で正規化後に重複クエリ", result.stdout)

    def test_high_similarity_should_trigger_warns_without_failing(self):
        path, data = self.load_eval("schnee-learn")
        data["should_trigger"].append("このPRマージして大丈夫ですか？")
        self.save_eval(path, data)
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("WARN: should_trigger 高類似", result.stdout)
        self.assertIn("このPRマージして大丈夫ですか？", result.stdout)

    def test_normalized_near_miss_expected_skill_duplicate_fails(self):
        path, data = self.load_eval("schnee-commit")
        data["near_miss"][0]["query"] = "このＰＲ、マージして大丈夫"
        self.save_eval(path, data)
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("near_miss", result.stdout)
        self.assertIn("正規化後に同一", result.stdout)
        self.assertIn("expected_skill=schnee-review", result.stdout)

    def test_high_similarity_near_miss_expected_skill_warns(self):
        path, data = self.load_eval("schnee-commit")
        data["near_miss"][0]["query"] = "このPRマージして大丈夫ですか？"
        self.save_eval(path, data)
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("WARN: near_miss 高類似", result.stdout)
        self.assertIn("このPRマージして大丈夫ですか？", result.stdout)
        self.assertIn("expected_skill=schnee-review", result.stdout)

    def test_output_quality_case_expected_inside_fixture_fails(self):
        path, data = self.load_eval("schnee-code-map")
        data["output_quality"]["cases"][0]["expected_output"] = (
            "evals/schnee-code-map/fixtures/status/spec.md"
        )
        self.save_eval(path, data)
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("expected_output", result.stdout)
        self.assertIn("入力 fixture", result.stdout)

    def test_output_quality_case_missing_fixture_fails(self):
        path, data = self.load_eval("schnee-learn")
        data["output_quality"]["cases"][0]["fixture"] = [
            "evals/schnee-learn/fixtures/does-not-exist.ts"
        ]
        self.save_eval(path, data)
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("fixture の参照先", result.stdout)

    def test_output_quality_case_duplicate_id_fails(self):
        path, data = self.load_eval("schnee-code-map")
        data["output_quality"]["cases"][1]["id"] = "E01"
        self.save_eval(path, data)
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("同一スキル内で id E01 が重複", result.stdout)

    def test_output_quality_case_duplicate_prompt_fails(self):
        path, data = self.load_eval("schnee-learn")
        _, other = self.load_eval("schnee-code-map")
        data["output_quality"]["cases"][0]["prompt"] = other["output_quality"]["cases"][0]["prompt"]
        self.save_eval(path, data)
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("prompt が", result.stdout)
        self.assertIn("正規化後に重複", result.stdout)


if __name__ == "__main__":
    unittest.main()
