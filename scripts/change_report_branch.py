#!/usr/bin/env python3
"""change_report.sh の branch mode 実装（読み取り専用）。

merge-base から head までのコミット済み差分だけを扱い、index/working tree/
untracked は含めない。git の出力は NUL 区切りで受け取り、特殊なパスでも壊れない。
"""
import json
import os
import shlex
import subprocess
import sys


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

    print("mode=branch")
    print("base=%s@%s" % (base_ref, base_sha))
    print("head=%s@%s" % (head_ref, head_sha))
    print("merge-base=%s" % merge_base)
    print()
    print("# 変更レポート (branch: %s...%s)" % (base_ref, head_ref))
    print("## 比較基準")
    print("scope=merge-base..head")
    print("index/working-tree/untracked=excluded")
    print()
    print("## 変更ファイル")

    total = len(entries)
    covered = 0
    added_total = 0
    deleted_total = 0
    binary_count = 0
    rename_count = 0
    mode_only_count = 0
    unknown_lines = 0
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
        print(
            "%s  +%s -%s  old_path=%s new_path=%s state=%s mode=%s->%s"
            % (
                status,
                add_text,
                delete_text,
                old_text,
                new_text,
                ",".join(states),
                entry["old_mode"],
                entry["new_mode"],
            )
        )

    if not entries:
        print("  (なし)")

    remaining = total - covered
    print()
    print("## 合計")
    print(
        "files=%d covered=%d total=%d remaining=%d added=%d deleted=%d binary=%d rename=%d mode_only=%d unknown_lines=%d"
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
        )
    )
    print()
    print("## 次の確認")
    revision = shlex.quote(merge_base + ".." + head_sha)
    print("  差分全体: git diff --no-ext-diff --no-textconv %s" % revision)
    print("  個別: git diff --no-ext-diff --no-textconv %s -- <path>" % revision)
    print(
        "  再実行: bash scripts/change_report.sh --mode branch --base %s --head %s"
        % (shlex.quote(base_ref), shlex.quote(head_ref))
    )

    if remaining or unknown_lines:
        print(
            "エラー: 行数情報を取得できない変更があります（covered=%d total=%d remaining=%d unknown_lines=%d）"
            % (covered, total, remaining, unknown_lines),
            file=sys.stderr,
        )
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
