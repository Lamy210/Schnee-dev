# session-analytics（ローカル優先のセッション時間分析）

セッションのメタデータイベントをローカルに記録し、elapsed（観測区間の UNION）・カテゴリ内訳・ボトルネック・推定原因・反実仮想・次回の実験を Markdown / JSON で出すツール。Node.js 標準機能（`node:sqlite`, `node:test`, TypeScript の型ストリッピング）だけで動き、外部依存・ネットワーク送信はない。

> 個人の評価・責任追及には使わない。プロンプト本文・ツール入力引数・ファイル内容は保存しない。

## 必要環境

- Node.js v24 以上（`node --version` で確認。`node:sqlite` と TypeScript 直接実行を使用）
- 外部パッケージのインストール不要

## クイックスタート（架空 fixture で試す）

実データを汚さないよう、`--db` で一時ファイルを指定する。

```bash
# 1) 架空 JSONL を取り込む
./scripts/session_analytics.sh ingest tools/session-analytics/fixtures/fictional-events.jsonl --db /tmp/schnee-sa.sqlite

# 2) レポート（セッション指定 / 全セッション / JSON）
./scripts/session_analytics.sh report --session FICTIONAL-A --db /tmp/schnee-sa.sqlite
./scripts/session_analytics.sh report --session FICTIONAL-B --db /tmp/schnee-sa.sqlite   # 終了イベント欠落の例
./scripts/session_analytics.sh report --all --format json --db /tmp/schnee-sa.sqlite

# 3) 状態確認・エクスポート・削除
./scripts/session_analytics.sh doctor --db /tmp/schnee-sa.sqlite --settings /tmp/none.json
./scripts/session_analytics.sh export --db /tmp/schnee-sa.sqlite
./scripts/session_analytics.sh purge --all --db /tmp/schnee-sa.sqlite
```

## コマンド

```
session_analytics.sh help
session_analytics.sh ingest <file|-> [--db <path>]
session_analytics.sh report [--session [<id>] | --all] [--format md|json] [--db <path>]
session_analytics.sh doctor [--db <path>] [--settings <path>]
session_analytics.sh install-hooks [--settings <path>] [--apply]
session_analytics.sh uninstall-hooks [--settings <path>] [--apply]
session_analytics.sh purge [--before <ISO8601>] [--session <id>] [--all] [--db <path>]
session_analytics.sh export [--db <path>] [--out <file>]
```

- 終了コード: `0` 成功 / `1` エラー（不正引数、ファイル不在、設定 JSON 不正、対象セッションなし 等）。
- `report` は `--session` / `--all` を省略すると最新セッションを対象にする。`--session` に値を付けない場合も最新。
- `--db` / 環境変数 `SCHNEE_ANALYTICS_DB` で DB を上書き。既定は `$HOME/.local/share/schnee-dev/session-analytics/events.sqlite`。spool（`incoming.jsonl`）・`config.json`・`errors.log` は DB と同じディレクトリ。
- `ingest` は eventId で冪等（重複は無視して件数表示）。壊れた JSON 行はスキップして件数表示、未知 `schemaVersion` は隔離。ファイル取り込みは offset を `sync_state` に記録し、末尾の途中行は offset を進めず次回に回す。
- `purge` は `--before` / `--session` / `--all` のいずれかが必須。`--all` は events・quarantine・sync_state を全削除する。

## Claude Code hooks の導入

既定は dry-run（設定ファイルを変更せず差分だけ表示）:

```bash
./scripts/session_analytics.sh install-hooks                    # dry-run
./scripts/session_analytics.sh install-hooks --apply            # バックアップして適用
./scripts/session_analytics.sh install-hooks --settings /tmp/settings.json --apply
./scripts/session_analytics.sh doctor
./scripts/session_analytics.sh uninstall-hooks                  # dry-run
./scripts/session_analytics.sh uninstall-hooks --apply
```

- settings の解決順: `--settings` → `$CLAUDE_CONFIG_DIR/settings.json` → `~/.claude/settings.json`。
- `--apply` は既存ファイルを `settings.json.bak-<UTC時刻>` にコピーしてから一時ファイル経由で書き換える。既存のトップレベルキー・既存 hooks は保持し、`--tag schnee-session-analytics` を持つこのツールの handler だけを追加する。再実行は冪等（変更なし）。`uninstall-hooks --apply` も自分の handler だけを除き、空になった group / event / `hooks` キーだけを片付ける。
- レコーダー `bin/hook-recorder.ts` は stdin の hook JSON を契約 v1 イベントに変換し、`incoming.jsonl` 追記 → SQLite 挿入を行う。常に exit 0、stdout/stderr なし。失敗時は `errors.log` に伏字済みの短い行を残して退避する（SQLite 失敗時も JSONL spool が残る）。
- 導入する公式 hook イベント: `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `Stop`, `StopFailure`, `Interrupt`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SubagentStart`, `SubagentStop`, `TaskCompleted`（公式 hooks reference で確認、2026-12-24 取得）。

## プライバシー

- **保存しない**: プロンプト本文、ツール入力引数、ツール出力、ファイル内容、`last_assistant_message`、`transcript_path`、`cwd` のフルパス、エラー本文。テスト判定のためメモリ内で `Bash` のコマンド文字列と `tool_response` を見ることはあるが、保存はしない。`repo` は `cwd` の basename のみ。
- **伏字**: 保存前に API キー・GitHub token・AWS key・JWT・秘密鍵・`password=...` 等のパターンを `[REDACTED...]` に置換し、制御文字を除去して長さを制限する。隔離（quarantine）も許可メタデータだけの伏字済み要約で、生 payload を残さない。
- **ローカル完結**: ネットワーク送信なし。外部依存なし。
- **無効化・除外**: 環境変数 `SCHNEE_ANALYTICS_DISABLED=1`、または DB と同じディレクトリの `config.json`:
  ```json
  { "disabled": false, "excludedRepos": ["secret-repo", "/abs/path/to/repo"] }
  ```
  無効時はレコーダーが何も書かず、CLI `ingest` もスキップする。`excludedRepos` はリポジトリ名（cwd の basename）または絶対パス prefix に一致するリポジトリを記録しない。
- 既定 DB・エクスポート JSONL は同じメタデータを含む。共有端末ではデータディレクトリの権限を利用者側で確認する。

## 分析の見方（要点）

- `elapsed` = 観測区間（turn / agent / tool / skill / test / hook-failure）の **UNION**。並列サブエージェントや重複ツールは二重計上しない。
- `agent busy` = エージェントごとの区間 UNION（合計は並列を各エージェントで計上、elapsed とは別物）。ツール実行時間も UNION で別集計。
- カテゴリは investigation / implementation / review / test / wait / hook-failure / other。重複区間は優先度順に一度だけ配分し、合計 = elapsed UNION。
- 未観測区間・終了イベント欠落後の時間は「不明」として列挙し、0 にしない。`session.end` やターン終了が無い場合は未完了スパンとして明示する。
- 見積もり（`estimate.set`）・推定原因・反実仮想・次回の実験は「推定」と明記。反実仮想は観測区間を除いた UNION の単純計算で、因果効果の実測ではない。
- tokens / costUsd はイベントに含まれる場合だけ集計し、無ければ「不明」。
- 週別・タスク別比較は2週以上または2タスク以上あるときだけ表示し、難易度の異なるタスクの優劣は順位付けしない。
- スキル提案（`proposal.shown`）は発動（`skill.invoke`）に数えない。

詳細な契約・式・制約は `docs/session-analytics.md` を参照。

## テスト

```bash
node --test tools/session-analytics/test/*.test.ts
# または
cd tools/session-analytics && npm test
```

カバー範囲: 区間 UNION（重複・並列）、不明を 0 にしないこと、重複排除・冪等性、壊れた行の耐性、未知 schemaVersion の隔離、伏字（保存・エクスポート・SQLite に秘密文字列が残らないこと）、install/uninstall の dry-run / apply / 冪等性 / バックアップ / 既存 hooks 保持、架空 hook payload でのレコーダー（失敗時 exit 0・spool・errors.log・無効化・除外）、レポートの必須セクション、CLI 終了コード、期待レポートとの一致。

fixture はすべて架空: `fixtures/fictional-events.jsonl`（並列サブエージェント、8分の未観測区間、`session.end` が無い `FICTIONAL-B`、別週の `FICTIONAL-C`）と `fixtures/hook-payloads/*.json`。期待レポートは `fixtures/expected-report.md`（FICTIONAL-A）、`expected-report-missing-end.md`（FICTIONAL-B）、`expected-report-all.md`（--all、週別・タスク別比較あり）。実在の会話ログ・個人情報は含まない。

## 未検証・限界

- **実ホストでのフック発火・実セッションのライブ取り込みは未検証**。公式ドキュメント（2026-12-24 取得: https://code.claude.com/docs/en/hooks 、https://code.claude.com/docs/en/tools-reference 、https://code.claude.com/docs/en/skills ）のスキーマに基づく単体テストと、架空 payload を stdin に渡す CLI テストのみ実施。実際の `~/.claude/settings.json` は変更・テストしていない。
- **スキル提案の表示・却下は Claude Code hooks では観測できない**（公式 hooks 一覧に該当イベントが無い）。レコーダーは `proposal.shown` を生成しない。提案・却下は他ホストの JSONL 取り込み時のみ扱う。
- **hook.failure も公式 hooks からは生成しない**。レコーダー内部エラーは `errors.log` に残す。`hook.failure` は他ホスト由来の契約イベントとして取り込み可能。
- **tokens / costUsd** は公式 hook 入力に無いため、そのままでは常に「不明」。
- **テスト成否** は Bash コマンドの正規表現判定によるヒューリスティック（`confidence: estimated`）。コマンド・出力本文は保存しない。
- `durationMs` は hook の `duration_ms` がある場合のみ直接記録。無い場合は start/end イベントの境界から算出し、片方しか無ければ「不明」（0 にしない）。
- `cliVersion` は hook から取れないため環境変数 `SCHNEE_ANALYTICS_CLI_VERSION` が無ければ `unknown`。`async: true` 等の新しい hook 設定フィールドは古い Claude Code で無視・拒否される可能性がある。
- SQLite 書き込み失敗時は JSONL spool に退避するが自動再取り込みはしない（`ingest <data-dir>/incoming.jsonl` で復旧）。
- カテゴリ分類は機械的で、`Bash` の通常実行は `other`、モデルの思考時間は turn 区間の `other` に含まれる。反実仮想・原因仮説・実験は推定であり因果を実測したものではない。

## 変更ファイル

- `tools/session-analytics/**`（実装・テスト・fixture・この README）
- `scripts/session_analytics.sh`（CLI ラッパー）
- `docs/session-analytics.md`（設計・契約・プライバシー・制約）
