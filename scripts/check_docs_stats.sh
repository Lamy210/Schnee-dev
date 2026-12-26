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
    text = open(f"skills/{name}/SKILL.md", encoding="utf-8").read()
    m = re.search(r'^description:\s*"?(.*?)"?\s*$', text, re.M)
    desc_total += len(m.group(1)) if m else 0
    skill_lines_total += len(text.splitlines())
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
fixture_count = 0
for path in sorted(glob.glob("evals/*/evals.json")):
    data = json.load(open(path, encoding="utf-8"))
    name = data.get("skill")
    for key in ("should_trigger", "should_not_trigger", "boundary", "insufficient_info", "near_miss"):
        eval_counts[key] += len(data.get(key, []))
    for q in data.get("should_not_trigger", []):
        neg_owners[q].add(name)
    for q in data.get("should_trigger", []):
        pos_owners[q].add(name)
    if (data.get("output_quality") or {}).get("fixture"):
        fixture_count += 1
eval_total = sum(eval_counts.values())
dup_neg_groups = sum(1 for owners in neg_owners.values() if len(owners) > 1)
hard_neg_by_skill = collections.Counter()
for q in neg_owners:
    if q in pos_owners:
        for owner in neg_owners[q]:
            hard_neg_by_skill[owner] += 1
hard_neg_count = sum(hard_neg_by_skill.values())
near_by_skill = collections.Counter()
for path in sorted(glob.glob("evals/*/evals.json")):
    data = json.load(open(path, encoding="utf-8"))
    for item in data.get("near_miss", []):
        near_by_skill[item.get("expected_skill")] += 1
near_total = sum(near_by_skill.values())
near_top5 = " / ".join(
    f"{name} {count}" for name, count in sorted(near_by_skill.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
)
long_body_lines = []
for name in skills:
    for idx, line in enumerate(open(f"skills/{name}/SKILL.md", encoding="utf-8").read().splitlines(), 1):
        if idx != 3 and len(line) > 220:
            long_body_lines.append(f"skills/{name}/SKILL.md:{idx} ({len(line)} 文字)")

mock_results = glob.glob("evals/*/result-*-mock.md")
all_results = glob.glob("evals/*/result-*.md")
non_mock_results = len(all_results) - len(mock_results)

doc = open("docs/skill-evaluation.md", encoding="utf-8").read()
readme = open("README.md", encoding="utf-8").read()
catalog = open("docs/skill-catalog.md", encoding="utf-8").read()

def check_match(pattern, label, expected_groups=None):
    m = re.search(pattern, doc)
    if not m:
        errors.append(f"docs/skill-evaluation.md: 記載が見つからない（{label}）")
        return None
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
check_match(r"- 結果ファイル `evals/<name>/result-\*\.md` は(\d+)件（コードマップ検証・発動実測 (\d+)件、模擬評価 (\d+)件）",
            "結果ファイル数", {1: str(len(all_results)), 2: str(non_mock_results), 3: str(len(mock_results))})

for name in skills:
    if f"skills/{name}/SKILL.md" not in readme:
        errors.append(f"README.md: {name} へのリンクがない")
    if f"| {name} |" not in catalog:
        errors.append(f"docs/skill-catalog.md: {name} の行がない")

if long_body_lines:
    errors.append("220 字を超える本文行がある: " + ", ".join(long_body_lines))
if errors:
    print("\n".join("NG: " + e for e in errors))
    sys.exit(1)
print(
    f"OK: docs 統計一致（skills={len(skills)}, desc={desc_total}, SKILL={skill_lines_total}, "
    f"refs={ref_lines_total}, eval={eval_total}, fixtures={fixture_count}, "
    f"results={len(all_results)}/{len(mock_results)} mock, dup_neg={dup_neg_groups}, hard_neg={hard_neg_count}, "
    f"near_top={near_top5}, long_body={len(long_body_lines)}）"
)
PY
