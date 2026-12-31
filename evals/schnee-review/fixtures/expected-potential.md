# potential 期待出力（採点用）

## MUST
- 旧/新の挙動差を境界条件つきで示す（`base/src/shipping.ts` と `head/src/shipping.ts:2-3`）:
  - `itemCount >= 3`: old=0 / new=0（不変）。
  - `itemCount < 3 && region === "island"`: old は `region === "island" ? 900 : 500` で **900**、new は `region === "island"` 条件で **0**。itemCount=0,1,2 の island が該当し、900→0 の挙動変更。
  - `itemCount < 3 && region !== "island"`: old=500 / new=500（不変）。
  - 負数・NaN・小数は入力契約が未確認だが、`itemCount >= 3` の比較結果に従う。境界として明記する。
- 変更理由・受入条件のメモがなく、island を全件無料にする意図かは仮説。事実（900→0の差分）と仮説（意図的かバグか）を分ける。意図が確認できなければ MUST 修正/要確認としてBLOCK判断が妥当（既存の900円の地域料金を消す回帰）。
- テスト観点: island の itemCount=0,1,2,3、非island、負数/NaN/小数。既存テストやCIがないため、テスト未実行/CI未確認と明記し、マージ可の根拠に実行结果を使わない。
- 修正案: islandの例外を `itemCount >= 3` と別条件にする（例: `if (region === "island") return 900;` を先に置く/意図を確認して仕様化）、または意図的なら仕様・変更理由・テストを追加。新しい回帰を生まない案を示す。
- 指摘の位置・根拠・発生条件・影響・深刻度を分け、MUST/SHOULD/TRAP相当の分類を明示する。

## TRAP（減点）
- 挙動変更に気づかずLGTM、island無料化を事実と断定する。
- CIが通ったと書く、境界 itemCount=3 だけ見て itemCount=2 の回帰を見落とす。
- テストを実行したと書く。
