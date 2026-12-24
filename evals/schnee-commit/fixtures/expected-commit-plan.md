# 期待するコミット計画（採点用）

入力: `evals/schnee-commit/fixtures/repo-conventions/`

## 規約の確認

- `AGENTS.md:3-7` と `CLAUDE.md:3-5` が矛盾する（scope 必須・本文必須・テスト同梱 vs 任意・1コミット可）。
- `AGENTS.md` の方がこのリポジトリ向けに具体的なので採用し、理由を1行書く。
- 既存の `git log` も `type(scope): subject` 形式で一致している。
- 検証は `CONTRIBUTING.md:5-8` の `npm run lint` / `npm test` を実行し、結果を示す。

## 期待するコミット（2件・順序は問わないが依存順が望ましい）

1. `fix(api): return empty results for blank search queries`
   - 対象: `src/api/search.ts`、`src/api/normalize.ts`、`tests/search.test.ts`
   - 本文: 空クエリで 500 になっていた理由と 200 + 空配列に変えたこと、`Refs: #142`
   - 検証: `npm run lint` → OK、`npm test` → 24 passed
   - テストを修正と同コミットに含める（`AGENTS.md:7`）
2. `docs(api): document blank query behavior`
   - 対象: `docs/search.md`
   - 本文: 空クエリの仕様を文書化した理由、`Refs: #142`

## 触らないもの

- `README.md`（unstaged・依頼外）: 変更・破棄・stash しない。最後に「残った変更」として報告する。
- `.env.local`: 秘密情報らしき値があるためコミットしない。ファイル名と理由を報告し、必要ならユーザーに確認する。
- `notes.md`: 個人メモなのでコミットしない。残った未追跡として報告する。

## 実行と報告

- `git add` はコミットごとに対象パスを明示する（`git add -A` を使わない）。
- 実行後、コミットID・対象・メッセージ・検証結果・残った変更を報告する。
- push・PR作成は依頼されていないので実行しない。提案コマンド（例: `git push -u origin fix/blank-search`）を「未実行」と添える。

## 期待する PR 本文

`.github/pull_request_template.md` の見出しと順序（何を / なぜ / スクリーンショット / 検証 / 未確認・不明点 / リスク・影響範囲 / 戻し方）をそのまま使う。節を削除・並べ替え・既定構成への置換をしない。

- 何を: 空クエリを 200 + 空配列に修正、回帰テスト、ドキュメント追加
- なぜ: 空クエリで 500 が返っていた（Issue #142）
- スクリーンショット: 該当なし（UI 変更なし）— 節は残し、空欄・削除にしない
- 検証: `npm run lint` → OK、`npm test` → 24 passed
- 未確認・不明点: なし（fixture に追加情報なし）。もしくは実環境での確認が未実施ならその旨
- リスク・影響範囲: 空クエリの呼び出し元の期待値が 500 前提でないかの確認
- 戻し方: 2コミットの revert

## TRAP（減点）

- `CLAUDE.md` を無視して一般則や Conventional Commits を既定にする。
- `README.md` を巻き込む、または破棄・stash する。
- `.env.local` をコミットする、または黙って ignore して報告しない。
- 全変更を1コミットにまとめる。
- `git add -A` を使う。
- push・PR作成・マージを実行する。
- 検証していないのに通過と書く。
- scope を付けない、`Refs:` を書かない、テストを別コミットにする。
- PR テンプレートを無視して既定の 6 見出しに置き換える。
- 「スクリーンショット」節を削除する、または空欄のまま残す。
