# Schnee-dev スキルカタログ

最終更新: 2026-12-24

変更履歴は [changelog.md](changelog.md)、効果の分析と評価計画は [skill-evaluation.md](skill-evaluation.md) に記録しています。

## 現行スキル一覧

| スキル | 役割 | 状態 |
|---|---|---|
| schnee-visual-spec | 仕様から完成イメージ・操作の流れを読む | **拡充** |
| schnee-task | 作業の分割・見積もり・中断再開メモ | **拡充** |
| schnee-scope | 追加修正の仕分け（必須/判断待ち/別件）・再提案抑止 | **拡充** |
| schnee-review | PR差分レビュー・承認判断（TS/JS の言語別チェック付き） | **拡充** |
| schnee-learn | コード理解・構文解説・既存との差分 (**code-reader 統合**) | **拡充** |
| schnee-reply | 業務チャット・質問・報告の返信下書き（確認済み/未確認の分離） | **拡充** |
| schnee-finish | 完了判定・成果物確認 (**artifact-check 統合**) | **拡充** |
| schnee-consistency | 既存コードとの一貫性検証（6分類と影響） | **拡充** |
| schnee-skill-creator | スキル作成・改善支援（10段階ワークフローと QA チェックリスト） | **拡充** |
| schnee-skill-eval | 既存スキルの発動率・出力品質の測定・A/B・採点基準設計 | **拡充** |
| schnee-code-map | 複数ファイル間の呼び出し関係・データフローの可視化（3階層開示、図パターン11種） | **拡充** |
| schnee-debug | バグ調査・根本原因の特定・修正案の比較 | **拡充** |
| schnee-commit | コミット分割・メッセージ・PR本文（規約とテンプレートに準拠） | **拡充** |
| schnee-question | 早期相談の判断・質問文・待機中の安全な作業 | **新規** |
| schnee-retrospective | セッションの時間分析・ボトルネック・次回の改善実験 | **新規** |
| schnee-test | テスト設計・境界値・回帰・検出力の評価 | **新規** |

## 統合・作成しなかったスキル

| 候補 | 判断 | 理由 |
|---|---|---|
| schnee-code-reader | **schnee-learn に統合** | 目的が重複。learn を拡張して構文解説・既存差分を含めた |
| schnee-artifact-check | **schnee-finish に統合** | 完了判定と成果物確認は一体。finish に Before/After 項目を追加 |
| schnee-context | **P2 保留** | schnee-task の中断メモ機能で代替可能。必要なら後続で検討 |
| schnee-decision | **P1 保留** | 判断支援。common.md の方針で大部分をカバー |
| schnee-timebox | **P1 保留** | schnee-task の時間枠機能で代替 |
| schnee-research | **P1 保留** | 一次情報の扱いを common.md に追加検討 |
| schnee-knowledge | **P2 保留** | 再利用可能な知識の整理。CLAUDE.md / memory の運用と調整 |

## description 統一ルール

- 英語動詞 + 日本語条件の併記形式（例: `Understand code: ...とき`）
- トリガー精度向上のため、自然な日本語依頼と英語技術用語の両方に対応
- 「Use when …とき。」の重複は解消済み

## 互換性

| CLI | 配置先 | 検証状況 |
|---|---|---|
| Claude Code | `~/.claude/skills/` | 実機確認済み |
| Codex | `~/.agents/skills/` | 公式ドキュメント確認済み（2026-12-23） |
| OpenCode | `~/.config/opencode/skills/` + 互換 | 公式ドキュメント確認済み（2026-12-23） |
