#!/usr/bin/env bash
# 未コミットの変更を人が追える形で要約する（読み取り専用）。
# 使い方: scripts/change_report.sh [基準ref]   既定: HEAD
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
ref="${1:-HEAD}"

if [ -z "$(git status --porcelain)" ]; then
  echo '(変更なし)'
  exit 0
fi

echo "# 変更レポート ($ref..working tree)"
echo
echo "## 状態"
git status --short
echo
echo "## ファイルごとの増減"
git diff --numstat "$ref" | awk '{printf "  +%-5s -%-5s %s\n", $1, $2, $3}'
while IFS= read -r f; do
  [ -f "$f" ] || continue
  printf '  +%-5s -%-5s %s (new)\n' "$(wc -l < "$f" | tr -d ' ')" 0 "$f"
done < <(git ls-files --others --exclude-standard)
echo
echo "## 合計"
git diff --shortstat "$ref"
echo
echo "## 直近のコミット"
git log -1 --oneline
echo
echo "## 確認"
echo "  差分: git diff $ref -- <path>"
echo "  検査: bash scripts/check_skills.sh && bash scripts/check_evals.sh"
