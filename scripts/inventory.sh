#!/usr/bin/env bash
# スキル・プラグインの導入状況を一覧する（読み取り専用）。
# 使い方: scripts/inventory.sh [--all]   --all でマーケットプレイスの全プラグイン名も表示
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

all=0
[ "${1:-}" = "--all" ] && all=1

echo "## Claude Code"
if command -v claude >/dev/null 2>&1; then
  echo "version: $(claude --version 2>&1 | head -1)"
else
  echo 'version: (not installed)'
fi
echo '更新: claude install stable'

echo
echo "## スキル"
d="$HOME/.claude/skills"
echo "== $d =="
if [ ! -d "$d" ]; then
  echo '(none)'
else
  found=0
  for entry in "$d"/*/; do
    [ -d "$entry" ] || continue
    found=1
    name="$(basename "$entry")"
    if [ -f "skills/$name/SKILL.md" ]; then
      if diff -rq -x .DS_Store "skills/$name" "$entry" >/dev/null 2>&1; then
        echo "same   $name"
      else
        echo "DIFF   $name"
      fi
    else
      echo "local  $name"
    fi
  done
  [ "$found" -eq 1 ] || echo '(none)'
fi

echo
echo "## Claude Code plugins"
python3 - <<'PY'
import json, os
p = os.path.expanduser('~/.claude/plugins/installed_plugins.json')
try:
    d = json.load(open(p))
except Exception:
    print('(installed_plugins.json が読めない)')
else:
    for name, installs in sorted((d.get('plugins') or {}).items()):
        source = 'official' if name.endswith('@claude-plugins-official') else 'third-party'
        for item in installs:
            print(f'{name}  {item.get("version", "?")}  scope={item.get("scope", "?")}  {source}')
PY

echo
echo "## マーケットプレイス"
python3 - "$all" <<'PY'
import json, os, sys
all_flag = sys.argv[1] == '1'
base = os.path.expanduser('~/.claude/plugins/marketplaces/claude-plugins-official/plugins')
names = sorted(os.listdir(base)) if os.path.isdir(base) else []
print(f'claude-plugins-official: {len(names)} plugins')
if all_flag:
    for name in names:
        print(f'  {name}')
p = os.path.expanduser('~/.claude/plugins/known_marketplaces.json')
try:
    for name, item in json.load(open(p)).items():
        source = 'official' if name == 'claude-plugins-official' else 'third-party'
        print(f'{name}: lastUpdated={item.get("lastUpdated")}  {source}')
except Exception:
    pass
PY
