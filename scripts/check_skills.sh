#!/usr/bin/env bash
# skills/ と README の静的検査。失敗したら非ゼロで終了する。
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0

# 1. 各 SKILL.md: name がディレクトリ名と一致、description と「## 例」がある
for dir in skills/*/; do
  f="${dir}SKILL.md"
  base="$(basename "$dir")"
  if [ ! -f "$f" ]; then
    echo "NG: $f が存在しない"
    fail=1
    continue
  fi
  name="$(grep -m1 '^name:' "$f" | sed 's/^name:[[:space:]]*//' | tr -d '\"')"
  if [ "$name" != "$base" ]; then
    echo "NG: $f の name=\"$name\" がディレクトリ名 \"$base\" と一致しない"
    fail=1
  fi
  if ! grep -q '^description:' "$f"; then
    echo "NG: $f に description がない"
    fail=1
  fi
  if ! grep -q '^## 例' "$f"; then
    echo "NG: $f に「## 例」がない"
    fail=1
  fi
  lines="$(wc -l < "$f" | tr -d ' ')"
  if [ "$lines" -gt 500 ]; then
    echo "NG: $f が上限 500 行を超えている（${lines} 行）"
    fail=1
  elif [ "$lines" -gt 150 ]; then
    echo "WARN: $f が推奨 150 行を超えている（${lines} 行。上限 500 行）"
  fi
done

# 2. README の相対リンク先が実在する（外部URLは対象外）
links="$(grep -oE '\]\(((skills|instructions)/[^)]+)\)' README.md | sed 's/^\](//; s/)$//' | sort -u)"
if [ -z "$links" ]; then
  echo "NG: README に skills/・instructions/ へのリンクが見つからない"
  fail=1
fi
while IFS= read -r p; do
  [ -z "$p" ] && continue
  if [ ! -f "$p" ]; then
    echo "NG: README のリンク先 $p が存在しない"
    fail=1
  fi
done <<< "$links"

# 3. instructions/common.md が存在する（READMEから参照）
if [ ! -f instructions/common.md ]; then
  echo "NG: instructions/common.md が存在しない"
  fail=1
fi

# 4. SKILL.md が参照する references/ のファイルが実在する
for f in skills/*/SKILL.md; do
  dir="$(dirname "$f")"
  while IFS= read -r ref; do
    [ -z "$ref" ] && continue
    if [ ! -f "$dir/$ref" ]; then
      echo "NG: $f が参照する $ref が存在しない"
      fail=1
    fi
  done < <(grep -oE 'references/[A-Za-z0-9._/-]+' "$f" | sort -u)
done

# 5. スキルはプラットフォーム固有語を含めない（docs/README は対象外）
if grep -rnE 'MCP|OpenCode|Claude Code|Codex' skills/ >/dev/null 2>&1; then
  echo "NG: skills/ にプラットフォーム固有語（MCP/OpenCode/Claude Code/Codex）がある"
  grep -rnE 'MCP|OpenCode|Claude Code|Codex' skills/ || true
  fail=1
fi

# 6. 読みやすさ・例の契約: 最初の15行に対象/非対象、## 例 に正常・境界・情報不足
for f in skills/*/SKILL.md; do
  if ! head -n 15 "$f" | grep -q '非対象'; then
    echo "NG: $f の最初の15行に「非対象」がない"
    fail=1
  fi
  example="$(awk '/^## 例/{flag=1} flag' "$f")"
  for label in 正常 境界 情報不足; do
    if ! printf '%s' "$example" | grep -q "$label"; then
      echo "NG: $f の「## 例」に $label の例がない"
      fail=1
    fi
  done
done

# 7. コード理解の共通出力契約は code-map を正本とし、4スキルの配布コピーが同一内容か確認する
canonical_ref="skills/schnee-code-map/references/ir-lite-contract.md"
if [ ! -f "$canonical_ref" ]; then
  echo "NG: 共通出力契約の正本 $canonical_ref が存在しない"
  fail=1
else
  for name in schnee-code-map schnee-learn schnee-debug schnee-research; do
    copy_ref="skills/$name/references/ir-lite-contract.md"
    if [ ! -f "$copy_ref" ]; then
      echo "NG: 共通出力契約のコピー $copy_ref が存在しない"
      fail=1
    elif ! cmp -s "$canonical_ref" "$copy_ref"; then
      echo "NG: $copy_ref が正本 $canonical_ref と一致しない（正本を変更したらコピーを同期する）"
      fail=1
    fi
  done
fi

# 8. 権限・秘密・外部照会の共通参照も code-map を正本とし、6スキルの配布コピーが同一か確認する
safety_ref="skills/schnee-code-map/references/safety-and-permissions.md"
if [ ! -f "$safety_ref" ]; then
  echo "NG: 安全境界の正本 $safety_ref が存在しない"
  fail=1
else
  for name in schnee-code-map schnee-learn schnee-debug schnee-research schnee-review schnee-test; do
    copy_ref="skills/$name/references/safety-and-permissions.md"
    if [ ! -f "$copy_ref" ]; then
      echo "NG: 安全境界のコピー $copy_ref が存在しない"
      fail=1
    elif ! cmp -s "$safety_ref" "$copy_ref"; then
      echo "NG: $copy_ref が正本 $safety_ref と一致しない（正本を変更したらコピーを同期する）"
      fail=1
    fi
  done
fi

if [ "$fail" -eq 0 ]; then
  echo "OK: 全チェック合格"
else
  echo "FAIL: 上記を確認"
fi
exit "$fail"
