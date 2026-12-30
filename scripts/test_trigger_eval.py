#!/usr/bin/env python3
"""scripts/trigger_eval.py の回帰テスト。"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import trigger_eval


SKILL_LINE = (
    '{"type":"assistant","message":{"content":'
    '[{"type":"tool_use","name":"Skill","input":{"skill":"schnee-docs"}}]}}\n'
)
TEXT_LINE = (
    '{"type":"assistant","message":{"content":'
    '[{"type":"text","text":"hello"}]}}\n'
)


def make_fake_claude(directory, body):
    path = Path(directory) / "fake-claude"
    path.write_text("#!/bin/sh\n" + body, encoding="utf-8")
    path.chmod(path.stat().st_mode | 0o111)
    return str(path)


class ExtractSkillCallsTest(unittest.TestCase):
    def test_collects_skill_call_and_skips_invalid_lines(self):
        stdout = "not json\n" + SKILL_LINE + TEXT_LINE
        self.assertEqual(trigger_eval.extract_skill_calls(stdout), ["schnee-docs"])

    def test_accepts_bytes(self):
        self.assertEqual(
            trigger_eval.extract_skill_calls(SKILL_LINE.encode("utf-8")),
            ["schnee-docs"],
        )


class RunOnceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_success(self):
        claude = make_fake_claude(self.tmp.name, f"cat <<'EOF'\n{SKILL_LINE}EOF\n")
        calls, error = trigger_eval.run_once(claude, "q", 5, "Read", 0)
        self.assertIsNone(error)
        self.assertEqual(calls, ["schnee-docs"])

    def test_timeout_with_skill_call_in_partial_output(self):
        body = f"cat <<'EOF'\n{SKILL_LINE}EOF\nsleep 5\n"
        claude = make_fake_claude(self.tmp.name, body)
        calls, error = trigger_eval.run_once(claude, "q", 1, "Read", 0)
        self.assertIsNone(error)
        self.assertEqual(calls, ["schnee-docs"])

    def test_timeout_without_skill_call_is_error(self):
        body = f"cat <<'EOF'\n{TEXT_LINE}EOF\nsleep 5\n"
        claude = make_fake_claude(self.tmp.name, body)
        calls, error = trigger_eval.run_once(claude, "q", 1, "Read", 0)
        self.assertIsNone(calls)
        self.assertEqual(error, "timeout (1s)")

    def test_nonzero_exit_without_skill_call_is_error(self):
        claude = make_fake_claude(self.tmp.name, "echo boom >&2\nexit 1\n")
        calls, error = trigger_eval.run_once(claude, "q", 5, "Read", 0)
        self.assertIsNone(calls)
        self.assertIn("boom", error)


if __name__ == "__main__":
    unittest.main()
