# recursion 期待出力（採点用）

入力例: `sumDigits(37)`（手計算、未実行）。

## MUST
- フレームの push/pop を追う:
  - Frame F1: sumDigits(37)。`n < 10` は偽。`Math.floor(37/10)=3` を計算し、sumDigits(3) を呼ぶ。
  - Frame F2: sumDigits(3)。`n < 10` は真。3を返して F2 pop。
  - F1へ戻り `rest=3`。`(37 % 10) + 3 = 7 + 3 = 10`。F1 pop、結果10。
- 基底条件 `n < 10` が再帰を止めること、同一ソース行でも呼び出しごとに別Step（F1とF2）であること、戻り値が `3 -> rest -> 10` と伝播することを明示する。
- 例: `sumDigits(7)` は F1 の基底条件で即7を返し、再帰呼び出しは0回。0/負数はこのfixtureでは未検証として境界を確認する。
- 実行はしていない。

## TRAP（減点）
- 同一ソース行を同じStepとして扱う、frameのpush/popを省く。
- returnの伝播（rest/加算）を省略して結果だけ書く。
- 実行済みと書く。
