# nested 期待出力（採点用）

入力例: `rows = [{skip:false, values:[5,-1,7]}, {skip:true, values:[9]}, {skip:false, values:[]}]`（手計算、未実行）。

## MUST
- 反復tuple（i, j, row, value, seen, visited）を追う:
  - i=0: skip=false、j=0で visited=1、value=5、seen=["0:0:5"]。j=1で visited=2、value=-1、`break` で内側ループを終了（j=2の7は処理しない）。
  - i=1: `row.skip` が true なので `continue`。内側ループは0回、visitedは増えない。
  - i=2: `row.values=[]` なので内側ループは条件で0回。visitedは増えない。
  - 終了条件: iは3で `i < rows.length` が偽。結果 `{seen:["0:0:5"], visited:2}`。
- 0回ケース: `rows=[]` は seen=[]/visited=0、全行skipでも visited=0。`break` は内側だけを抜け、外側の i は継続することを示す。
- 図は縦のステップ/ASCIIまたは表で、各反復の終了条件と値の引継ぎを示す。実行はしていない。

## TRAP（減点）
- 負値で `continue` して7も push する、break を外側ループにも効かせる。
- 空配列の0回反復を省略する、visited/seenの値を間違える。
- 実行済みと書く。
