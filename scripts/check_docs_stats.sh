#!/usr/bin/env bash
# docs/skill-evaluation.md の現状値・カタログ網羅が実測と一致するか検査する。
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

python3 - <<'PY'
import collections
import glob
import json
import os
import re
import sys

errors = []

skills = sorted(os.path.basename(d.rstrip("/")) for d in glob.glob("skills/*/"))
desc_total = 0
skill_lines_total = 0
ref_lines_total = 0
ref_by_skill = {}
for name in skills:
    path = f"skills/{name}/SKILL.md"
    try:
        text = open(path, encoding="utf-8").read()
    except FileNotFoundError:
        errors.append(f"{path}: ファイルがない")
        text = ""
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        errors.append(f"{path}: frontmatter が --- で始まらない")
        fm_lines = []
    else:
        try:
            end = lines.index("---", 1)
            fm_lines = lines[1:end]
        except ValueError:
            errors.append(f"{path}: frontmatter が閉じていない")
            fm_lines = []
    desc_indices = [i for i, l in enumerate(fm_lines) if l.startswith("description:")]
    if len(desc_indices) != 1:
        errors.append(f"{path}: description 行が1行でない（{len(desc_indices)} 行）")
    elif (desc_indices[0] + 1 < len(fm_lines) and
          fm_lines[desc_indices[0] + 1].startswith((" ", "\t"))):
        errors.append(f"{path}: description が複数行になっている")
    # 本文中の "description:" 行を数えないよう、frontmatter だけから読む。
    m = re.search(r'^description:[ \t]*"?(.*?)"?[ \t]*$', "\n".join(fm_lines), re.M)
    desc_value = m.group(1) if m else ""
    if m and not desc_value:
        errors.append(f"{path}: description が空")
    desc_total += len(desc_value)
    skill_lines_total += len(lines)
    ref_lines = 0
    for path in glob.glob(f"skills/{name}/references/**/*", recursive=True):
        if os.path.isfile(path):
            ref_lines += len(open(path, encoding="utf-8").read().splitlines())
    ref_by_skill[name] = ref_lines
    ref_lines_total += ref_lines

package_sizes = {
    name: len(open(f"skills/{name}/SKILL.md", encoding="utf-8").read().splitlines()) + ref_by_skill[name]
    for name in skills
}
min_skill, min_size = min(package_sizes.items(), key=lambda kv: kv[1])
max_skill, max_size = max(package_sizes.items(), key=lambda kv: kv[1])

eval_counts = collections.Counter()
neg_owners = collections.defaultdict(set)
pos_owners = collections.defaultdict(set)
near_by_skill = collections.Counter()
fixture_count = 0
criteria_count = 0
for path in sorted(glob.glob("evals/*/evals.json")):
    data = json.load(open(path, encoding="utf-8"))
    name = data.get("skill")
    for key in ("should_trigger", "should_not_trigger", "boundary", "insufficient_info", "near_miss"):
        eval_counts[key] += len(data.get(key, []))
    for q in data.get("should_not_trigger", []):
        neg_owners[q].add(name)
    for q in data.get("should_trigger", []):
        pos_owners[q].add(name)
    for item in data.get("near_miss", []):
        near_by_skill[item.get("expected_skill")] += 1
    quality = data.get("output_quality") or {}
    if quality.get("fixture"):
        fixture_count += 1
    if quality.get("criteria"):
        criteria_count += 1
eval_total = sum(eval_counts.values())
dup_neg_groups = sum(1 for owners in neg_owners.values() if len(owners) > 1)
hard_neg_by_skill = collections.Counter()
for q in neg_owners:
    if q in pos_owners:
        for owner in neg_owners[q]:
            hard_neg_by_skill[owner] += 1
hard_neg_count = sum(hard_neg_by_skill.values())
near_total = sum(near_by_skill.values())
near_top5 = " / ".join(
    f"{name} {count}" for name, count in sorted(near_by_skill.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
)
long_body_lines = []
for name in skills:
    lines = open(f"skills/{name}/SKILL.md", encoding="utf-8").read().splitlines()
    fm_end = -1
    if lines and lines[0].strip() == "---":
        try:
            fm_end = lines.index("---", 1)
        except ValueError:
            pass
    for idx, line in enumerate(lines, 1):
        if fm_end >= 0 and idx <= fm_end + 1:
            continue
        if len(line) > 220:
            long_body_lines.append(f"skills/{name}/SKILL.md:{idx} ({len(line)} 文字)")
for path in sorted(glob.glob("skills/*/references/**/*", recursive=True)) + ["instructions/common.md"]:
    if not os.path.isfile(path):
        continue
    for idx, line in enumerate(open(path, encoding="utf-8").read().splitlines(), 1):
        if len(line) > 220:
            long_body_lines.append(f"{path}:{idx} ({len(line)} 文字)")

mock_results = glob.glob("evals/*/result-*-mock.md")
all_results = glob.glob("evals/*/result-*.md")
non_mock_results = len(all_results) - len(mock_results)
mock_verdicts = []
for path in sorted(mock_results):
    verdicts = re.findall(r"\|\s*総合\s*\|\s*\*\*(PASS|FAIL)\*\*\s*\|",
                          open(path, encoding="utf-8").read())
    mock_verdicts.append(verdicts[-1] if verdicts else None)
mock_pass = sum(1 for v in mock_verdicts if v == "PASS")
mock_fail = sum(1 for v in mock_verdicts if v == "FAIL")

result_json_files = sorted(glob.glob("evals/*/results/*.json"))
result_json_by_skill = collections.Counter(path.split("/")[1] for path in result_json_files)
for path in result_json_files:
    dir_name = path.split("/")[1]
    try:
        data = json.load(open(path, encoding="utf-8"))
    except json.JSONDecodeError as exc:
        errors.append(f"{path}: JSON が不正: {exc}")
        continue
    if data.get("skill") != dir_name:
        errors.append(f'{path}: skill="{data.get("skill")}" がディレクトリ名と一致しない')
    cases = data.get("cases")
    summary = data.get("summary") or {}
    if not isinstance(cases, list):
        errors.append(f"{path}: cases が配列でない")
    elif summary.get("total") != len(cases):
        errors.append(f"{path}: summary.total={summary.get('total')} が cases 件数 {len(cases)} と一致しない")

doc = open("docs/skill-evaluation.md", encoding="utf-8").read()
readme = open("README.md", encoding="utf-8").read()
catalog = open("docs/skill-catalog.md", encoding="utf-8").read()

def check_match(pattern, label, expected_groups=None):
    matches = list(re.finditer(pattern, doc))
    if not matches:
        errors.append(f"docs/skill-evaluation.md: 記載が見つからない（{label}）")
        return None
    if len(matches) > 1:
        errors.append(f"docs/skill-evaluation.md: 記載が重複している（{label}: {len(matches)} 件）")
    m = matches[0]
    if expected_groups:
        for idx, expected in expected_groups.items():
            if m.group(idx) != expected:
                errors.append(
                    f"docs/skill-evaluation.md: {label} が不一致（記載={m.group(idx)} / 実測={expected}）"
                )
    return m

check_match(r"- スキル: (\d+)本。description の合計は ([\d,]+) 文字", "スキル数・description",
            {1: str(len(skills)), 2: f"{desc_total:,}"})
check_match(r"- 本文: 合計 ([\d,]+) 行。references: 合計 ([\d,]+) 行（うち schnee-review が (\d+) 行）",
            "行数", {1: f"{skill_lines_total:,}", 2: f"{ref_lines_total:,}",
                   3: str(ref_by_skill.get("schnee-review", 0))})
check_match(r"- eval ケース: 合計 (\d+) 件\n  - should_trigger (\d+) / should_not_trigger (\d+) / boundary (\d+) / insufficient_info (\d+) / near_miss (\d+)",
            "eval ケース", {1: str(eval_total), 2: str(eval_counts["should_trigger"]),
                          3: str(eval_counts["should_not_trigger"]), 4: str(eval_counts["boundary"]),
                          5: str(eval_counts["insufficient_info"]), 6: str(eval_counts["near_miss"])})
check_match(r"パッケージ最小は (\S+) (\d+) 行、最大は (\S+) (\d+) 行。(\d+)本すべて 300 行以上",
            "パッケージ行数", {1: min_skill, 2: str(min_size), 3: max_skill, 4: str(max_size),
                            5: str(len(skills))})
if min_size < 300:
    errors.append(f"パッケージ最小が 300 行未満: {min_skill} {min_size}")
check_match(r"- fixture を持つのは(\d+)本", "fixture 保有数", {1: str(fixture_count)})
check_match(r"使い回していない（(\d+)組", "負例の重複組数", {1: str(dup_neg_groups)})
hard_breakdown = " / ".join(
    f"{name} {count}" for name, count in sorted(hard_neg_by_skill.items(), key=lambda kv: (-kv[1], kv[0]))
)
check_match(r"「難しい負例」は (\d+)件（([^）]+)）", "難しい負例",
            {1: str(hard_neg_count), 2: hard_breakdown})
check_match(r"- near_miss の行き先（(\d+)件）の上位5: ([^\n]+)", "near_miss 行き先",
            {1: str(near_total), 2: near_top5})
check_match(r"near_miss (\d+)件のうち(\d+)件が review を正解として指す", "§3 near_miss と review",
            {1: str(near_total), 2: str(near_by_skill.get("schnee-review", 0))})
check_match(r"- 結果ファイル `evals/<name>/result-\*\.md` は(\d+)件（コードマップ検証・発動実測 (\d+)件、模擬評価 (\d+)件）",
            "結果ファイル数", {1: str(len(all_results)), 2: str(non_mock_results), 3: str(len(mock_results))})
result_json_breakdown = " / ".join(
    f"{name} {count}"
    for name, count in sorted(result_json_by_skill.items(), key=lambda kv: (-kv[1], kv[0]))
)
check_match(r"- 発動実測の JSON 記録 `evals/<name>/results/\*\.json` は(\d+)件（([^）]+)）",
            "発動実測の JSON 記録", {1: str(len(result_json_files)), 2: result_json_breakdown})
check_match(r"全(\d+)本に criteria、(\d+)本に fixture。模擬評価(\d+)本（(\d+) PASS / (\d+) FAIL、§14）",
            "§1 出力層の証拠", {1: str(len(skills)), 2: str(criteria_count), 3: str(len(mock_results)),
                             4: str(mock_pass), 5: str(mock_fail)})
unresolved = [
    f"{path} ({verdict})"
    for path, verdict in zip(sorted(mock_results), mock_verdicts)
    if verdict not in ("PASS", "FAIL")
]
if unresolved:
    errors.append("模擬評価結果の PASS/FAIL を判定できないファイルがある: " + ", ".join(unresolved))
check_match(r"description の常時コスト \| (\d+)本で ([\d,]+) 文字", "§9 description の常時コスト",
            {1: str(len(skills)), 2: f"{desc_total:,}"})
check_match(r"本文 \+ references \| ([\d,]+) 行 \+ ([\d,]+) 行", "§9 本文と references",
            {1: f"{skill_lines_total:,}", 2: f"{ref_lines_total:,}"})
check_match(r"eval 1周 \| (\d+) ケース × 3 回 = ([\d,]+) 回", "§9 eval 1周",
            {1: str(eval_total), 2: f"{eval_total * 3:,}"})

system_doc = open("docs/skill-system.md", encoding="utf-8").read()
# review が最大でなくなっても検査を飛ばさない（最大かどうかは §2 の最大行数で別途検査する）。
m = re.search(r"`schnee-review` はレビュー手順と TS 固有チェックのため (\d+) 行", system_doc)
if not m:
    errors.append("docs/skill-system.md: schnee-review のパッケージ行数の理由が見つからない")
elif m.group(1) != str(package_sizes.get("schnee-review", 0)):
    errors.append(
        "docs/skill-system.md: schnee-review の行数が不一致"
        f"（記載={m.group(1)} / 実測={package_sizes.get('schnee-review', 0)}）"
    )

for name in skills:
    if f"skills/{name}/SKILL.md" not in readme:
        errors.append(f"README.md: {name} へのリンクがない")
    if f"| {name} |" not in catalog:
        errors.append(f"docs/skill-catalog.md: {name} の行がない")
readme_links = re.findall(r"\]\(skills/(schnee-[a-z0-9-]+)/SKILL\.md\)", readme)
if len(readme_links) != len(set(readme_links)):
    errors.append("README.md: 同じスキルへのリンクが重複している")
if set(readme_links) != set(skills):
    errors.append("README.md: スキルへのリンク数が skills/ と一致しない")
catalog_section = catalog.split("## 統合", 1)[0]
catalog_rows = re.findall(r"^\| (schnee-[a-z0-9-]+) \|", catalog_section, re.M)
if len(catalog_rows) != len(set(catalog_rows)):
    errors.append("docs/skill-catalog.md: 現行スキル一覧に重複行がある")
if set(catalog_rows) != set(skills):
    errors.append("docs/skill-catalog.md: 現行スキル一覧の行数が skills/ と一致しない")
for path in sorted(glob.glob("scripts/*.sh")):
    if not os.access(path, os.X_OK):
        errors.append(f"{path}: 実行ビットがない")

if long_body_lines:
    errors.append("220 字を超える本文行がある: " + ", ".join(long_body_lines))
if errors:
    print("\n".join("NG: " + e for e in errors))
    sys.exit(1)
print(
    f"OK: docs 統計一致（skills={len(skills)}, desc={desc_total}, SKILL={skill_lines_total}, "
    f"refs={ref_lines_total}, eval={eval_total}, fixtures={fixture_count}, "
    f"results={len(all_results)}/{len(mock_results)} mock, json_results={len(result_json_files)}, "
    f"dup_neg={dup_neg_groups}, hard_neg={hard_neg_count}, "
    f"near_top={near_top5}, long_body={len(long_body_lines)}）"
)
PY
