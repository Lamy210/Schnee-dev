#!/usr/bin/env python3
"""change_report.sh の branch mode 実装（読み取り専用）。

merge-base から head までのコミット済み差分だけを扱い、index/working tree/
untracked は含めない。git の出力は NUL 区切りで受け取り、特殊なパスでも壊れない。
"""
import json
import os
import re
import shlex
import subprocess
import sys

HUNK_RE = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def fail(message, code):
    print("エラー: " + message, file=sys.stderr)
    raise SystemExit(code)


def decode_path(value):
    return value.decode("utf-8", "backslashreplace")


def quote_path(value):
    return json.dumps(value, ensure_ascii=False)


def run_git(args, allow_fail=False):
    env = os.environ.copy()
    env.pop("GIT_EXTERNAL_DIFF", None)
    env["GIT_OPTIONAL_LOCKS"] = "0"
    env["GIT_PAGER"] = "cat"
    proc = subprocess.run(
        ["git", "--no-pager"] + args,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=env,
    )
    if proc.returncode != 0 and not allow_fail:
        detail = proc.stderr.decode("utf-8", "backslashreplace").strip()
        suffix = ": " + detail if detail else ""
        fail("git の実行に失敗しました（%s）%s" % (args[0], suffix), 3)
    return proc


def resolve_commit(ref, label):
    proc = run_git(["rev-parse", "--verify", "--quiet", ref + "^{commit}"], allow_fail=True)
    if proc.returncode != 0:
        fail("%s の ref を解決できません: %s" % (label, ref), 3)
    sha = proc.stdout.decode("ascii", "replace").strip()
    if not sha:
        fail("%s の ref を解決できません: %s" % (label, ref), 3)
    return sha


def parse_raw(data):
    tokens = data.split(b"\0")
    entries = []
    index = 0
    while index < len(tokens):
        token = tokens[index]
        index += 1
        if not token:
            continue
        if not token.startswith(b":"):
            raise ValueError("unexpected raw header")
        fields = token[1:].split(b" ")
        if len(fields) != 5:
            raise ValueError("unexpected raw fields")
        old_mode, new_mode, old_sha, new_sha, status = [decode_path(f) for f in fields]
        if len(old_mode) != 6 or len(new_mode) != 6 or not status:
            raise ValueError("unexpected raw metadata")
        old_path = None
        new_path = None
        prefix = status[0]
        if prefix in ("R", "C"):
            if index + 1 >= len(tokens):
                raise ValueError("missing rename paths")
            old_path = decode_path(tokens[index])
            new_path = decode_path(tokens[index + 1])
            index += 2
        else:
            if index >= len(tokens):
                raise ValueError("missing path")
            path = decode_path(tokens[index])
            index += 1
            if prefix == "A":
                new_path = path
            elif prefix == "D":
                old_path = path
            else:
                old_path = path
                new_path = path
        entries.append(
            {
                "status": status,
                "old_mode": old_mode,
                "new_mode": new_mode,
                "old_path": old_path,
                "new_path": new_path,
            }
        )
    return entries


def parse_numstat(data):
    tokens = data.split(b"\0")
    result = {}
    index = 0
    while index < len(tokens):
        token = tokens[index]
        index += 1
        if not token:
            continue
        fields = token.split(b"\t", 2)
        if len(fields) != 3:
            raise ValueError("unexpected numstat record")
        add_raw, del_raw, path_raw = fields
        if path_raw == b"":
            if index + 1 >= len(tokens):
                raise ValueError("missing numstat rename paths")
            old_path = decode_path(tokens[index])
            new_path = decode_path(tokens[index + 1])
            index += 2
            key = (old_path, new_path)
        else:
            path = decode_path(path_raw)
            key = (path, path)
        result[key] = (add_raw, del_raw)
    return result


def parse_count(raw):
    if raw == b"-":
        return None
    try:
        return int(raw.decode("ascii"))
    except (ValueError, UnicodeDecodeError):
        return None


def parse_hunks(data):
    hunks = []
    text = data.decode("utf-8", "backslashreplace")
    for line in text.splitlines():
        match = HUNK_RE.match(line)
        if match:
            old_start = int(match.group(1))
            old_count = int(match.group(2) or "1")
            new_start = int(match.group(3))
            new_count = int(match.group(4) or "1")
            hunks.append((old_start, old_count, new_start, new_count))
    return hunks


def is_unsafe_path(path):
    if path is None:
        return False
    if not path or path.startswith("/"):
        return True
    return ".." in path.split("/")


def entry_paths(entry):
    prefix = entry["status"][0]
    old_path = entry["old_path"]
    new_path = entry["new_path"]
    if prefix in ("R", "C"):
        return [old_path, new_path]
    if prefix == "A":
        return [new_path]
    if prefix == "D":
        return [old_path]
    return [new_path or old_path]


def main(argv):
    if len(argv) != 3:
        fail("branch mode の引数が不正です", 2)
    base_ref, head_ref = argv[1], argv[2]

    repo = run_git(["rev-parse", "--show-toplevel"], allow_fail=True)
    if repo.returncode != 0:
        fail("Git リポジトリを確認できません", 3)

    base_sha = resolve_commit(base_ref, "base")
    head_sha = resolve_commit(head_ref, "head")

    shallow = run_git(["rev-parse", "--is-shallow-repository"], allow_fail=True)
    if shallow.returncode == 0 and shallow.stdout.strip() == b"true":
        fail("shallow clone のため merge-base を一意に決められません（fetch は自動実行しません）", 4)

    merge = run_git(["merge-base", "--all", base_sha, head_sha], allow_fail=True)
    if merge.returncode != 0:
        fail("merge-base を取得できません（共通祖先なし、または履歴不足）", 4)
    candidates = merge.stdout.decode("ascii", "replace").split()
    if len(candidates) != 1:
        detail = ", ".join(candidates) if candidates else "なし"
        fail("merge-base が一意に決まりません（候補: %s）" % detail, 4)
    merge_base = candidates[0]

    common = [
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--find-renames",
        "-z",
    ]
    raw = run_git(common + ["--raw", merge_base, head_sha]).stdout
    numstat = run_git(common + ["--numstat", merge_base, head_sha]).stdout
    try:
        entries = parse_raw(raw)
        stats = parse_numstat(numstat)
    except ValueError as exc:
        fail("Git の差分出力を解釈できません: %s" % exc, 3)

    total = len(entries)
    covered = 0
    added_total = 0
    deleted_total = 0
    binary_count = 0
    rename_count = 0
    mode_only_count = 0
    unknown_lines = 0
    lines_verified = 0
    lines_mismatch = 0
    path_violations = 0
    report_files = []
    hunk_common = [
        "--literal-pathspecs",
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--find-renames",
        "--unified=0",
    ]
    for entry in entries:
        status = entry["status"]
        prefix = status[0]
        old_path = entry["old_path"]
        new_path = entry["new_path"]
        if prefix in ("R", "C"):
            key = (old_path, new_path)
        elif prefix == "A":
            key = (new_path, new_path)
        elif prefix == "D":
            key = (old_path, old_path)
        else:
            key = (old_path, new_path)
        item = stats.get(key)
        if item is None:
            add_raw = None
            del_raw = None
        else:
            covered += 1
            add_raw, del_raw = item
        add = parse_count(add_raw) if add_raw is not None else None
        delete = parse_count(del_raw) if del_raw is not None else None
        binary = add_raw == b"-" and del_raw == b"-"
        lines_unknown = not binary and (add is None or delete is None)

        hunk_mismatch = False
        hunks_text = "-"
        if binary:
            lines_check = "n/a"
        elif lines_unknown:
            lines_check = "unknown"
        elif add == 0 and delete == 0:
            lines_check = "verified"
            lines_verified += 1
        else:
            hunk_args = hunk_common + [merge_base, head_sha, "--"] + entry_paths(entry)
            hunks = parse_hunks(run_git(hunk_args).stdout)
            old_sum = sum(item[1] for item in hunks)
            new_sum = sum(item[3] for item in hunks)
            if old_sum == delete and new_sum == add:
                lines_check = "verified"
                lines_verified += 1
            else:
                lines_check = "mismatch"
                lines_mismatch += 1
                hunk_mismatch = True
            if hunks:
                hunks_text = ";".join(
                    "old:%d,%d>new:%d,%d" % item for item in hunks
                )

        mode_changed = prefix not in ("A", "D") and entry["old_mode"] != entry["new_mode"]
        states = []
        if prefix == "R":
            states.append("rename")
            rename_count += 1
        elif prefix == "C":
            states.append("copy")
            rename_count += 1
        if binary:
            states.append("binary")
            binary_count += 1
        if mode_changed:
            mode_only = not binary and not lines_unknown and add == 0 and delete == 0
            states.append("mode-only" if mode_only else "mode-change")
            if mode_only:
                mode_only_count += 1
        if lines_unknown:
            states.append("lines-unknown")
            unknown_lines += 1
        if hunk_mismatch:
            states.append("hunk-mismatch")
        if is_unsafe_path(old_path) or is_unsafe_path(new_path):
            states.append("untrusted-path")
            path_violations += 1
        if not states:
            states.append("text")

        if add is not None:
            added_total += add
        if delete is not None:
            deleted_total += delete
        add_text = "?" if add is None else str(add)
        delete_text = "?" if delete is None else str(delete)
        old_text = "-" if old_path is None else quote_path(old_path)
        new_text = "-" if new_path is None else quote_path(new_path)
        report_files.append(
            "%s  +%s -%s  old_path=%s new_path=%s state=%s mode=%s->%s hunks=%s lines=%s"
            % (
                status,
                add_text,
                delete_text,
                old_text,
                new_text,
                ",".join(states),
                entry["old_mode"],
                entry["new_mode"],
                hunks_text,
                lines_check,
            )
        )

    after_base = resolve_commit(base_ref, "base")
    after_head = resolve_commit(head_ref, "head")
    if after_base != base_sha or after_head != head_sha:
        fail(
            "実行中に ref が移動しました（snapshot不一致）: base=%s->%s head=%s->%s"
            % (base_sha, after_base, head_sha, after_head),
            3,
        )
    merge_after = run_git(["merge-base", "--all", base_sha, head_sha], allow_fail=True)
    if merge_after.returncode != 0 or merge_after.stdout.decode("ascii", "replace").split() != [merge_base]:
        fail("実行中に merge-base が変化しました（snapshot不一致）", 3)

    remaining = total - covered
    partial = bool(remaining or unknown_lines or lines_mismatch or path_violations)
    status_text = "partial" if partial else "complete"

    output = [
        "mode=branch",
        "base=%s@%s" % (base_ref, base_sha),
        "head=%s@%s" % (head_ref, head_sha),
        "merge-base=%s" % merge_base,
        "scope=merge-base..head",
        "status=%s" % status_text,
        "snapshot-check=stable",
        "external-diff=disabled",
        "textconv=disabled",
        "path-encoding=nul-json",
        "",
        "# 変更レポート (branch: %s...%s)" % (base_ref, head_ref),
        "## 比較基準",
        "scope=merge-base..head",
        "index/working-tree/untracked=excluded",
        "",
        "## 変更ファイル",
    ]
    output.extend(report_files)
    if not entries:
        output.append("  (なし)")
    output.extend(
        [
            "",
            "## 合計",
            (
                "files=%d covered=%d total=%d remaining=%d added=%d deleted=%d "
                "binary=%d rename=%d mode_only=%d unknown_lines=%d "
                "lines_verified=%d lines_mismatch=%d path_warnings=%d"
            )
            % (
                total,
                covered,
                total,
                remaining,
                added_total,
                deleted_total,
                binary_count,
                rename_count,
                mode_only_count,
                unknown_lines,
                lines_verified,
                lines_mismatch,
                path_violations,
            ),
            "",
            "## 次の確認",
        ]
    )
    revision = shlex.quote(merge_base + ".." + head_sha)
    output.append("  差分全体: git diff --no-ext-diff --no-textconv %s" % revision)
    output.append("  個別: git diff --no-ext-diff --no-textconv %s -- <path>" % revision)
    output.append(
        "  再実行: bash scripts/change_report.sh --mode branch --base %s --head %s"
        % (shlex.quote(base_ref), shlex.quote(head_ref))
    )
    print("\n".join(output))

    if partial:
        reasons = []
        if remaining:
            reasons.append(
                "行数情報の欠落 covered=%d total=%d remaining=%d" % (covered, total, remaining)
            )
        if unknown_lines:
            reasons.append("行数不明 %d件" % unknown_lines)
        if lines_mismatch:
            reasons.append("hunk計数不一致 %d件" % lines_mismatch)
        if path_violations:
            reasons.append("不正パス %d件" % path_violations)
        print("エラー: " + "; ".join(reasons), file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
