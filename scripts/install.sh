#!/usr/bin/env bash
# スキルを個人環境へ同期する。既定は dry-run で、--apply のときだけ書き込む。
# 使い方: scripts/install.sh [--apply] [--target DIR]
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." || exit 1; pwd)"
apply=0
target="${HOME}/.claude/skills"

usage() {
  cat <<'EOF'
使い方: scripts/install.sh [--apply] [--target DIR]

  --apply      実際にコピーする（指定しないときは差分の表示だけ）
  --target DIR 配置先（既定: ~/.claude/skills）
  --help       この使い方を表示する

リポジトリの skills/* だけを対象にし、配置先にある他のスキルは消さない。
同じ名前のスキルは更新する（差分があるときだけ）。
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) apply=1 ;;
    --target)
      if [ $# -lt 2 ] || [ -z "$2" ]; then
        echo "NG: --target にはディレクトリを指定する" >&2
        exit 2
      fi
      target="$2"
      shift
      ;;
    --help|-h) usage; exit 0 ;;
    *)
      echo "NG: 不明な引数: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

case "$target" in
  "~") target="$HOME" ;;
  "~/"*) target="$HOME/${target#\~/}" ;;
esac

repo_skills="$(cd "$ROOT/skills" && pwd -P)"
target_abs="$(python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$target")"
if [ "$repo_skills" = "$target_abs" ]; then
  echo "NG: 配置先にリポジトリの skills/ は指定できない" >&2
  exit 2
fi

if [ "$apply" -eq 1 ]; then
  mkdir -p "$target" || exit 1
else
  echo "(dry-run) target=$target"
fi

same=0
new=0
updated=0

for dir in "$ROOT"/skills/*/; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  dest="$target/$name"
  if [ ! -d "$dest" ]; then
    printf 'new    %s\n' "$name"
    new=$((new + 1))
    if [ "$apply" -eq 1 ]; then
      cp -R "$dir" "$dest" || exit 1
    fi
  elif diff -rq -x .DS_Store "$dir" "$dest" >/dev/null 2>&1; then
    printf 'same   %s\n' "$name"
    same=$((same + 1))
  else
    printf 'update %s\n' "$name"
    updated=$((updated + 1))
    if [ "$apply" -eq 1 ]; then
      rm -rf "$dest" || exit 1
      cp -R "$dir" "$dest" || exit 1
    fi
  fi
done

echo "summary: same=$same new=$new update=$updated target=$target"
if [ "$apply" -eq 0 ] && [ $((new + updated)) -gt 0 ]; then
  echo "apply: bash scripts/install.sh --apply --target \"$target\""
fi
