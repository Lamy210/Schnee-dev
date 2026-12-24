# セッション時間分析（session analytics）設計メモ

最終更新: 2026-12-24

ローカル優先でセッションのメタデータイベントを集め、elapsed（観測区間の UNION）・内訳・ボトルネック・推定原因・反実仮想を Markdown / JSON で出す仕組み。実装は `tools/session-analytics/`、薄いラッパーは `scripts/session_analytics.sh`。ネットワーク送信は一切しない。プロンプト本文・ツール入力引数・ファイル内容は保存しない。

対象外: 個人の評価・責任追及、会話本文の保存、クラウド集計、実ホストでの自動テスト（未検証。後述）。

## 1. 構成

```
scripts/session_analytics.sh            # CLI ラッパー（node で TS を直接実行）
tools/session-analytics/
  bin/session-analytics.ts              # CLI 本体
  bin/hook-recorder.ts                  # Claude Code hooks 用レコーダー（stdin JSON → イベント）
  src/contract.ts                       # 契約 v1 の検証・秘密情報の伏字・フィールド allowlist
  src/config.ts                         # DB パス・無効化・リポジトリ除外
  src/storage.ts                        # SQLite・JSONL ingest・同期位置・隔離・purge/export
  src/recorder.ts                       # hook payload → 契約イベント変換・spool/SQLite 書き込み
  src/hooks.ts                          # settings.json の install/uninstall/diff/backup
  src/report.ts                         # UNION 集計・カテゴリ分割・レポート（md/json）
  test/*.test.ts                        # node --test（外部依存なし）
  fixtures/fictional-events.jsonl       # 架空イベントログ（実データなし）
  fixtures/hook-payloads/*.json         # 架空の Claude Code hook 入力
  fixtures/expected-report*.md          # 期待レポート（fictional）
  README.md                             # 使い方・プライバシー・未検証事項
```

## 2. イベント契約 v1

JSONL の1行 = 1イベント。SQLite に保存するときも同じフィールドだけを保存する（未知の追加フィールドは破棄する）。

### 必須フィールド

| フィールド | 型 | 内容 |
|---|---|---|
| `schemaVersion` | `1` | 契約バージョン。1 以外は隔離（quarantine）し、処理を落とさない |
| `eventId` | string | 重複排除用の安定 ID（SQLite の主キー、`INSERT OR IGNORE`） |
| `ts` | string | ISO 8601。保存時に UTC の ISO 文字列へ正規化 |
| `sessionId` | string | セッション ID |
| `cli` | string | 例: `claude-code` |
| `cliVersion` | string | 不明なら `unknown`（0 扱いしない） |
| `type` | string | 下記のイベント種別 |
| `confidence` | `measured` / `estimated` / `unknown` | そのイベントの信頼度 |

### 任意フィールド

`taskId?`, `turnId?`, `repo?`, `branch?`, `commit?`, `tool?`, `skill?`, `result?`, `durationMs?`, `errorClass?`, `evidenceRef?`。

追加の任意メタデータ（v1 の後方互換な追加。本文は持たない）: `agentId?`, `agentType?`, `tokens?`, `costUsd?`。

- `durationMs` は 0 以上の有限数。**不明なときは入れない**（0 にしない）。
- `repo` はレコーダーでは `cwd` の basename だけを保存する（フルパスは保存しない）。
- `tokens` / `costUsd` はイベントに存在するときだけ集計し、なければレポートは「不明」と表示する。公式 Claude Code hooks の入力には含まれない。

### イベント種別（`type`）

| 種別 | 意味 | 主な発生元 |
|---|---|---|
| `session.start` / `session.end` | セッション開始・終了 | `SessionStart` / `SessionEnd` |
| `user.prompt` | ユーザー入力があったこと（本文は保存しない） | `UserPromptSubmit` |
| `turn.start` / `turn.end` | ターン開始・終了（`result`: completed / error / interrupted） | `UserPromptSubmit` と `Stop` / `StopFailure` / `Interrupt` |
| `agent.start` / `agent.end` | サブエージェント等の開始・終了（`agentId`, `agentType`） | `SubagentStart` / `SubagentStop` |
| `tool.start` / `tool.end` / `tool.failure` | ツール呼び出し（引数・出力は保存しない） | `PreToolUse` / `PostToolUse` / `PostToolUseFailure` |
| `skill.invoke` | **実際のスキル発動**（Skill ツール呼び出し）。提案ではない | `PreToolUse`（`tool_name: "Skill"`） |
| `skill.executed` | スキル実行の完了・失敗。`skill.invoke` とは別種別 | `PostToolUse` / `PostToolUseFailure`（Skill） |
| `proposal.shown` | スキル提案の表示・却下（`result` に proposed/accepted/rejected 等）。**発動に数えない** | 他ホストからの JSONL 取り込みのみ（Claude Code hooks では未観測） |
| `hook.failure` | hook 失敗の記録（`errorClass`, `durationMs?`） | 他ホストからの JSONL 取り込みのみ（レコーダー内部エラーは `errors.log`） |
| `test.result` | テスト結果（`result`: passed / failed）。ツール結果からの推定を含む | Bash のテストコマンド判定（`confidence: estimated`） |
| `task.end` | タスク完了 | `TaskCompleted` |
| `estimate.set` | 見積もり時間（`durationMs` を見積もり値として使う。`confidence: estimated`） | JSONL 取り込み（見積もり比較用） |

提案（`proposal.shown`）→ 発動（`skill.invoke`）→ 実行完了（`skill.executed`）は別種別。提案イベントを `skill.invoke` として記録・集計することはない。

### 伏字（redaction）

保存前に全文字列フィールドへ適用する（`src/contract.ts`）:

- 秘密鍵ブロック、`sk-...` / `sk-ant-...`、`ghp_...` / `github_pat_...`、`AKIA...`、`xox...`、`sk_live_...`、`AIza...`、JWT、`Bearer ...`、`password|secret|token|api_key|authorization` の代入らしき文字列 → `[REDACTED...]`。
- 改行・制御文字は空白に置換し、フィールド長を切り詰める（メタデータのみのため）。

## 3. 保存・取り込み・削除

- 既定 DB: `$HOME/.local/share/schnee-dev/session-analytics/events.sqlite`。
- 上書き: `--db <path>` または環境変数 `SCHNEE_ANALYTICS_DB`。spool・設定・エラーログは DB と同じディレクトリに置く。
- テーブル: `events`（主キー `event_id`）、`quarantine`、`sync_state`、`meta`。WAL + `busy_timeout=3000`。
- `ingest <file|->`:
  - 同一 `eventId` は `INSERT OR IGNORE` で無視し、`duplicates` に数える（冪等）。
  - 壊れた JSON 行・空行はスキップして `badLines` に数える（落ちない）。
  - `schemaVersion !== 1` や契約違反・未知種別は `quarantine` に保存して `quarantined` に数える。隔離には理由・schemaVersion・許可したメタデータだけの伏字済み要約を残し、本文や引数は残さない。
  - ファイル取り込みは `sync_state` に path / inode / size / offset / 累計件数を記録する。前回の offset から増分だけ読む。末尾の改行で終わっていない部分行は「途中行」として数え、offset を進めずに次回取り込みへ回す（クラッシュ・追記中の部分行に耐える）。`ingest` 出力に `partialTrailing=skipped` と offset を表示する。
  - 取り込み時に `repo` が除外対象なら保存しない（`excluded` に数える）。
- `purge --before <ISO8601>` / `--session <id>` / `--all`。`--all` は `events`・`quarantine`・`sync_state` を全削除する。誤って全削除しないよう、いずれかの指定が必須。
- `export [--out <file>]`: 保存イベントを契約 v1 の JSONL として出力（`--out` なしは stdout）。
- `config.json`（DB と同じディレクトリ）:
  ```json
  { "disabled": false, "excludedRepos": ["my-secret-repo", "/abs/path/to/repo"] }
  ```
  - 総合無効化: `disabled: true` または環境変数 `SCHNEE_ANALYTICS_DISABLED=1`。レコーダーは何も書かず、CLI `ingest` もスキップする（既存データの report/export/purge は動く）。
  - リポジトリ除外: `excludedRepos` にリポジトリ名（basename）または絶対パス（prefix）。レコーダーは `cwd` で判定し、ingest はイベントの `repo` で判定する。

## 4. Claude Code hook アダプター

### 根拠にした公式ドキュメント

- https://code.claude.com/docs/en/hooks （2026-12-24 取得）
- https://code.claude.com/docs/en/tools-reference （2026-12-24 取得。`Skill` ツールの存在確認）
- https://code.claude.com/docs/en/skills （2026-12-24 取得）

イベント名・入力フィールドは上記 hooks reference の記載だけを使った（推測でイベント名を作っていない）。

### 導入するイベントと変換

| Claude Code hook（公式記載） | レコーダーが作るイベント | 主に読む入力フィールド |
|---|---|---|
| `SessionStart` | `session.start` | `session_id`, `source`, `cwd` |
| `SessionEnd` | `session.end` | `session_id`, `reason`, `cwd` |
| `UserPromptSubmit` | `user.prompt` と `turn.start` | `session_id`, `prompt_id`, `cwd`（`prompt` は読まない・保存しない） |
| `Stop` | `turn.end`（completed） | `session_id`, `prompt_id`, `cwd` |
| `StopFailure` | `turn.end`（error、`errorClass` は `error` の許可リスト） | `session_id`, `prompt_id`, `error` |
| `Interrupt` | `turn.end`（interrupted、`errorClass: interrupt:<source>`） | `session_id`, `prompt_id`, `source`, `reason` |
| `PreToolUse` | Skill なら `skill.invoke`、それ以外は `tool.start` | `session_id`, `prompt_id`, `tool_name`, `tool_input.skill`（Skill のときだけ）, `tool_use_id`, `cwd`, `agent_id`, `agent_type` |
| `PostToolUse` | Skill なら `skill.executed`、それ以外は `tool.end`。テストコマンド判定時は `test.result` も | 同上 + `duration_ms`, `tool_input.command`（Bash のテスト判定のみ、保存しない）, `tool_response`（失敗判定の真偽のみ） |
| `PostToolUseFailure` | Skill なら `skill.executed`(failed)、それ以外は `tool.failure`。テスト判定時は `test.result`(failed) も | 同上（`error` 本文は保存しない） |
| `SubagentStart` | `agent.start` | `session_id`, `agent_id`, `agent_type` |
| `SubagentStop` | `agent.end` | `session_id`, `agent_id`, `agent_type`（`last_assistant_message` は読まない） |
| `TaskCompleted` | `task.end` | `session_id`, `task_id`（`task_subject` 等は読まない） |

- matcher: `PreToolUse` / `PostToolUse` / `PostToolUseFailure` は公式の全ツール一致 `"*"`。matcher 非対応のイベント（`UserPromptSubmit` / `Stop` / `TaskCompleted` 等）は matcher を付けない。`StopFailure` / `Interrupt` 等は matcher なし（全件）。
- handler: `{ "type": "command", "command": "node '<repo>/tools/session-analytics/bin/hook-recorder.ts' --tag schnee-session-analytics", "timeout": 5, "async": true }`。`--tag` がこのツールの目印。
- `duration_ms` が hook 入力にあるときだけ `durationMs` を入れる。無いときは `durationMs` を省略し（0 にしない）、解析側で `tool.start`→`tool.end` や `skill.invoke`→`skill.executed` の境界から区間を計算する。
- `cliVersion` は hook 入力に無いため、環境変数 `SCHNEE_ANALYTICS_CLI_VERSION` があればそれ、無ければ `unknown`。
- `ts` はレコーダー実行時刻（ISO 8601）。hook 入力に公式のタイムスタンプフィールドは無い。
- レコーダーは必ず exit 0。stdout/stderr に何も書かない。まず DB ディレクトリの `incoming.jsonl` に1行追記し、次に SQLite へ `INSERT OR IGNORE` する。SQLite 失敗時は JSONL spool を残して `errors.log` に伏字済みの短いエラーを追記し、処理を継続する（後で `ingest <data-dir>/incoming.jsonl` で再取り込み可能）。
- `eventId` は `session_id` + hook 名 + 種別 + 識別子（`tool_use_id` / `task_id` / `prompt_id`、無ければ時刻）の SHA-256 先頭。同じ `tool_use_id` の再送は同じ ID になり重複排除される。

### 観測できないもの・生成しないもの

- **スキル提案の表示・却下**: 公式 hooks 一覧に「スキル提案が表示された」ことを示すイベントは無い。`UserPromptExpansion` はスラッシュコマンド等の展開、`PreSkillShellCommand` はスキル読み込み時の注入シェルコマンド前フックであり、提案表示ではない。したがってレコーダーは `proposal.shown` を生成しない。提案・却下は JSONL 取り込みで他ホストから供給された場合だけ集計する（発動には数えない）。
- **hook 失敗イベント**: 公式 hook 入力に「hook が失敗した」ことを通知する種別は無い。レコーダー自身の失敗は `errors.log` に記録し、`hook.failure` イベントは生成しない。`hook.failure` は他ホストが報告する場合の契約種別として取り込み可能。
- **実スキル発動と実行**: `Skill` ツールの `PreToolUse` を `skill.invoke`、`PostToolUse` / `PostToolUseFailure` を `skill.executed` として記録する。Skill ツールは権限確認で承認待ちになることがあるが、`PreToolUse` 時点の発動要求を `skill.invoke` とし、結果は `skill.executed` を見る。
- **tokens / costUsd**: 公式 hook 入力に無いためレコーダーは作らない。レポートでは「不明」。
- **テスト成否**: `Bash` のコマンド文字列をメモリ上でテスト実行パターン（`npm test` / `node --test` / `pytest` / `go test` / `cargo test` / `vitest` / `jest` / `scripts/check_*.sh` 等）に照合し、`PostToolUse` / `PostToolUseFailure` と `tool_response` の失敗らしさから判定するヒューリスティック。`confidence: estimated` とし、コマンドや出力本文は保存しない。PostToolUseFailure は公式に「ツール失敗後」なので failed とする。
- 実ホストでの発火・実セッション取り込みは未検証（後述）。

## 5. 分析（report）

実装は `src/report.ts`。すべての時間はイベントから再計算し、保存時に集計値を固定しない。

1. **対象・データ期間・未観測区間**: 対象セッション（`--session` 省略時は最新セッション）または `--all`。データ期間は最小〜最大 `ts`。観測区間（turn / agent / tool / skill / test / hook-failure）の外側を未観測ギャップとして列挙し、「不明」と表示して 0 にしない。`session.end` 欠落セッションと、終了イベントの無い未完了スパンを明示する。ターン終了→次のユーザー入力のギャップは「ユーザー待ち（推定）」として別種別。
2. **見積もり vs 実測**: `estimate.set` の最新値（session+task ごと）を合計した見積もりと、実測 elapsed（UNION）を比較。見積もりが無ければ「不明」。ASCII タイムライン（カテゴリ1行 + エージェント別行）と、7カテゴリの内訳（実測）を出す。カテゴリはツール名・スキル名・イベント種別から機械的に分類し、重複区間は優先度（test > wait > hook-failure > review > implementation > investigation > other）で一度だけ配分するので合計 = elapsed UNION。別集計としてエージェント別 busy（各エージェントの区間 UNION、合計は並列を各エージェントで計上）、ツール実行時間（tool/skill/test の UNION とツール別）、質問待ち（AskUserQuestion の区間）、ユーザー待ち（推定）、再実行/再確認カウント、スキル（発動・実行・提案を分離）、hook 失敗、tokens、コストを出す。
3. **ボトルネック上位3件**: カテゴリ時間・単一実行区間・再実行/再確認・ユーザー待ちから、重複テーマを避けて上位3件を選び、実測値と証拠イベント ID・タイムスタンプを付ける。データが足りなければ件数を減らして明記する。
4. **原因仮説**: 【実測】と【推定】を分ける。推定には「因果は未検証」と確認方法を付ける。
5. **反実仮想**: 上位ボトルネックの区間・カテゴリを観測区間から除いた場合の UNION を単純計算し、「推定・実測ではない」と明記。対象時刻 T、前提（他イベント不変・空きを別作業が埋めない・境界は記録どおり・因果効果ではない）、証拠を付ける。並列に覆われて短縮 0 の場合も 0 と明記する。
6. **うまくいった点と次回の実験**: データから確認できる良かった点（並列重複の除外、テスト成功、hook 失敗 0 など）と、トリガー・アクション・成功条件を持つ実験を1〜3件。
7. **週別・タスク別比較**: 週（ISO 週、セッション開始時刻基準）とタスク（セッション内で最多の `taskId`）で集計。2週以上または2タスク以上あるときだけ表を出す。**難易度が異なるタスク・週の優劣は順位付けしない**（ID・時系列順で並べ、参考値と明記）。

「elapsed = 観測区間の UNION」は、並列サブエージェントやツールの重なりを二重計上しないため。`--all` は全イベントの UNION なので、同時刻に重なる別セッションがあればその分も重複除去される。

## 6. インストール・doctor・アンインストール

```bash
# 既定は dry-run（settings.json は変更しない。差分だけ表示）
bash scripts/session_analytics.sh install-hooks
# 適用（既存ファイルは settings.json.bak-<UTC時刻> にバックアップ）
bash scripts/session_analytics.sh install-hooks --apply
# 設定ファイルを明示
bash scripts/session_analytics.sh install-hooks --settings /tmp/claude/settings.json --apply
# 状態確認（読み取りのみ）
bash scripts/session_analytics.sh doctor
# このツールの handler だけ除去（同じく既定 dry-run、--apply でバックアップ後に適用）
bash scripts/session_analytics.sh uninstall-hooks --apply
```

- settings パス: `--settings` > 環境変数 `CLAUDE_CONFIG_DIR/settings.json` > `~/.claude/settings.json`。
- install は既存のトップレベルキー・既存 hooks・既存 matcher group を保持し、このツールの handler（`--tag schnee-session-analytics` を含む、または `hook-recorder.ts` を呼ぶ command）だけを追加・更新する。同じ内容が既にあれば「変更なし（冪等）」でファイルを書き換えない。
- 既存 handler と同じ matcher group に混ざった場合も、uninstall は自分の handler だけを除き、他が残れば group を残す。空になった group / event / `hooks` キーだけを片付ける。
- 不正な JSON・JSON オブジェクトでない settings は exit 1 で、ファイルを変更しない。
- 適用時は一時ファイルに書いて rename し、変更前ファイルを `${settings}.bak-<ISO時刻>` にコピーする（新規作成時はバックアップ不要）。
- 実ユーザーの `~/.claude/settings.json` はテストで触らない。テストはすべて一時ディレクトリの settings を使う。

## 7. プライバシーと安全性

- **保存しない**: プロンプト本文、ツール入力引数、ツール出力、ファイル内容、`last_assistant_message`、`transcript_path`、`cwd` のフルパス、エラー本文、タスク名・説明。hook 入力からは許可したメタデータだけを取り出す。`tool_input.command` はテスト判定のためメモリ内で正規表現照合するだけで、どこにも保存しない。`tool_response` は失敗らしさの真偽判定だけに使う。
- **伏字**: 保存前に `redactString` を全文字列へ適用。契約違反イベントの隔離も許可メタデータだけの要約（伏字・切り詰め）にし、生の payload を残さない。
- **ローカルのみ**: ネットワーク呼び出しなし。外部依存なし（Node 標準の `node:sqlite` / `node:test` のみ）。
- **既定で無効化可能**: `SCHNEE_ANALYTICS_DISABLED=1` または `config.json` の `disabled: true`、`excludedRepos` でリポジトリ単位に除外できる。無効時はレコーダーが何も書かない。
- **データの置き場所**: 既定は `~/.local/share/schnee-dev/session-analytics/`。権限は OS の umask に従う。共有端末ではディレクトリを `chmod 700` するなど利用者側で保護する。エクスポート JSONL も同じメタデータを含む。
- レポートは個人の評価・責任追及に使わない旨を先頭に明記し、断定できる事実と推定を分ける。

## 8. 既知の制約・未検証

- **実ホスト未検証**: Claude Code 実機でのフック発火・実セッションのライブ取り込みは実施していない。公式ドキュメント（2026-12-24 取得）のスキーマに基づく単体テストと fictional payload の記録テストのみ。`install-hooks` は一時ディレクトリの settings でテストした。
- **提案・却下は hooks で観測不能**: 公式 hooks に該当イベントが無いため、`proposal.shown` はレコーダーから生成しない。契約・レポートは他ホストからの取り込みを想定して対応するが、実データでは未確認。
- **hook.failure**: 同様に公式 hooks からは生成しない。レコーダー内部エラーはローカルの `errors.log` に残す。
- **tokens / cost**: 公式 hook 入力に無いため、そのままでは常に「不明」。イベントに `tokens` / `costUsd` を追加して取り込んだ場合のみ集計する。
- **claude のバージョン**: `async: true` など最新の hook 設定フィールドは公式ドキュメント（2026-12-24 時点）に基づく。古い Claude Code では設定が無視・拒否される可能性がある。`cliVersion` は hook から取れないため `unknown` になり得る。
- **テスト成否は推定**: Bash コマンドの正規表現判定と `PostToolUse` / `PostToolUseFailure` の分岐に依存する。`confidence: estimated`。テストランナー以外の失敗や、ツールが失敗を返さず出力に失敗を含むケースは取りこぼす可能性がある。
- **SQLite 失敗時**: レコーダーは JSONL spool に残して exit 0 で退避するが、自動での再取り込みはしない。必要なら `ingest <data-dir>/incoming.jsonl` を実行する（SQLite 復旧後）。spool は重複行を含み得るが、eventId で冪等に取り込まれる。
- **カテゴリ分類は機械的**: ツール名・スキル名の対応表に基づく。`Bash` の通常実行はテスト判定に当たらなければ `other`。モデルの思考時間そのものは turn 区間の `other` に含まれる。
- **elapsed の範囲**: 観測区間の UNION であり、壁時計の全時間ではない。未観測ギャップ・終了イベント欠落後の時間は不明として別掲し、合計に混ぜない。`--all` は同時刻の別セッションも UNION で重複除去する。
- **反実仮想・改善実験**: 観測区間の除去計算や推定原因は因果効果の実測ではない。次回の実験は仮説であり、効果は次の計測で確認する。

## 9. 変更履歴

- 2026-12-24: 初版。契約 v1、SQLite/JSONL ingest、hook アダプター、install/uninstall/doctor、UNION ベースのレポート、架空 fixture とテスト（37件）を追加。
