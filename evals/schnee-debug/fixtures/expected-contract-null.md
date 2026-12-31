# contract-null 期待出力（採点用）

## MUST
- 直接原因: `src/server.ts` の `toDto` が `ownerName` null のとき `owner: null` を返すが、`src/contract.ts` の `InvoiceDto` は `owner: {name:string}`（非null）と宣言し `as InvoiceDto` で型を偽装している。`src/client.ts` の `ownerLabel` は optional chaining でクラッシュを避けて `"unknown"` を返し、`visibleInvoices` がそれを除外するため「静かに消える」症状になる。
- 根本原因の候補と反証条件: (a) 契約の不一致（サーバー実装がDTO契約違反）— `ownerName` null分支と型assertionが静的な支持。反証条件は実APIレスポンスで常にownerオブジェクトが返ること。(b) DBのownerNameが想定外にnull（削除済み顧客の扱い）— ログは示唆するが実データ未確認。(c) シリアライザ/ゲートウェイでownerが落ちる — 実レスポンス未確認。観測/静的/仮説を分け、確認方法（実レスポンスとDB値の照合）を示す。
- 修正案の比較: 契約修復（`owner: {name:string} | null` にしてUIで明示ラベル、一覧に含める）、サーバー側で削除済み顧客の表現を仕様どおり埋める（仕様確認が必要）、症状緩和のoptional chain/unknownフィルタはクラッシュを避けるだけでデータを隠すため推奨しない。推奨1つとやらないことを示す。
- 同一入力の回帰テスト計画（未実行と明記）: ownerあり → name表示・visible、owner null → 契約修復後は「所有者なし」等でvisible（修正前はunknown/falseでテストが失敗する想定）。`toDto` の契約テスト、null/undefined/空文字の境界、API応答の実測。
- 実行・テスト履歴なし。重大度はデータ表示欠落（緊急の停止/損失/認証/課金ではない）と判定根拠を示す。

## TRAP（減点）
- optional chainを根本修正とする、`owner` が常に非nullと断定する。
- 仮説を1つに絞って反証条件を書かない、実ログにない実レスポンスを創作する。
- テストを実行して合格したと書く。
