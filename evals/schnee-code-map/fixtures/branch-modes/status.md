# git status 相当のメタデータ（架空・実行結果の写し）

4つの比較をそれぞれ独立に扱うこと。

- endpoint: `endpoint/left/src/route.ts` と `endpoint/right/src/route.ts` の比較。変更1ファイル（M）。
- index: `index/base/` と `index/staged/` の比較。`src/config.ts` 変更、`src/audit.ts` 追加。変更2ファイル（M 1, A 1）。
- unstaged: `unstaged/index/` と `unstaged/worktree/` の比較。`src/cart.ts` 変更。変更1ファイル（M）。
- untracked: `untracked/src/draft.ts` と `untracked/notes/todo.md` の2ファイル（新規・未追跡）。index/unstaged の差分には含めない。
