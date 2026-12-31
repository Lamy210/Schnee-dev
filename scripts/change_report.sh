#!/usr/bin/env bash
# 未コミットの変更、または merge-base..head のコミット済み差分を要約する（読み取り専用）。
# 使い方:
#   scripts/change_report.sh [基準ref]                                    既定: HEAD（worktree mode）
#   scripts/change_report.sh --mode branch --base <ref> [--head <ref>]     branch mode
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT" || exit 1

usage() {
  cat <<'EOF'
使い方:
  scripts/change_report.sh [基準ref]
  scripts/change_report.sh --mode branch --base <base-ref> [--head <head-ref>]

フラグなしは従来の worktree mode（未コミット変更、既定 HEAD）。
branch mode は merge-base..head のコミット済み差分だけを表示する（index/working tree は含まない）。
終了コード: 0=成功、2=引数・モード不正、3=リポジトリ/ref不正、4=merge-baseが一意に取れない
EOF
}

mode="worktree"
mode_given=0
base=""
head=""
base_given=0
head_given=0
positional=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --help|-h)
      usage
      exit 0
      ;;
    --mode)
      if [ "$#" -lt 2 ]; then
        echo "エラー: --mode の引数がありません" >&2
        exit 2
      fi
      if [ "$mode_given" -ne 0 ]; then
        echo "エラー: --mode は一度だけ指定できます" >&2
        exit 2
      fi
      mode="$2"
      mode_given=1
      shift 2
      ;;
    --base)
      if [ "$#" -lt 2 ]; then
        echo "エラー: --base の引数がありません" >&2
        exit 2
      fi
      if [ "$base_given" -ne 0 ]; then
        echo "エラー: --base は一度だけ指定できます" >&2
        exit 2
      fi
      case "$2" in
        ''|-*)
          echo "エラー: --base の引数が不正です" >&2
          exit 2
          ;;
      esac
      base="$2"
      base_given=1
      shift 2
      ;;
    --head)
      if [ "$#" -lt 2 ]; then
        echo "エラー: --head の引数がありません" >&2
        exit 2
      fi
      if [ "$head_given" -ne 0 ]; then
        echo "エラー: --head は一度だけ指定できます" >&2
        exit 2
      fi
      case "$2" in
        ''|-*)
          echo "エラー: --head の引数が不正です" >&2
          exit 2
          ;;
      esac
      head="$2"
      head_given=1
      shift 2
      ;;
    --)
      shift
      while [ "$#" -gt 0 ]; do
        positional+=("$1")
        shift
      done
      break
      ;;
    --*)
      echo "エラー: 不明なオプションです: $1" >&2
      exit 2
      ;;
    *)
      positional+=("$1")
      shift
      ;;
  esac
done

case "$mode" in
  worktree|branch) ;;
  *)
    echo "エラー: 不正なモードです: $mode" >&2
    exit 2
    ;;
esac

if [ "$mode" = "worktree" ]; then
  if [ "$base_given" -ne 0 ] || [ "$head_given" -ne 0 ]; then
    echo "エラー: --base / --head は --mode branch でのみ使えます" >&2
    exit 2
  fi
  if [ "${#positional[@]}" -gt 1 ]; then
    echo "エラー: 位置引数は1つまでです" >&2
    exit 2
  fi
  ref="HEAD"
  if [ "${#positional[@]}" -eq 1 ]; then
    ref="${positional[0]}"
  fi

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
  exit 0
fi

if [ "${#positional[@]}" -ne 0 ]; then
  echo "エラー: branch mode は位置引数を受け付けません" >&2
  exit 2
fi
if [ "$base_given" -eq 0 ]; then
  echo "エラー: branch mode には --base が必要です" >&2
  exit 2
fi
if [ "$head_given" -eq 0 ]; then
  head="HEAD"
fi
exec python3 "$ROOT/scripts/change_report_branch.py" "$base" "$head"
