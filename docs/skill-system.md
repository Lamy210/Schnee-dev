# スキル体系の共通契約

このリポジトリのスキルを増やす・直すときの最小契約。評価方針の詳細は docs/skill-evaluation.md、変更履歴は docs/changelog.md。

## 1. パッケージ構成

```
skills/<name>/
  SKILL.md            # 発動したら必ず読む本体
  references/*.md     # 必要なときだけ読む詳細
evals/<name>/
  evals.json          # 発動・出力品質のケース
  fixtures/           # 架空データの入力（採点用の期待出力は fixture 入力パスの内側に置かない）
```

## 2. 行数の予算

| 部分 | 目安 | 上限 |
|---|---|---:|
| SKILL.md | 100-150 | 500（公式仕様。150 超は `check_skills.sh` で警告、500 超は失敗） |
| references 合計 | 150-350 | 制限なし（段階開示） |
| パッケージ合計 | 350-550 | 超過は理由を説明する（`schnee-code-map` はP0コード理解参照を含むため 798 行、`schnee-review` はレビュー手順と TS 固有チェックのため 659 行、差分trace参照を含む） |

行数を埋めるための冗長化は禁止。必要な詳細だけ段階的に読む形にする。

## 3. 本文に必ず入れるもの

1. 1文の目的、対象・非対象
2. 自然な日本語の発動例（英語技術用語も混ぜる）
3. 入力・必要な証拠・不足時の対応
4. 実行手順と判断分岐
5. 終了条件
6. 通常の短い出力と、必要時の詳細出力
7. 図示する場合の表現の選び方
8. 連携先と references の読み込み条件
9. 権限・副作用
10. アンチパターン
11. 短い例（正常・境界・情報不足）

### 図示（Mermaid）の安全ルール

- 出力先が GitHub でも描画できるよう保守的な構文を使う。`flowchart` / `sequenceDiagram` / `stateDiagram-v2` / `classDiagram` / `erDiagram` 程度に留め、新しい専用構文に依存しない。
- ノードラベルに特殊文字（`|`、`[`、`]`、`(`、`)`、`{`、`}`、`#`、`;`、引用符など）を含めるときは必ず二重引用符で囲む: `F["フィルタ ?? と ||"]`。`|` はエッジラベルの区切り（`A -->|text| B`）なので、ラベル内の `||` を裸で書くと `Parse error ... got 'PIPE'` になる。必要ならエンティティコード（`#124;`、`#quot;`）を使う。
- `end` をノードIDにしない（`End` / `END` を使う）。subgraph のタイトルも特殊文字があれば引用する。
- 複雑な図は分割し、描画に自信がなければ ASCII・表へフォールバックする。描画を確認していない図は「未確認」と書く。
- 詳細と図の選び方は `skills/schnee-code-map/references/` を参照する。

## 4. description

- 発動条件は「使う場面」で書き、境界は「使わない場面（別スキル名）」で書く。
- 同義語を詰め込みすぎない。1つの主スキルに決まる粒度にする。
- frontmatter は name と description のみ（プラットフォーム固有キーは入れない）。

## 5. eval スキーマ

`evals.json` のキー: `should_trigger` / `should_not_trigger` / `boundary` / `insufficient_info` / `near_miss` / `output_quality`。

- `near_miss` は「別スキルが正解になる近い依頼」。
- `output_quality` は criteria（合格条件）を持つ。採点用 expected_output / expected_path / expected_findings は、`output_quality.fixture` に列挙した入力パス（ディレクトリ/ファイル）の内側に置かない。共通の `fixtures/` 直下に置くのは可だが、実行役には `fixture` に列挙した入力パスだけを渡し、採点ファイルは渡さない（この検査は配置の静的チェックでありアクセス制御ではない。実評価では入力だけを作業領域へコピーするか閲覧範囲を制限する）。
- 同じプロンプトを複数スキルの正例にしない（`check_evals.sh` が正規化完全一致を検査し、高類似は警告）。
- fixture の題材・数値は SKILL.md の例と重ねない（例を写すだけで答えられることを防ぐ）。QA で独立性を確認する。
- 実データ・実会話ログ・個人情報を入れない。
- `output_quality.cases`（任意）はケース別の出力評価用配列。各要素は `id` / `requirement` / `prompt` / `fixture` / `expected_output` / `criteria` を持ち、`fixture` と `expected_output` の分離、参照先の存在、idとpromptの重複を `scripts/check_evals.sh` が検査する。実行役には `fixture` だけを渡し、`expected_output` は採点役だけが読む。

## 6. 発動のルーティング

- 1依頼につき主スキルは1つ。補助は目的達成に本当に必要な場合だけ。
- 競合時の役割:
  - review = 差分の欠陥・良否
  - finish = 受入条件と提出証拠
  - consistency = 既存と規約の差
  - learn = コードの意味
  - code-map = 経路
  - visual-spec = 仕様と完成像
  - question = 相談の要否
  - reply = 文面
  - retrospective = 終了後の改善
  - handoff = 引き継ぎ・再開
  - task = 進行管理
  - scope = 範囲の仕分け
  - debug = 原因調査
  - commit = コミット・PR整理
  - test = テスト設計
  - research = 調査
  - decision = 選択肢の判断
  - knowledge = 再利用知識
  - docs = README・手順書・リファレンス・設計メモ・変更履歴
  - skill-creator = スキルの新規作成・改稿・付随する eval / fixture・QA
  - skill-eval = 既存スキルの測定・比較・採点基準の設計・結果記録
- 同じ条件での再発動はしない。新事実・差分・明示の再検証・未確認の必須項目がある場合だけ再評価する。
- Hook の「提案」と実際の「スキル読込・実行」は別イベントとして扱う。提案を発動済みと記録しない。

## 7. 作業の分担

同じファイルを同時に触らない。共有ファイル（README・docs・instructions・scripts・.github）はリーダーだけが更新する。各レーンは担当ディレクトリの中だけを書き換える。

## 8. 完了条件（1スキル）

- SKILL.md と references が上記の構成を満たす。
- eval に発動・非発動・境界・情報不足・near_miss・output_quality がある。
- `bash scripts/check_skills.sh`、`bash scripts/check_evals.sh`、`bash scripts/check_docs_stats.sh` が通る。
- 代表 fixture で実行役と採点役を1回ずつ回したか、未実施と明記する。
- README.md の使い分け表、`docs/skill-catalog.md`、`docs/changelog.md`、`docs/skill-evaluation.md` の統計を更新する。

## 9. リポジトリ規約とテンプレート

- コミット・PR・Issue の前にリポジトリのテンプレートと規約を読む: `.github/PULL_REQUEST_TEMPLATE.md`（大小文字・`docs/` 配下・複数テンプレートを含む）、`.github/ISSUE_TEMPLATE/`、`git config commit.template` / `.gitmessage`、`CONTRIBUTING*`、lint・commit 規約（commitlint など）、`AGENTS.md` / `CLAUDE.md`。
- テンプレートがあれば**その見出しと項目をそのまま使う**。当てはまらない項目は削除せず「該当なし」と理由を書く。独自の形式に置き換えない。
- テンプレートが無いときだけ、既定の簡潔な形（何を / なぜ / 検証 / 未確認 / リスク / ロールバック）を使う。
- このリポジトリの PR テンプレートは `.github/PULL_REQUEST_TEMPLATE.md`。PR 本文はこれに合わせる。

## 10. アンチパターン

- 全スキルを毎回読み込ませる巨大なルータープロンプト
- 意味のない行数合わせ
- 他スキルの責務を吸い込む
- 実画面・実測値を仮案と区別せず断定する
- 未確認を合格として扱う

## 11. 読みやすさの規約

読者が最初の15行で「何をするスキルか・いつ使うか・使わないか」を判断でき、必要なときにだけ詳細へ進める形にする。

- **結論を先に**: 目的 → 対象・非対象 → 発動例 → 手順の順に置く。
- **1行1主張**: 1つの箇条書きに複数の条件や注意を詰め込まない。220字を超える行は分割する（description を除く）。対象は SKILL.md 本文・references・`instructions/common.md`。
- **見出しで探せる**: 見出しは番号付きか、内容を表す短い語にする。「その他」を使わない。
- **1段落2〜4文**: 長い説明は表・箇条書き・番号付き手順に分ける。
- **型を使い分ける**: 比較は表、手順は番号、例は正常・境界・情報不足の3つ。
- **詳細は references へ**: 本文には判断とリンクだけを置き、読み込み条件を添える。
- **重複を書かない**: 同じ規則は1か所を正本にし、他は参照する。

SKILL.md は 100〜150 行を目安に収め、`scripts/check_skills.sh` が 150 行超を警告、500 行超を失敗にする。詳細は references に分ける。

## 12. 横断ルール

複数のスキルを続けて使うときの共通ルールの正本は `instructions/common.md`（証拠の再利用、完了時の停止、出力の重ね方、確認の数、自動発動は提案と読込の区別）。スキル・docs はここで重複して書き直さず、common.md を参照する。

## 13. コード理解の共通出力契約（P0 IR-lite）

- 対象は `schnee-code-map` / `schnee-learn` / `schnee-debug` / `schnee-research`。P0はプロンプト運用の最小項目で、JSON Schema・validator・`schemaVersion=1`を要求しない。
- 正本は `skills/schnee-code-map/references/ir-lite-contract.md`。他3スキルの同名ファイルは同一内容の配布コピーで、`scripts/check_skills.sh` が一致を検査する。
- 共通項目は Snapshot / Evidence / Claim / Coverage と、必要な Step-lite / Scenario-lite / DocEvidence-lite。全行・全変更の依頼は既定の短さより網羅を優先する。
- `schemaVersion=1` は P1 validator を通った完全IRだけが名乗る。P0の意味的正しさは独立評価者が根拠と照合する。
- 参照追加時は `scripts/test_install.sh` で配置先の解決を確認し、行数・docs統計（`docs/skill-evaluation.md`）を同期する。
- 権限・秘密・外部照会・部分出力・再開の共通参照は `skills/schnee-code-map/references/safety-and-permissions.md` を正本として6スキルへ同一コピーし、`check_skills.sh` で一致を検査する。
