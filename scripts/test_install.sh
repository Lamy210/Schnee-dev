#!/usr/bin/env bash
# install.sh の dry-run / apply / 保護の振る舞いを一時ディレクトリで確かめる。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
target="$tmp/skills"

expect_exit() {
  local want="$1" label="$2"; shift 2
  local rc=0
  "$@" >/dev/null 2>&1 || rc=$?
  if [ "$rc" -ne "$want" ]; then
    echo "NG: $label の終了コードが $rc（期待 $want）"
    exit 1
  fi
}

# --help は成功し、使い方を表示する
out="$(bash "$ROOT/scripts/install.sh" --help)"
printf '%s\n' "$out" | grep -q '^使い方:' || { echo 'NG: --help に使い方が出ない'; exit 1; }

# dry-run は何も作らない
out="$(bash "$ROOT/scripts/install.sh" --target "$target")"
printf '%s\n' "$out" | grep -q '^new    schnee-review$' || { echo 'NG: new が出ない'; exit 1; }
[ ! -d "$target" ] || { echo 'NG: dry-run で target が作られた'; exit 1; }

# apply でコピーする
bash "$ROOT/scripts/install.sh" --target "$target" --apply >/dev/null
[ -f "$target/schnee-review/SKILL.md" ] || { echo 'NG: apply でコピーされない'; exit 1; }

# 共通出力契約の正本と配布コピーが配置先で解決できる
for name in schnee-code-map schnee-learn schnee-debug schnee-research; do
  ref="$target/$name/references/ir-lite-contract.md"
  [ -f "$ref" ] || { echo "NG: 共通出力契約が $name に配置されない"; exit 1; }
done
cmp -s "$target/schnee-code-map/references/ir-lite-contract.md" "$target/schnee-learn/references/ir-lite-contract.md" || {
  echo 'NG: 配置先で共通出力契約の正本とコピーが一致しない'; exit 1;
}

# 安全境界の正本と6スキルの配布コピーも配置先で解決できる
for name in schnee-code-map schnee-learn schnee-debug schnee-research schnee-review schnee-test; do
  ref="$target/$name/references/safety-and-permissions.md"
  [ -f "$ref" ] || { echo "NG: 安全境界の参照が $name に配置されない"; exit 1; }
  cmp -s "$target/schnee-code-map/references/safety-and-permissions.md" "$ref" || {
    echo "NG: 配置先で $name の安全境界参照が正本と一致しない"; exit 1;
  }
done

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

# リポジトリの skills/ を配置先にはできない（終了コード2）
expect_exit 2 'リポジトリ skills/' bash "$ROOT/scripts/install.sh" --target "$ROOT/skills"

# 不明なオプション・--target の欠落・空の --target は終了コード2
expect_exit 2 '不明なオプション' bash "$ROOT/scripts/install.sh" --bogus
expect_exit 2 '--target の引数なし' bash "$ROOT/scripts/install.sh" --target
expect_exit 2 '--target が空' bash "$ROOT/scripts/install.sh" --target ""

# 相対パスの target を受け付ける
(
  cd "$tmp"
  bash "$ROOT/scripts/install.sh" --target rel-skills --apply >/dev/null
)
[ -f "$tmp/rel-skills/schnee-review/SKILL.md" ] || { echo 'NG: 相対 target にコピーされない'; exit 1; }

# ~/ で始まる target は HOME を展開する
mkdir -p "$tmp/home"
HOME="$tmp/home" bash "$ROOT/scripts/install.sh" --target '~/skills' --apply >/dev/null
[ -f "$tmp/home/skills/schnee-review/SKILL.md" ] || { echo 'NG: ~/ target が展開されない'; exit 1; }

echo 'OK: install.sh テスト合格'
