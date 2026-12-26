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

if [ "$fail" -eq 0 ]; then
  echo "OK: 全チェック合格"
else
  echo "FAIL: 上記を確認"
fi
exit "$fail"
