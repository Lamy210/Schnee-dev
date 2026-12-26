#!/usr/bin/env bash
# install.sh の dry-run / apply / 保護の振る舞いを一時ディレクトリで確かめる。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
target="$tmp/skills"

# dry-run は何も作らない
out="$(bash "$ROOT/scripts/install.sh" --target "$target")"
printf '%s\n' "$out" | grep -q '^new    schnee-review$' || { echo 'NG: new が出ない'; exit 1; }
[ ! -d "$target" ] || { echo 'NG: dry-run で target が作られた'; exit 1; }

# apply でコピーする
bash "$ROOT/scripts/install.sh" --target "$target" --apply >/dev/null
[ -f "$target/schnee-review/SKILL.md" ] || { echo 'NG: apply でコピーされない'; exit 1; }

# 再実行は same
out="$(bash "$ROOT/scripts/install.sh" --target "$target")"
printf '%s\n' "$out" | grep -q '^same   schnee-review$' || { echo 'NG: same が出ない'; exit 1; }

# 差分があれば update と表示し、dry-run では変更しない
printf '\n# local change\n' >> "$target/schnee-review/SKILL.md"
out="$(bash "$ROOT/scripts/install.sh" --target "$target")"
printf '%s\n' "$out" | grep -q '^update schnee-review$' || { echo 'NG: update が出ない'; exit 1; }
grep -q 'local change' "$target/schnee-review/SKILL.md" || { echo 'NG: dry-run がファイルを変えた'; exit 1; }

# apply でリポジトリの内容に戻る
bash "$ROOT/scripts/install.sh" --target "$target" --apply >/dev/null
if grep -q 'local change' "$target/schnee-review/SKILL.md"; then
  echo 'NG: apply で更新されない'
  exit 1
fi

# リポジトリに無いスキルは消さない
mkdir -p "$target/local-skill"
printf 'local\n' > "$target/local-skill/SKILL.md"
bash "$ROOT/scripts/install.sh" --target "$target" --apply >/dev/null
[ -f "$target/local-skill/SKILL.md" ] || { echo 'NG: ローカルスキルが消えた'; exit 1; }

# リポジトリの skills/ を配置先にはできない
if bash "$ROOT/scripts/install.sh" --target "$ROOT/skills" >/dev/null 2>&1; then
  echo 'NG: skills/ への配置が通った'
  exit 1
fi

# 不明なオプションは失敗する
if bash "$ROOT/scripts/install.sh" --bogus >/dev/null 2>&1; then
  echo 'NG: 不明なオプションが通った'
  exit 1
fi

echo 'OK: install.sh テスト合格'
