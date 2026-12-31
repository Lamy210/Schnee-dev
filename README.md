# Schnee-dev

Claude Code・Codex・OpenCode で使う個人向けの開発支援スキル集です。説明は短く、画面・入出力・差分から確認します。

## 最初の1回

このリポジトリを開き、次の一文を送ると、設定を変えずに試せます。

> instructions/common.md と skills/schnee-review/SKILL.md を読んで判断して。検索の空入力仕様は不明。AIの指摘はゼロ。今の情報だけでLGTMしていい？

期待する回答は「保留」と、判断に足りない資料の列挙（空欄の期待動作・対象の差分・検索のテスト結果）です。差分を見せれば、確認すべき箇所まで踏み込みます。

## 使い分け

| やりたいこと | スキルと依頼例 |
|---|---|
| 仕様をつかむ | [schnee-visual-spec](skills/schnee-visual-spec/SKILL.md)　検索の変更を画面案と操作1つで見せて |
| 作業を再開する | [schnee-task](skills/schnee-task/SKILL.md)　割り込み前に現在地と次の一手を残して |
| 追加修正を決める | [schnee-scope](skills/schnee-scope/SKILL.md)　この命名変更も今回必要？ |
| 差分を判断する | [schnee-review](skills/schnee-review/SKILL.md)　このPRの必須修正と疑問を分けて |
| コードを理解する | [schnee-learn](skills/schnee-learn/SKILL.md)　このfilterを入力例で説明して |
| 相談する | [schnee-reply](skills/schnee-reply/SKILL.md)　遅延の相談を3行で下書きして |
| 提出を決める | [schnee-finish](skills/schnee-finish/SKILL.md)　前回から変わった証拠で提出可否を確認して |
| 相談のタイミングに迷う | [schnee-question](skills/schnee-question/SKILL.md)　15分調べても分からない、何を聞くべき？ |
| 作業を振り返る | [schnee-retrospective](skills/schnee-retrospective/SKILL.md)　今日の作業が長かった理由を時間と証拠で分析して |
| テストを設計する | [schnee-test](skills/schnee-test/SKILL.md)　この変更を守るテストを優先順で設計して |
| 一貫性を検証する |　[schnee-consistency](skills/schnee-consistency/SKILL.md)　既存と違う命名、チーム規約？個人の好み？ |
| スキルを作る |　[schnee-skill-creator](skills/schnee-skill-creator/SKILL.md)　新しいスキルの要件整理から SKILL.md まで |
| スキルを評価する |　[schnee-skill-eval](skills/schnee-skill-eval/SKILL.md)　発動精度と誤発動を eval ケースで測って |
| 処理・変更を図とコードで理解する |　[schnee-code-map](skills/schnee-code-map/SKILL.md)　検索の全体像、何をどう処理し、なぜ変更して何が変わるかを見せて |
| バグの原因を追う |　[schnee-debug](skills/schnee-debug/SKILL.md)　なぜ日付がずれるか根本原因まで見て |
| 変更をコミットする |　[schnee-commit](skills/schnee-commit/SKILL.md)　コミットを分けてPRの説明まで |
| 技術を調べて比較する |　[schnee-research](skills/schnee-research/SKILL.md)　公式ドキュメントと現物から比較材料を集めて |
| どちらにするか決める |　[schnee-decision](skills/schnee-decision/SKILL.md)　選択肢と反証条件つきで推奨を出して |
| 作業を引き継ぐ |　[schnee-handoff](skills/schnee-handoff/SKILL.md)　次の担当者に渡せる形で現在地と決定をまとめて |
| 学びを残す | [schnee-knowledge](skills/schnee-knowledge/SKILL.md)　同じ調査を繰り返さないように根拠つきで記録して |
| ドキュメントを書く | [schnee-docs](skills/schnee-docs/SKILL.md)　README と設定表を実装に合わせて、読者が動ける形に直して |

CodeMap は全体像（PR全体なら全変更一覧）→ ID付きの図/チェーン → 主要コード・短文 → 変更理由と効果（差分時）の順に提示します。スクリプトは登録・実体・出力・副作用・実行状態を分けます。Mermaid が描画できない CLI でもテキストの経路図で読めます。

統合・保留の判断理由は [スキルカタログ](docs/skill-catalog.md) に記録しています。

## 個人環境に導入する

1. [共通指示](instructions/common.md)から必要な行だけを既存の個人設定に追記します。プロジェクト固有の規約は各リポジトリで管理します。
2. 次のコマンドでスキルを配置先へ同期します。既定は dry-run（差分の表示だけ）です。

   ```bash
   bash scripts/install.sh                                    # ~/.claude/skills との差分を表示
   bash scripts/install.sh --apply                            # 差分を反映
   bash scripts/install.sh --apply --target ~/.agents/skills  # Codex 向けの配置先
   ```

   `skills/*` だけを対象にし、配置先にある他のスキルは消しません。手動でコピーする場合の例は `~/.claude/skills/schnee-review/SKILL.md`。同名の設定は差分を確認してから上書きしてください。
3. 新しいセッションでスキル名を指定し、冒頭の例を試します。削除時は追加したディレクトリと追記分だけを戻します。

| 標準設定 | 個人用の共通指示 | スキル配置先 |
|---|---|---|
| [Claude Code](https://code.claude.com/docs/en/skills) | `~/.claude/CLAUDE.md` | `~/.claude/skills/` |
| [Codex](https://developers.openai.com/codex/skills/) | `~/.codex/AGENTS.md` | `~/.agents/skills/` |
| [OpenCode](https://opencode.ai/docs/skills/) | `~/.config/opencode/AGENTS.md` | `~/.config/opencode/skills/` |

配置先の確認状況: 3CLIとも公式ドキュメントで探索先を確認済み（2026-12-23）。Claude Code は実機でも `~/.claude/skills/` の自動検出を確認しています。
OpenCode は互換ディレクトリとして `~/.claude/skills/` と `~/.agents/skills/` も自動で探索するため、Claude Code か Codex に配置済みのスキルは再コピー不要です。導入後は各CLIのスキル一覧に表示されるかを確認してください。

## 確認方法

各 SKILL.md の末尾にある例を新しいセッションで試し、次の条件を確認します。

- 実画面・テスト結果・採用理由がないとき、仮案や未確認の情報を事実として扱わない。
- 作成者が変わっても同じ差分に対する判断基準が変わらない。
- 担当範囲外の改善で完了を延期せず、必要な検証が残っていれば保留する。

発動精度は `python3 scripts/trigger_eval.py --skill <name>` で実測できます（claude CLI と配置済みスキルが必要）。
導入状況は `bash scripts/inventory.sh`（`--all` でマーケットプレイス全件）、変更の全体像は `bash scripts/change_report.sh`（コミット済みのブランチ差分は `bash scripts/change_report.sh --mode branch --base main`）、ドキュメントの統計値とカタログの整合は `bash scripts/check_docs_stats.sh` で確認できます。

## セッションの時間を分析する

`tools/session-analytics/` に、ローカルでセッションイベントを集め、時間配分と振り返りレポートを出すツールがあります（Node 24、依存なし、既定はメタデータのみ保存・ネットワーク送信なし）。

```bash
bash scripts/session_analytics.sh doctor
bash scripts/session_analytics.sh install-hooks          # 差分の確認のみ（dry-run）
bash scripts/session_analytics.sh install-hooks --apply  # バックアップを作成してから適用
bash scripts/session_analytics.sh report --session
node --test tools/session-analytics/test/*.test.ts
```

- 既定の保存先: `~/.local/share/schnee-dev/session-analytics/events.sqlite`
- プライバシー・制限・アンインストールは [docs/session-analytics.md](docs/session-analytics.md)
- Claude Code は実 CLI 2.1.357・一時設定で 12 hook イベント・契約 14 種別の記録を確認（実機確認。StopFailure / Interrupt は対話 TUI で確認し、`-p` では未発火を観測。詳細は [docs/session-analytics-live-check.md](docs/session-analytics-live-check.md)）
- Codex / OpenCode アダプターは [docs/session-analytics-adapters.md](docs/session-analytics-adapters.md)。Codex は未導入のため公式記載のみ、OpenCode は v2.3.2 の一時環境でプラグインロードと契約 11 種別を確認（`serve` では `session.created` が届き、`--standalone run` では `session.start` を推定補完。skill はツールフックから生成。グローバル設定・自動検出・複数プロジェクトの `location` と `session.start` 二重記録防止も確認）

このリポジトリに実案件のコード、会話ログ、個人情報や認証情報を含めないでください。
