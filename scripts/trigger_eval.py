#!/usr/bin/env python3
"""スキル発動率の実測。

evals/<skill>/evals.json のケースを claude CLI に流し、Skill ツールが
どのスキルを読み込んだかを数える。モデルは非決定的なので複数回実行し、
発動率 > 0.5 で合否とする。

使い方:
  python3 scripts/trigger_eval.py --dry-run
  python3 scripts/trigger_eval.py --skill schnee-review --runs 3
  python3 scripts/trigger_eval.py --limit 5 --timeout 180
  python3 scripts/trigger_eval.py --skill schnee-code-map --kind near_miss --contains "このPRをマージしてよいか判断して"

絞り込み:
  --kind は should_trigger,should_not_trigger,near_miss をカンマ区切りで指定する。
  --contains は query の部分文字列一致。どちらも省略時は全ケース対象。

前提:
  - claude CLI にログイン済み
  - 対象スキルが ~/.claude/skills など Claude Code の探索先に配置済み

タイムアウト:
  発動はタスク実行より前に起きる。timeout で打ち切った場合も、部分出力に
  Skill tool_use が記録されていれば発動として数える。記録されていない場合だけ
  実行エラーにする。
"""
import argparse
import json
import random
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EVALS = ROOT / "evals"


def load_cases(skill_filter):
    cases = []
    for path in sorted(EVALS.glob("*/evals.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        name = data.get("skill")
        if not name or (skill_filter and name != skill_filter):
            continue
        for query in data.get("should_trigger", []):
            cases.append((name, "should_trigger", query, name))
        for query in data.get("should_not_trigger", []):
            cases.append((name, "should_not_trigger", query, None))
        for item in data.get("near_miss", []):
            query = item.get("query")
            expected = item.get("expected_skill")
            if query and expected:
                cases.append((name, "near_miss", query, expected))
    return cases


def find_skill_calls(obj):
    """Claude Code の JSON 出力から Skill ツール呼び出しの skill 名を集める。"""
    found = []
    if isinstance(obj, dict):
        if obj.get("type") == "tool_use" and obj.get("name") == "Skill":
            payload = obj.get("input")
            if isinstance(payload, dict) and payload.get("skill"):
                found.append(payload["skill"])
        for value in obj.values():
            found.extend(find_skill_calls(value))
    elif isinstance(obj, list):
        for value in obj:
            found.extend(find_skill_calls(value))
    return found


def build_command(claude, query, allowed_tools, max_turns):
    # json 形式は要約だけでツール呼び出しが見えない。stream-json なら各イベントを読める。
    cmd = [claude, "-p", query, "--output-format", "stream-json", "--verbose"]
    if allowed_tools:
        cmd += ["--allowedTools", allowed_tools]
    if max_turns:
        cmd += ["--max-turns", str(max_turns)]
    return cmd


def _decode_text(data):
    if data is None:
        return ""
    if isinstance(data, bytes):
        return data.decode("utf-8", "replace")
    return data


def extract_skill_calls(stdout):
    """stream-json の各行から Skill ツール呼び出しの skill 名を集める。"""
    calls = []
    for line in _decode_text(stdout).splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            calls.extend(find_skill_calls(json.loads(line)))
        except json.JSONDecodeError:
            continue
    return calls


def run_once(claude, query, timeout, allowed_tools, max_turns):
    try:
        proc = subprocess.run(
            build_command(claude, query, allowed_tools, max_turns),
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as exc:
        # タイムアウト時も部分出力を調べる。Skill 呼び出しはタスク実行より
        # 前に記録されるため、発動の判定にタスク完了は不要。
        calls = extract_skill_calls(exc.stdout)
        if calls:
            return calls, None
        return None, f"timeout ({timeout}s)"
    calls = extract_skill_calls(proc.stdout)
    if proc.returncode != 0 and not calls:
        return None, (proc.stderr or proc.stdout).strip()[:200]
    return calls, None


def main():
    parser = argparse.ArgumentParser(description="スキル発動率の実測")
    parser.add_argument("--skill", help="1つのスキルだけ測る")
    parser.add_argument("--runs", type=int, default=3, help="ケースごとの実行回数 (default: 3)")
    parser.add_argument(
        "--kind",
        help="ケース種別で絞る (should_trigger,should_not_trigger,near_miss のカンマ区切り)",
    )
    parser.add_argument("--contains", help="query に含まれる部分文字列で絞る")
    parser.add_argument("--limit", type=int, default=0, help="先頭から何ケースだけ測るか (0=全部)")
    parser.add_argument("--sample", type=int, default=0, help="スキルごとに何ケースだけ抜き取るか (0=全部)")
    parser.add_argument("--seed", type=int, default=1, help="--sample の乱数シード")
    parser.add_argument("--timeout", type=int, default=180, help="1回あたりの秒数 (default: 180)")
    parser.add_argument("--claude", default="claude", help="claude コマンドのパス")
    parser.add_argument("--allowed-tools", default="Read,Grep,Glob", help="スキル実行中に許可するツール（カンマ区切り）")
    parser.add_argument("--max-turns", type=int, default=0, help="claude の最大ターン数 (0=制限なし)")
    parser.add_argument("--dry-run", action="store_true", help="実行せずコマンドだけ表示")
    args = parser.parse_args()

    if args.runs < 1:
        parser.error("--runs は 1 以上")

    cases = load_cases(args.skill)
    if args.kind is not None:
        allowed_kinds = {"should_trigger", "should_not_trigger", "near_miss"}
        kinds = [k.strip() for k in args.kind.split(",")]
        if not kinds or any(not k or k not in allowed_kinds for k in kinds):
            parser.error(
                "--kind は should_trigger,should_not_trigger,near_miss のカンマ区切りで指定する"
            )
        cases = [case for case in cases if case[1] in kinds]
    if args.contains is not None:
        if not args.contains:
            parser.error("--contains には空でない部分文字列を指定する")
        cases = [case for case in cases if args.contains in case[2]]
    if args.limit:
        cases = cases[: args.limit]
    if args.sample:
        grouped = {}
        for case in cases:
            grouped.setdefault(case[0], []).append(case)
        rng = random.Random(args.seed)
        cases = [
            case
            for name in sorted(grouped)
            for case in rng.sample(grouped[name], min(args.sample, len(grouped[name])))
        ]
    if not cases:
        print("NG: 対象の eval ケースがない")
        return 1

    if not args.dry_run and not shutil.which(args.claude):
        print(f"NG: {args.claude} が見つからない")
        return 1

    print(f"cases={len(cases)} runs={args.runs} invocations={len(cases) * args.runs}")
    failures = 0
    errors = 0
    total_seconds = 0.0
    for name, kind, query, expected in cases:
        if args.dry_run:
            cmd = build_command(args.claude, query, args.allowed_tools, args.max_turns)
            print(f"[dry-run] {kind} ({name}): {' '.join(cmd)}")
            continue
        hits = 0
        case_seconds = 0.0
        for _ in range(args.runs):
            started = time.monotonic()
            calls, error = run_once(args.claude, query, args.timeout, args.allowed_tools, args.max_turns)
            case_seconds += time.monotonic() - started
            if error:
                errors += 1
                print(f"  ! {name}: {error}")
                continue
            if expected is None:
                hits += name not in calls
            else:
                hits += expected in calls
        total_seconds += case_seconds
        rate = hits / args.runs
        passed = rate > 0.5
        if not passed:
            failures += 1
        label = expected or f"{name} を発動しない"
        print(
            f"{'PASS' if passed else 'FAIL'} {rate:.2f} ({hits}/{args.runs}) "
            f"{kind}: {query} -> {label} [{case_seconds / args.runs:.1f}s/回]"
        )

    if args.dry_run:
        return 0
    average = total_seconds / (len(cases) * args.runs)
    print(f"結果: {len(cases) - failures}/{len(cases)} ケース合格, 実行エラー {errors} 回, 平均 {average:.1f}s/回")
    return 1 if failures or errors else 0


if __name__ == "__main__":
    sys.exit(main())
