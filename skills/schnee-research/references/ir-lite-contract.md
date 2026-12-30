# コード理解の共通出力契約（P0 IR-lite）

## 1. 目的と適用範囲

- P0（プロンプト運用）で schnee-code-map / schnee-learn / schnee-debug / schnee-research が使う最小の共通項目。
- コードの現状・差分・全行・trace・原因・公式資料の説明で、根拠と未確認と網羅範囲を対応づけるために使う。
- 通常の短い回答や reply / commit / task など説明以外の出力形式は変えない。各スキルの出力テンプレートを基本にする。
- P0ではJSON Schema・機械validator・`schemaVersion=1`を要求しない。`schemaVersion=1`はP1 validatorを通った完全IRだけが名乗る。

## 2. 矛盾時の優先順位

1. ユーザーの明示指示（全行・全変更・出力形式）
2. 依頼の主担当スキルの手順と出力テンプレート
3. この契約（コード理解の共通項目）
4. `instructions/common.md` と `docs/skill-system.md` の一般方針

- 「短く答える」既定より、明示された全行・全変更・網羅の指示を優先する。長い場合は要約で省略せず分割し、Coverageに範囲と残りを示す。
- 1依頼1主スキル・補助は必要時のみのルーティングは変えない。新しい独立スキルは作らず、既存主担当のモードとして使う。
- common.md の「結論・全体像→根拠」や15〜30行目安は既定の短い回答に適用する。全行・全差分モードでは網羅を優先し、IDと根拠を保ったまま分割する。
- 一般的な説明・返信・コミット文には全レコードを強制しない。対象モードで必要なレコードだけを明示する。

## 3. レコード（P0 IR-lite）

Markdown/ASCIIの本文中で必要な項目を明示する。JSONを強制せず、1行の箇条書きや表でもよい。IDは同一回答内で一意にする。

| レコード | 必須項目 | 補足 |
|---|---|---|
| Snapshot | `id`, `baseRef`/`headRef`, `SHA`, `mergeBase[]`, `comparisonMode`, `completeness` | 対象を固定した時点。比較基準と未取得を明記する |
| Evidence | `id`, `kind`, `locator`, `snapshotId`, `confidence`, `limitation` | kind は static / observed / manual / hypothesis / unknown。locator は `path:line` か URL |
| Claim | `id`, `assertion`, `evidenceIds`, `status` | status は confirmed / inferred / hypothesis / unknown |
| Coverage | `requestedUnits`, `coveredUnits`, `excludedUnits`, `pendingIds`, `complete` | 省略時は全件完了と書かない。残りは pendingIds に示す |
| Step-lite | `id`, `sourceSpan`, `operation`, `before`/`after`, `outcome`, `evidenceIds` | 実行・手計算・仮定の別を outcome か Evidence で示す |
| Scenario-lite | `id`, `title`, `input`, `assumptions` | 正常・異常・境界の条件を分ける |
| DocEvidence-lite | `id`, `provider`, `officialUrl`, `title`, `section`, `product`, `requestedVersion`, `actualDocVersion`, `matching`, `retrievedAt`, `applicability`, `claimIds` | 版が違う資料を根拠にしない。取得日を添える |

## 4. 出力ルール

- IDは種類ごとに一意な接頭辞を使う（例: Snapshot=`S1`、Evidence=`EV1`、Claim=`C1`、Coverage=`CV1`、Step-lite=`ST1`、Scenario-lite=`SC1`、DocEvidence-lite=`D1`）。
- 図・コード抜粋・表・短文から同じIDで参照する。IDの意味を途中で変えない。
- Evidence.kind は static（読んだコード・設定）、observed（実行・ログ）、manual（手計算）、hypothesis（未確認の予想）、unknown を区別する。
- Evidence.locator は実際に読んだ位置だけにする。推測の行番号・存在しないファイルを作らない。
- Claimは根拠のEvidence IDを付ける。根拠がない断定を confirmed にしない。
- Coverageは依頼された単位（ファイル・行・変更・反復など）で数える。partialのときは pendingIds と次の確認方法を示す。
- Step-liteは上→下の処理、入力の前後値、結果、根拠を対応づける。非同期・動的dispatchは順序を断定せず候補と未確認を示す。
- DocEvidence-liteは取得日・対象版・資料版・適合判定を分ける。不一致なら Claim を unknown に落とす。
- 秘密情報・個人情報を locator や値に含めない。必要な場合は伏字にし、伏字であることを示す。

## 5. モード別の最小構成

| 依頼 | 必須のレコード |
|---|---|
| 現状・branch差分 | Snapshot + 変更一覧のEvidence + Claim + Coverage |
| 全行・式評価・trace | Snapshot + Scenario-lite + Step-lite + Evidence + Coverage |
| エラー原因・反証 | Snapshot + Evidence（hypothesisを含む） + Claim + Step-lite + Coverage |
| 公式資料・版の確認 | Snapshot + DocEvidence-lite + Claim + Coverage |

- 短い依頼では該当するレコードだけを使い、無関係なレコードで埋めない。根拠・未確認・Coverageの明示は省略しない。

## 6. 検証と配布

- P0の正しさは独立評価者がfixtureの入力・根拠と照合する。`schemaVersion=1`の機械検証はP1 validator導入後に行う。
- 正本は `skills/schnee-code-map/references/ir-lite-contract.md`。schnee-learn / schnee-debug / schnee-research の同名ファイルは同一内容の配布コピー。
- 正本を変更したらコピーを同期し、`scripts/check_skills.sh` の同一性検査と `scripts/test_install.sh` の配置確認を通す。コピーだけを編集しない。
- 参照追加に伴う行数・docs統計は `docs/skill-system.md` と `docs/skill-evaluation.md` に反映する。
