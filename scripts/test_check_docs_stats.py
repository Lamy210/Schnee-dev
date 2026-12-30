#!/usr/bin/env python3
"""scripts/check_docs_stats.sh の回帰テスト。"""
import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IGNORE = shutil.ignore_patterns(".git", "__pycache__")


class CheckDocsStatsTest(unittest.TestCase):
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
        self.script = self.repo / "scripts" / "check_docs_stats.sh"

    def run_check(self):
        return subprocess.run(
            ["bash", str(self.script)],
            capture_output=True,
            text=True,
        )

    def replace_in(self, relpath, old, new, count=1):
        path = self.repo / relpath
        text = path.read_text(encoding="utf-8")
        self.assertIn(old, text)
        path.write_text(text.replace(old, new, count), encoding="utf-8")

    def test_baseline_passes(self):
        result = self.run_check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("OK: docs 統計一致", result.stdout)

    def test_description_total_mismatch_fails(self):
        path = self.repo / "docs" / "skill-evaluation.md"
        text = path.read_text(encoding="utf-8")
        text, count = re.subn(
            r"(description の合計は )([\d,]+)( 文字)",
            lambda m: f"{m.group(1)}{int(m.group(2).replace(',', '')) + 1}{m.group(3)}",
            text,
            count=1,
        )
        self.assertEqual(count, 1)
        path.write_text(text, encoding="utf-8")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("スキル数・description", result.stdout)

    def test_empty_description_fails(self):
        path = self.repo / "skills" / "schnee-finish" / "SKILL.md"
        text = path.read_text(encoding="utf-8")
        text, count = re.subn(
            r"^description:.*$", 'description: ""', text, count=1, flags=re.M
        )
        self.assertEqual(count, 1)
        path.write_text(text, encoding="utf-8")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("description が空", result.stdout)

    def test_duplicate_stat_line_fails(self):
        path = self.repo / "docs" / "skill-evaluation.md"
        text = path.read_text(encoding="utf-8")
        line = next(l for l in text.splitlines() if l.startswith("- スキル: "))
        path.write_text(text + "\n" + line + "\n", encoding="utf-8")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("記載が重複している", result.stdout)

    def test_json_results_count_mismatch_fails(self):
        extra = self.repo / "evals" / "schnee-docs" / "results" / "2099-01-01_extra.json"
        extra.write_text(
            json.dumps({"skill": "schnee-docs", "cases": [], "summary": {"total": 0}}),
            encoding="utf-8",
        )
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("発動実測の JSON 記録", result.stdout)

    def test_invalid_result_json_fails(self):
        target = next((self.repo / "evals").glob("*/results/*.json"))
        target.write_text("{broken", encoding="utf-8")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("JSON が不正", result.stdout)

    def test_result_json_summary_total_mismatch_fails(self):
        target = next((self.repo / "evals").glob("*/results/*.json"))
        data = json.loads(target.read_text(encoding="utf-8"))
        data["summary"]["total"] = len(data["cases"]) + 1
        target.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("summary.total", result.stdout)

    def test_long_body_line_fails(self):
        path = self.repo / "instructions" / "common.md"
        path.write_text(path.read_text(encoding="utf-8") + "あ" * 221 + "\n", encoding="utf-8")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("220 字を超える本文行", result.stdout)

    def test_review_size_checked_even_when_another_skill_is_max(self):
        # question を review より大きくして最大を入れ替え、docs の数値も合わせる。
        question = self.repo / "skills" / "schnee-question" / "SKILL.md"
        question.write_text(question.read_text(encoding="utf-8") + "\n" * 300, encoding="utf-8")
        self.replace_in("docs/skill-evaluation.md", "本文: 合計 3,108 行", "本文: 合計 3,408 行")
        self.replace_in("docs/skill-evaluation.md", "| 本文 + references | 3,108 行", "| 本文 + references | 3,408 行")
        self.replace_in(
            "docs/skill-evaluation.md",
            "パッケージ最小は schnee-question 309 行、最大は schnee-code-map 614 行",
            "パッケージ最小は schnee-finish 310 行、最大は schnee-question 609 行",
        )
        # review は最大ではなくなるが、skill-system の行数は引き続き検査される。
        self.replace_in("docs/skill-system.md", "ため 573 行）", "ため 574 行）")
        result = self.run_check()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("docs/skill-system.md: schnee-review の行数が不一致", result.stdout)


if __name__ == "__main__":
    unittest.main()
