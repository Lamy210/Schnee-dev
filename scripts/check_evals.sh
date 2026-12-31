#!/usr/bin/env bash
# evals/ と description の静的検査。失敗したら非ゼロで終了する。
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

fail=0

# 1. description は Agent Skills 仕様の上限 1024 文字以内
for f in skills/*/SKILL.md; do
  len="$(python3 - "$f" <<'PY'
import re, sys
text = open(sys.argv[1], encoding="utf-8").read()
m = re.search(r'^description:[ \t]*(.*)$', text, re.M)
if not m:
    print(-1)
else:
    value = m.group(1).strip()
    if len(value) >= 2 and value[0] == value[-1] == '"':
        value = value[1:-1]
    print(len(value))
PY
)"
  if [ "$len" -eq -1 ]; then
    echo "NG: $f に description がない"
    fail=1
  elif [ "$len" -gt 1024 ]; then
    echo "NG: $f の description が $len 文字（上限 1024）"
    fail=1
  fi
done

# 2. eval の構造・件数・重複・near_miss の参照先
python3 - <<'PY' || fail=1
import glob, json, os, sys, unicodedata

skills = {os.path.basename(d.rstrip("/")) for d in glob.glob("skills/*/")}
required = {
    "should_trigger": 5,
    "should_not_trigger": 5,
    "boundary": 3,
    "insufficient_info": 2,
    "near_miss": 3,
}
SIMILARITY_WARN_THRESHOLD = 0.50
errors = []
warnings = []
positive_owner = {}
negative_owner = {}
case_id_owner = {}
case_prompt_owner = {}
positive_entries = []
should_trigger_by_skill = {}
near_miss_entries = []
eval_files = sorted(glob.glob("evals/*/evals.json"))


def normalize(text):
    normalized = unicodedata.normalize("NFKC", text).lower()
    return "".join(
        ch for ch in normalized
        if not ch.isspace() and unicodedata.category(ch)[0] not in ("P", "Z")
    )


def trigram_set(text):
    return {text[i:i + 3] for i in range(max(0, len(text) - 2))}


def jaccard(a, b):
    grams_a, grams_b = trigram_set(a), trigram_set(b)
    union = grams_a | grams_b
    return len(grams_a & grams_b) / len(union) if union else 0.0


for path in eval_files:
    name = os.path.basename(os.path.dirname(path))
    try:
        data = json.load(open(path, encoding="utf-8"))
    except Exception as exc:
        errors.append(f"{path}: JSON が不正: {exc}")
        continue
    if data.get("skill") != name:
        errors.append(f'{path}: skill="{data.get("skill")}" がディレクトリ名と一致しない')
    for key, minimum in required.items():
        items = data.get(key, [])
        if len(items) < minimum:
            errors.append(f"{path}: {key} が {len(items)} 件（最低 {minimum}）")
    quality = data.get("output_quality") or {}
    if not quality.get("criteria"):
        errors.append(f"{path}: output_quality.criteria がない")
    for key in ("fixture", "expected_findings", "expected_path", "expected_output"):
        targets = quality.get(key)
        if not targets:
            continue
        if isinstance(targets, str):
            targets = [targets]
        for target in targets:
            if not os.path.exists(target):
                errors.append(f"{path}: output_quality.{key} の参照先 {target} が存在しない")
    # 実行役に fixture 一式を渡しても採点用の正解が混ざらないようにする。
    def paths_for(key):
        targets = quality.get(key) or []
        return [targets] if isinstance(targets, str) else targets

    for fixture in paths_for("fixture"):
        fixture_path = os.path.realpath(fixture)
        for key in ("expected_findings", "expected_path", "expected_output"):
            for answer in paths_for(key):
                answer_path = os.path.realpath(answer)
                if (answer_path == fixture_path or
                    (os.path.isdir(fixture_path) and
                     os.path.commonpath([fixture_path, answer_path]) == fixture_path)):
                    errors.append(f"{path}: 採点用 {key} {answer} が入力 fixture {fixture} に含まれる")
    cases = quality.get("cases")
    if cases is not None:
        if not isinstance(cases, list):
            errors.append(f"{path}: output_quality.cases が配列でない")
        else:
            seen_case_ids = set()
            for index, case in enumerate(cases):
                at = f"{path}: output_quality.cases[{index}]"
                if not isinstance(case, dict):
                    errors.append(f"{at}: オブジェクトが必要")
                    continue
                case_id = case.get("id")
                if not isinstance(case_id, str) or not case_id:
                    errors.append(f"{at}: id が必要")
                elif case_id in seen_case_ids:
                    errors.append(f"{at}: 同一スキル内で id {case_id} が重複")
                else:
                    seen_case_ids.add(case_id)
                    owner = case_id_owner.get(case_id)
                    if owner and owner[0] != name:
                        errors.append(f"{at}: id {case_id} が {owner[0]} と重複")
                    elif not owner:
                        case_id_owner[case_id] = (name, index)
                if not isinstance(case.get("requirement"), str) or not case.get("requirement"):
                    errors.append(f"{at}: requirement が必要")
                prompt = case.get("prompt")
                prompts = [prompt] if isinstance(prompt, str) else prompt
                if not isinstance(prompts, list) or not prompts or not all(isinstance(q, str) and q for q in prompts):
                    errors.append(f"{at}: prompt が必要")
                else:
                    for q in prompts:
                        q_norm = normalize(q)
                        owner = case_prompt_owner.get(q_norm)
                        if owner:
                            errors.append(f"{at}: prompt が {owner} と正規化後に重複「{q}」")
                        else:
                            case_prompt_owner[q_norm] = f"{path} cases[{index}]"
                criteria = case.get("criteria")
                if not isinstance(criteria, list) or not criteria or not all(isinstance(c, str) and c for c in criteria):
                    errors.append(f"{at}: criteria が必要")
                fixtures = case.get("fixture")
                fixture_targets = [fixtures] if isinstance(fixtures, str) else fixtures
                if not isinstance(fixture_targets, list) or not fixture_targets or not all(isinstance(f, str) and f for f in fixture_targets):
                    errors.append(f"{at}: fixture が必要")
                    fixture_targets = []
                expected = case.get("expected_output")
                if not isinstance(expected, str) or not expected:
                    errors.append(f"{at}: expected_output が必要")
                else:
                    if not os.path.exists(expected):
                        errors.append(f"{at}: expected_output の参照先 {expected} が存在しない")
                    expected_path = os.path.realpath(expected)
                    for fixture in fixture_targets:
                        if not os.path.exists(fixture):
                            errors.append(f"{at}: fixture の参照先 {fixture} が存在しない")
                            continue
                        fixture_path = os.path.realpath(fixture)
                        if (expected_path == fixture_path or
                            (os.path.isdir(fixture_path) and
                             os.path.commonpath([fixture_path, expected_path]) == fixture_path)):
                            errors.append(f"{at}: 採点用 expected_output {expected} が入力 fixture {fixture} に含まれる")
    # その他の重複は同一スキル内だけを見る。別スキルで同じプロンプトが
    # 正例・負例になるのは near_miss として意図的なため。
    # 表記ゆれ・句読点差も重複とみなすため正規化して比較する。
    seen = {}
    for key in ("should_trigger", "should_not_trigger", "boundary", "insufficient_info"):
        for query in data.get(key, []):
            query_norm = normalize(query)
            if query_norm in seen:
                errors.append(
                    f"{path}: 同一スキル内で正規化後に重複クエリ「{query}」"
                    f"（{seen[query_norm]} と）"
                )
            else:
                seen[query_norm] = key
            if key == "should_trigger":
                # 同じプロンプトが複数スキルの正例になると、どちらが正解か決められない。
                owner = positive_owner.get(query_norm)
                if owner and owner[0] != name:
                    errors.append(
                        f"{path}: should_trigger「{query}」が "
                        f"{owner[0]} の「{owner[1]}」と正規化後に同一"
                    )
                elif not owner:
                    positive_owner[query_norm] = (name, query)
                positive_entries.append((name, query, query_norm))
                should_trigger_by_skill.setdefault(name, []).append((query, query_norm))
    # 同じ負例を複数スキルで使い回すと、境界の検出力が落ちる。
    for query in data.get("should_not_trigger", []):
        owner = negative_owner.get(query)
        if owner and owner != name:
            errors.append(f'{path}: 「{query}」が {owner} と {name} の両方の should_not_trigger になっている')
        negative_owner[query] = name
    for item in data.get("near_miss", []):
        query = item.get("query")
        target = item.get("expected_skill")
        if not query or not target:
            errors.append(f"{path}: near_miss に query / expected_skill が欠けている: {item}")
            continue
        if target not in skills:
            errors.append(f'{path}: near_miss の expected_skill "{target}" が存在しない')
        if target == name:
            errors.append(f'{path}: near_miss の expected_skill が自分自身 "{target}"')
        query_norm = normalize(query)
        if query_norm in seen:
            errors.append(
                f"{path}: 同一スキル内で正規化後に重複クエリ「{query}」"
                f"（{seen[query_norm]} と）"
            )
        else:
            seen[query_norm] = "near_miss"
        near_miss_entries.append((path, query, target, query_norm))

covered = {os.path.basename(os.path.dirname(p)) for p in eval_files}
for name in sorted(skills - covered):
    errors.append(f"evals/{name}/evals.json がない")

# should_trigger 同士の高類似警告（同一スキル内・異スキル間の両方）。
for i, (skill_a, query_a, norm_a) in enumerate(positive_entries):
    for skill_b, query_b, norm_b in positive_entries[i + 1:]:
        if norm_a == norm_b:
            continue
        score = jaccard(norm_a, norm_b)
        if score >= SIMILARITY_WARN_THRESHOLD:
            scope = "異スキル" if skill_a != skill_b else "同スキル"
            warnings.append((
                score,
                f"WARN: should_trigger 高類似 Jaccard={score:.3f}（{scope}）: "
                f"{skill_a}「{query_a}」 / {skill_b}「{query_b}」",
            ))

# near_miss は expected_skill の should_trigger と比較する。
for path, query, target, query_norm in near_miss_entries:
    for target_query, target_norm in should_trigger_by_skill.get(target, []):
        if query_norm == target_norm:
            errors.append(
                f"{path}: near_miss「{query}」(expected_skill={target}) が "
                f"{target} の should_trigger「{target_query}」と正規化後に同一"
            )
            continue
        score = jaccard(query_norm, target_norm)
        if score >= SIMILARITY_WARN_THRESHOLD:
            warnings.append((
                score,
                f"WARN: near_miss 高類似 Jaccard={score:.3f}: "
                f"{path}「{query}」(expected_skill={target}) / "
                f"{target} should_trigger「{target_query}」",
            ))

warnings.sort(key=lambda item: (-item[0], item[1]))
for _, message in warnings:
    print(message)
if warnings:
    print(f"WARN: 高類似の正例ペア {len(warnings)} 件（閾値 {SIMILARITY_WARN_THRESHOLD:.2f}）")

if errors:
    print("\n".join("NG: " + e for e in errors))
    sys.exit(1)
print(f"OK: {len(skills)} スキルの eval 構造チェック合格")
PY

if [ "$fail" -eq 0 ]; then
  echo "OK: eval チェック合格"
else
  echo "FAIL: 上記を確認"
fi
exit "$fail"
