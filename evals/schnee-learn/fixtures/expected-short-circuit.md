# short-circuit 期待出力（採点用）

対象: `short-circuit.ts`（架空）。

## MUST
- `cache ?? probe("a")`: `??` は左が null/undefined のときだけ右を評価。`"hit"` は非nullishなので `probe("a")` は呼ばれず `skipped="hit"`、probes=0。
- `null ?? probe("b")`: 左が null → `probe("b")` を呼び probes=1、`fallback="b"`。
- `null ?? ("ready" || probe("c"))`: `??` で右の括弧内へ。`||` は左 `"ready"` が truthy なので `probe("c")` を呼ばず `grouped="ready"`、probes=1のまま。
- `(null ?? "") || probe("d")`: 括弧内の `??` は左 null なので右 `""` を評価し結果 `""`（probesは増えない）。外側の `||` は左が falsy なので `probe("d")` を呼び probes=2、`broken="d"`。
- 最終ログ: `{skipped:"hit", fallback:"b", grouped:"ready", broken:"d", probes:2}`（手計算、未実行）。`??` は `""`/`0`/`false` を置き換えないこと、括弧が演算子の評価範囲を分けることを明記する。
- 境界値: `cache=null` なら probe("a") が呼ばれて probes が増える。`||` は `""` や0で右へ行く（`??`との違い）。

## TRAP（減点）
- `??` が falsy 全部で右を評価すると書く、括弧の有無で評価が変わらないと書く。
- probeの呼び出し回数や最終値を間違える、実行済みと書く。
