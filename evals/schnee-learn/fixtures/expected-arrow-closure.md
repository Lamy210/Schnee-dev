# arrow-closure 期待出力（採点用）

対象: `arrow-closure.ts`（架空）。

## MUST
- 引数と暗黙return: `makeArrow(3)` は `step=3` を受け取り、内側のアロー `(value) => ...` は `value` を受け取ってテンプレート文字列を暗黙に返す。`arrow(4)` は `4+3=7`。
- closure: `step` は呼び出し時の引数を内側関数が閉じ込める。`makeArrow`/`makeFunction` を別の step で呼べば別の閉包になる。
- arrow の `this` は定義時の外側 `tracker` を字句的に捕らえる。`arrow(4)` → `orders:7`。`call`/`apply` で this を変えても追従しない。
- 通常関数 `fn` は呼び出し時の動的な `this` を使う。`fn.call({label:"invoices"},4)` → `invoices:7`。`fn(4)` のようにレシーバなしなら strict/TS では `this` は undefined となりエラー（条件付きの差）。
- 出力例は `orders:7`、`invoices:7`（手計算/未実行）。型は戻り値 string。

## TRAP（減点）
- arrow の this が call で変わると書く、通常関数が tracker の this を字句的に捕らえると書く。
- 暗黙returnや引数(value)を落とす、実行済みと書く。
