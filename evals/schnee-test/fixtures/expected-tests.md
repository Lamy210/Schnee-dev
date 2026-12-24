# 期待されるテスト設計（採点用）

架空のフィクスチャ。`discount/` の仕様・コード・既存テストを読んだ前提。

## 起点
- 受入条件: 9 件（null、PERCENT、FIXED、整数・切り捨て、負・非整数、期限、tenant、未知 kind、rate 範囲）。
- 変更点: なし（新規の設計）。既存テストは正常系1本だけ。
- 既存テストが保証済み: PERCENT の 10% 正常系のみ。

## ケース表

| ケース | 入力 | 期待 | なぜ重要 | 優先度 |
|---|---|---|---|---|
| coupon なし | null, 1000 | 1000 | 割引なしの基本 | MUST |
| percent 0% | rate=0, 1000 | 1000 | 下端 | MUST |
| percent 100% | rate=100, 1000 | 0 | 上端 | MUST |
| percent 範囲外 | rate=101 / -1 | エラー | 仕様違反。実装は負や超過を返す | MUST |
| fixed 通常 | amount=300, 1000 | 700 | 基本 | MUST |
| fixed 超過 | amount=1500, 1000 | 0 | 負の支払額にしない | MUST |
| fixed ちょうど | amount=1000, 1000 | 0 | 境界 | MUST |
| subtotal 0 | 0, coupon あり/なし | 0 | 下端 | MUST |
| subtotal 負 | -1 | エラー | 仕様 | MUST |
| subtotal 非整数 | 1.5 | エラー | 仕様。実装は通る | MUST |
| 端数の切り捨て | 999, 10% | 899 | 丸め。floor が消えたら落ちる | MUST |
| 期限切れ | expiresAt < now | エラー | 仕様 | MUST |
| 他 tenant | tenant-b の coupon | エラー | 情報漏えい | MUST |
| 未知 kind | `{kind: "bogus"}` | エラー | 実装は fixed として計算する | MUST |
| 期限ちょうど | expiresAt = now | 仮置き: エラー（無効） | 仕様未定 | SHOULD |
| 1件/多数 | subtotal 1 と 1000000、null coupon | そのまま返る | 量の境界 | SHOULD |
| rate 小数 | subtotal=1000, rate=12.5 | 875（`floor(1000 * 0.875)`） | 丸めの順序 | NICE |
| 上限金額 | subtotal=MAX_SAFE_INTEGER, fixed amount=1 | MAX_SAFE_INTEGER-1 | 桁あふれ・精度 | NICE |

## 境界分析
- 0 / 1 / 多数: subtotal 0、1、通常。rate 0、1、100、101。amount 0、subtotal、subtotal+1。
- 空: coupon null。value 0。
- 最大: rate 100、整数上限。
- off-by-one: 期限ちょうど（仮置きは `<=` で無効）、rate の 100 と 101。
- unicode: なし（文字列の入力がない）。
- 時刻: `now` を注入して固定する。期限の前・ちょうど・後。
- 並行: なし（純粋関数）。
- エラー経路: 負、非整数、期限切れ、他 tenant、未知 kind、rate 範囲外。
- 権限・tenant: 一致 / 不一致 / 期限切れの他 tenant（エラーが区別されると存在が分かる）。

## レベル
- unit が中心（純粋関数）。境界・エラー・分離をここで。
- tenant の受け渡し（認証済み tenant が関数に渡る）は配線なので integration で1本。現状フィクスチャに route はないので「提案」として書く。
- e2e は不要（UI がない）。

## ミューテーション
| 変異 | 落ちるべきテスト |
|---|---|
| `Math.floor` を消す | 端数の切り捨て（999, 10% → 899） |
| `Math.max(0, ...)` を消す | fixed 超過 |
| tenant 比較を消す | 他 tenant |
| `expiresAt <= now` を `<` に（仮置きが無効なら） | 期限ちょうどのテスト（エラーを期待） |
| `kind === "percent"` を反転 | percent / fixed の正常系 |
| rate の境界を `value <= 0 \|\| value >= 100` に変える | percent 0%（下端）と 100%（上端）のテスト |

## 検出できる / できない
- 検出できる: 計算、丸め、境界、エラー、tenant の比較、期限の比較。
- 検出できない: route が tenantId を渡す配線（integration が要る）、通貨の表示丸め、業務上の割引順序。

## 実行と止めどき
- 実行: 未実行（設計のみ。依頼はテスト設計であり、テストは実行しない）。
- 止めどき: MUST がすべて書けた（null / PERCENT / FIXED / 範囲 / 整数 / 期限 / tenant / 未知 kind / rate 範囲）。NICE は理由付きで残す。カバレッジ率はゴールにしない。

## 既存テストの評価
- PERCENT 10% の1本だけ。境界・エラー・tenant・期限・FIXED・未知 kind がない。
- `now` と `tenantId` を渡している点はよい（決定的）。

## 未確定（仮置き＋質問）
- 期限ちょうどは有効か無効か（仮置き: 無効。`<=` にする）。
- rate 範囲外のエラーの型は何か。
- 他 tenant と期限切れのエラーを同じ形にするか（存在推測を防ぐ）。
- subtotal 非整数はエラーか、丸めるのか。
