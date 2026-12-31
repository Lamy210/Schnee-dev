#!/usr/bin/env python3
"""change_report.sh の worktree mode 回帰と branch mode の契約テスト。

一時 Git リポジトリで clean/diverged/rename/binary/mode-only/特殊パス/
untracked/shallow/複数 merge-base/外部 diff 対策を検証する。
"""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT_FILES = ("change_report.sh", "change_report_branch.py")


class ChangeReportTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.home = self.base / "home"
        self.home.mkdir()
        self.env = os.environ.copy()
        self.env.update(
            {
                "HOME": str(self.home),
                "GIT_CONFIG_NOSYSTEM": "1",
                "GIT_CONFIG_GLOBAL": os.devnull,
                "GIT_PAGER": "cat",
            }
        )

    def make_repo(self, name="repo", init=True):
        repo = self.base / name
        repo.mkdir(parents=True)
        scripts_dir = repo / "scripts"
        scripts_dir.mkdir()
        for filename in SCRIPT_FILES:
            shutil.copy2(ROOT / "scripts" / filename, scripts_dir / filename)
        if init:
            self.git(repo, "init", "-q", "-b", "main")
            self.git(repo, "config", "user.email", "test@example.invalid")
            self.git(repo, "config", "user.name", "Test")
        return repo

    def git(self, repo, *args, check=True, env=None):
        proc = subprocess.run(
            ["git", "-C", str(repo)] + list(args),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env or self.env,
        )
        if check and proc.returncode != 0:
            self.fail("git %s failed (%s): %s" % (" ".join(args), proc.returncode, proc.stderr))
        return proc

    def write(self, repo, rel, content, mode=None):
        path = repo / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(content, bytes):
            path.write_bytes(content)
        else:
            path.write_text(content, encoding="utf-8")
        if mode is not None:
            os.chmod(str(path), mode)
        return path

    def commit_all(self, repo, message):
        self.git(repo, "add", "-A")
        self.git(repo, "commit", "-q", "-m", message)
        return self.git(repo, "rev-parse", "HEAD").stdout.strip()

    def run_report(self, repo, *args, env=None):
        run_env = self.env.copy()
        if env:
            run_env.update(env)
        return subprocess.run(
            ["bash", str(repo / "scripts" / "change_report.sh")] + list(args),
            cwd=str(repo),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=run_env,
        )

    def test_legacy_worktree_mode_is_preserved(self):
        repo = self.make_repo()
        self.write(repo, "old.txt", "a\n")
        self.commit_all(repo, "base commit")

        proc = self.run_report(repo)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertEqual(proc.stdout, "(変更なし)\n")
        self.assertEqual(proc.stderr, "")

        self.write(repo, "old.txt", "a\nb\n")
        self.write(repo, "new.txt", "new\n")
        proc = self.run_report(repo, "HEAD")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertTrue(proc.stdout.startswith("# 変更レポート (HEAD..working tree)"))
        for expected in (
            "## 状態",
            "## ファイルごとの増減",
            "old.txt",
            "new.txt (new)",
            "## 合計",
            "## 直近のコミット",
            "base commit",
            "## 確認",
            "差分: git diff HEAD -- <path>",
            "検査: bash scripts/check_skills.sh && bash scripts/check_evals.sh",
        ):
            self.assertIn(expected, proc.stdout)

    def test_branch_clean_zero_diff_and_working_tree_excluded(self):
        repo = self.make_repo()
        self.write(repo, "a.txt", "a\n")
        base_sha = self.commit_all(repo, "base")
        self.write(repo, "dirty.txt", "dirty\n")
        self.write(repo, "staged.txt", "staged\n")
        self.git(repo, "add", "staged.txt")

        proc = self.run_report(repo, "--mode", "branch", "--base", "HEAD")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("mode=branch\n", proc.stdout)
        self.assertIn("base=HEAD@%s\n" % base_sha, proc.stdout)
        self.assertIn("head=HEAD@%s\n" % base_sha, proc.stdout)
        self.assertIn("merge-base=%s\n" % base_sha, proc.stdout)
        self.assertIn("files=0 covered=0 total=0 remaining=0", proc.stdout)
        self.assertIn("## 変更ファイル\n  (なし)", proc.stdout)
        self.assertNotIn("dirty.txt", proc.stdout)
        self.assertNotIn("staged.txt", proc.stdout)

    def test_branch_diverged_uses_merge_base_and_excludes_base_changes(self):
        repo = self.make_repo()
        self.write(repo, "shared.txt", "base\n")
        self.write(repo, "base-only.txt", "base\n")
        base_sha = self.commit_all(repo, "base")
        self.git(repo, "checkout", "-q", "-b", "feat")
        self.write(repo, "shared.txt", "base\nfeat\n")
        self.write(repo, "feat-only.txt", "feat\n")
        feat_sha = self.commit_all(repo, "feat change")
        self.git(repo, "checkout", "-q", "main")
        self.write(repo, "base-only.txt", "base\nmain\n")
        self.write(repo, "main-only.txt", "main\n")
        self.commit_all(repo, "main change")
        self.git(repo, "checkout", "-q", "feat")
        self.write(repo, "shared.txt", "base\nfeat\ndirty\n")
        self.write(repo, "untracked.txt", "untracked\n")
        self.write(repo, "staged-new.txt", "staged\n")
        self.git(repo, "add", "staged-new.txt")

        proc = self.run_report(repo, "--mode", "branch", "--base", "main", "--head", "feat")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("base=main@", proc.stdout)
        self.assertIn("head=feat@%s\n" % feat_sha, proc.stdout)
        self.assertIn("merge-base=%s\n" % base_sha, proc.stdout)
        self.assertIn(
            'M  +1 -0  old_path="shared.txt" new_path="shared.txt" state=text mode=100644->100644',
            proc.stdout,
        )
        self.assertIn(
            'A  +1 -0  old_path=- new_path="feat-only.txt" state=text mode=000000->100644',
            proc.stdout,
        )
        self.assertIn("files=2 covered=2 total=2 remaining=0", proc.stdout)
        for excluded in ("base-only.txt", "main-only.txt", "untracked.txt", "staged-new.txt"):
            self.assertNotIn(excluded, proc.stdout)

    def test_branch_rename_binary_mode_only_and_special_paths(self):
        repo = self.make_repo()
        self.write(repo, "run.sh", "#!/bin/sh\necho hi\n")
        self.write(repo, "mode-only.sh", "#!/bin/sh\necho same\n", 0o644)
        self.write(repo, "bin.dat", b"\x00\x01\x02")
        self.write(repo, "a file.txt", "one\n")
        self.write(repo, "weird\nname.txt", "old\n")
        self.write(repo, "tab\tname.txt", "old\n")
        self.write(repo, 'quo"te.txt', "old\n")
        self.write(repo, "$(touch marker).txt", "old\n")
        self.commit_all(repo, "base")

        self.git(repo, "checkout", "-q", "-b", "feat")
        self.git(repo, "mv", "run.sh", "new-run.sh")
        os.chmod(str(repo / "mode-only.sh"), 0o755)
        self.write(repo, "bin.dat", b"\x00\x01\x03")
        self.write(repo, "a file.txt", "one\ntwo\n")
        for rel in ("weird\nname.txt", "tab\tname.txt", 'quo"te.txt', "$(touch marker).txt"):
            self.write(repo, rel, "old\nnew\n")
        self.commit_all(repo, "feat changes")

        proc = self.run_report(repo, "--mode", "branch", "--base", "main")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn(
            'R100  +0 -0  old_path="run.sh" new_path="new-run.sh" state=rename mode=100644->100644',
            proc.stdout,
        )
        self.assertIn(
            'M  +0 -0  old_path="mode-only.sh" new_path="mode-only.sh" state=mode-only mode=100644->100755',
            proc.stdout,
        )
        self.assertIn(
            'M  +? -?  old_path="bin.dat" new_path="bin.dat" state=binary mode=100644->100644',
            proc.stdout,
        )
        self.assertIn('old_path="weird\\nname.txt"', proc.stdout)
        self.assertIn('old_path="tab\\tname.txt"', proc.stdout)
        self.assertIn('old_path="quo\\"te.txt"', proc.stdout)
        self.assertIn('old_path="$(touch marker).txt"', proc.stdout)
        self.assertFalse((repo / "marker").exists())
        self.assertIn("remaining=0", proc.stdout)
        self.assertIn("binary=1", proc.stdout)
        self.assertIn("rename=1", proc.stdout)
        self.assertIn("mode_only=1", proc.stdout)

    def test_hunks_correspond_to_raw_numstat_and_snapshot_is_stable(self):
        repo = self.make_repo()
        self.write(repo, "lines.txt", "a\nb\nc\nd\ne\nf\ng\nh\n")
        self.write(repo, "ren.txt", "x\ny\nz\n")
        self.commit_all(repo, "base")
        self.git(repo, "checkout", "-q", "-b", "feat")
        self.write(repo, "lines.txt", "a\nc\nD\ne\nf\ng\nh\ni\n")
        self.git(repo, "mv", "ren.txt", "ren2.txt")
        self.write(repo, "ren2.txt", "x\nY\nz\n")
        self.commit_all(repo, "changes")

        proc = self.run_report(repo, "--mode", "branch", "--base", "main")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("status=complete\n", proc.stdout)
        self.assertIn("snapshot-check=stable\n", proc.stdout)
        self.assertIn("external-diff=disabled\n", proc.stdout)
        self.assertIn("textconv=disabled\n", proc.stdout)
        self.assertIn("path-encoding=nul-json\n", proc.stdout)
        self.assertIn("scope=merge-base..head\n", proc.stdout)
        self.assertIn(
            'old_path="lines.txt" new_path="lines.txt" state=text mode=100644->100644 '
            "hunks=old:2,1>new:1,0;old:4,1>new:3,1;old:8,0>new:8,1 lines=verified",
            proc.stdout,
        )
        self.assertIn(
            'old_path="ren.txt" new_path="ren2.txt" state=rename',
            proc.stdout,
        )
        self.assertIn("lines=verified", proc.stdout)
        self.assertIn("lines_verified=2 lines_mismatch=0 path_warnings=0", proc.stdout)

    def test_snapshot_ref_move_returns_3(self):
        repo = self.make_repo()
        self.write(repo, "a.txt", "a\n")
        self.commit_all(repo, "base")
        self.git(repo, "checkout", "-q", "-b", "feat")
        self.write(repo, "a.txt", "a\nb\n")
        self.commit_all(repo, "feat")
        self.write(repo, "a.txt", "a\nb\nc\n")
        next_sha = self.commit_all(repo, "next")
        self.git(repo, "update-ref", "refs/heads/feat", "HEAD~1")
        real_git = shutil.which("git")
        wrapper_dir = self.base / "bin"
        wrapper_dir.mkdir()
        wrapper = wrapper_dir / "git"
        wrapper.write_text(
            "#!/bin/sh\n"
            '"$REAL_GIT" "$@"\n'
            "status=$?\n"
            'if [ "$status" -eq 0 ]; then\n'
            '  case " $* " in\n'
            '    *" --raw "*) "$REAL_GIT" update-ref refs/heads/feat "$WRAPPER_NEW_HEAD" ;;\n'
            "  esac\n"
            "fi\n"
            'exit "$status"\n',
            encoding="utf-8",
        )
        os.chmod(str(wrapper), 0o755)

        proc = self.run_report(
            repo,
            "--mode",
            "branch",
            "--base",
            "main",
            env={
                "PATH": str(wrapper_dir) + os.pathsep + self.env["PATH"],
                "REAL_GIT": real_git,
                "WRAPPER_NEW_HEAD": next_sha,
            },
        )
        self.assertEqual(proc.returncode, 3, proc.stderr)
        self.assertIn("snapshot不一致", proc.stderr)
        self.assertEqual(proc.stdout, "")
        self.assertEqual(
            self.git(repo, "rev-parse", "refs/heads/feat").stdout.strip(), next_sha
        )

    def test_shallow_repository_returns_4(self):
        repo = self.make_repo()
        self.write(repo, "a.txt", "a\n")
        base_sha = self.commit_all(repo, "base")
        self.write(repo, "a.txt", "a\nb\n")
        self.commit_all(repo, "next")
        shallow_file = Path(self.git(repo, "rev-parse", "--git-path", "shallow").stdout.strip())
        if not shallow_file.is_absolute():
            shallow_file = repo / shallow_file
        shallow_file.write_text(base_sha + "\n", encoding="ascii")

        proc = self.run_report(repo, "--mode", "branch", "--base", "HEAD~1", "--head", "HEAD")
        self.assertEqual(proc.returncode, 4, proc.stderr)
        self.assertIn("shallow", proc.stderr)
        self.assertEqual(proc.stdout, "")

    def test_multiple_merge_bases_returns_4(self):
        repo = self.make_repo()
        self.write(repo, "base.txt", "base\n")
        self.commit_all(repo, "base")
        self.git(repo, "checkout", "-q", "-b", "a")
        self.write(repo, "a.txt", "a\n")
        self.git(repo, "add", "a.txt")
        self.git(repo, "commit", "-q", "-m", "a")
        a_sha = self.git(repo, "rev-parse", "HEAD").stdout.strip()
        self.git(repo, "checkout", "-q", "-b", "b", "main")
        self.write(repo, "b.txt", "b\n")
        self.git(repo, "add", "b.txt")
        self.git(repo, "commit", "-q", "-m", "b")
        b_sha = self.git(repo, "rev-parse", "HEAD").stdout.strip()
        self.git(repo, "checkout", "-q", "a")
        self.git(repo, "merge", "-q", "--no-ff", "-m", "m1", "b")
        tree = self.git(repo, "rev-parse", "HEAD^{tree}").stdout.strip()
        m2 = self.git(repo, "commit-tree", tree, "-p", b_sha, "-p", a_sha, "-m", "m2").stdout.strip()
        self.git(repo, "update-ref", "refs/heads/b", m2)

        proc = self.run_report(repo, "--mode", "branch", "--base", "a", "--head", "b")
        self.assertEqual(proc.returncode, 4, proc.stderr)
        self.assertIn("merge-base が一意に決まりません", proc.stderr)
        self.assertEqual(proc.stdout, "")

    def test_argument_errors_return_2(self):
        repo = self.make_repo()
        self.write(repo, "a.txt", "a\n")
        self.commit_all(repo, "base")
        cases = [
            ("--mode", "bogus"),
            ("--mode", "branch"),
            ("--mode", "branch", "--base", "main", "extra"),
            ("--base", "main"),
            ("--head", "HEAD"),
            ("--bogus",),
            ("--mode", "branch", "--base"),
            ("--mode", "branch", "--base", "--head", "HEAD"),
            ("--mode", "branch", "--base", "main", "--mode", "branch"),
            ("--mode", "worktree", "HEAD", "extra"),
        ]
        for args in cases:
            with self.subTest(args=args):
                proc = self.run_report(repo, *args)
                self.assertEqual(proc.returncode, 2, (args, proc.stdout, proc.stderr))
                self.assertIn("エラー:", proc.stderr)

    def test_invalid_ref_invalid_repo_and_help(self):
        repo = self.make_repo()
        self.write(repo, "a.txt", "a\n")
        self.commit_all(repo, "base")
        for args in (
            ("--mode", "branch", "--base", "does-not-exist"),
            ("--mode", "branch", "--base", "main", "--head", "does-not-exist"),
        ):
            with self.subTest(args=args):
                proc = self.run_report(repo, *args)
                self.assertEqual(proc.returncode, 3, proc.stderr)
                self.assertIn("エラー:", proc.stderr)

        non_repo = self.make_repo(name="not-a-repo", init=False)
        proc = self.run_report(non_repo, "--mode", "branch", "--base", "main")
        self.assertEqual(proc.returncode, 3, proc.stderr)

        proc = self.run_report(repo, "--help")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("--mode branch --base", proc.stdout)

    def test_external_diff_and_textconv_are_not_executed(self):
        repo = self.make_repo()
        evil = self.base / "evil.sh"
        evil.write_text('#!/bin/sh\n: > "$EVIL_MARKER"\n', encoding="utf-8")
        os.chmod(str(evil), 0o755)
        self.git(repo, "config", "diff.external", str(evil))
        self.git(repo, "config", "diff.evil.textconv", str(evil))
        self.write(repo, ".gitattributes", "secret.txt diff=evil\n")
        self.write(repo, "secret.txt", "one\n")
        self.commit_all(repo, "base")
        self.git(repo, "checkout", "-q", "-b", "feat")
        self.write(repo, "secret.txt", "one\ntwo\n")
        self.commit_all(repo, "feat")
        marker = self.base / "marker.txt"

        proc = self.run_report(
            repo,
            "--mode",
            "branch",
            "--base",
            "main",
            env={"EVIL_MARKER": str(marker)},
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertFalse(marker.exists())
        self.assertIn('old_path="secret.txt"', proc.stdout)
        self.assertIn("state=text", proc.stdout)


if __name__ == "__main__":
    unittest.main()
