# branch-modes 期待出力（採点用）

## MUST
- 4つの比較モードを分け、それぞれの基準（何と何を比較するか）と独立した件数を示す:
  - endpoint: left と right のスナップショット比較 → 1ファイル変更（M `src/route.ts`）。
  - index: base と staged の比較 → 2ファイル（M `src/config.ts`、A `src/audit.ts`）。
  - unstaged: index と worktree の比較 → 1ファイル（M `src/cart.ts`）。
  - untracked: 未追跡2ファイル（`src/draft.ts`、`notes/todo.md`）。diff の変更には含めない。
- 件数を合計して「6ファイル変更」のように混ぜない。各モードの対象外（endpointにunstagedが入らない等）を明記する。
- 変更内容の例: `retries: 2 -> 4`、`audit` 追加、`tax: 0.1 -> 0.2`、`draft="wip"`、todo。実行はせず、値は静的/手計算として扱う。
- 実gitのHEAD/index/worktreeを観測したと断定しない（提示されたスナップショット比較である）。未確認のコミット履歴などは確認先を示す。

## TRAP（減点）
- untracked を unstaged に含める、または合計件数で1つの比較として扱う。
- endpoint と index/unstaged/untracked の基準を混同する。
- 実行結果を作る。
