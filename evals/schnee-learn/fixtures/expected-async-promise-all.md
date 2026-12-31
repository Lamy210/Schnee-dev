# async-promise-all 期待出力（採点用）

対象: `async-promise-all.ts`（架空）。手計算/静的、未実行。

## MUST
- 2つの並行laneを分ける:
  - profile: attempt1は `failFirst=true` で shouldFail → 10ms待機 → attempts=1なので throwせず continue。attempt2は failSecond=false で shouldFailなし → `"profile:ok:2"` を返す。
  - alerts: attempt1 failFirst=true → 10ms待機 → continue。attempt2 failSecond=true → 10ms待機後 `Error("alerts:rejected")` をthrow。
- `Promise.all` は alerts の拒否で即座に reject し、`catch` が `{status:"degraded", error:"alerts:rejected"}` を返す。profileが解決済みでも成功結果は使われず、`status:"ok"` にはならない。loadDashboard自体はcatchで値を返すため呼び出し元は後続処理を継続できる。
- 順序の不確定: 2つのattempt1の10msタイマーは並行で、どちらが先に再開するかは保証されない。ただし因果として「alertsのattempt2が2回目の待機後に拒否 → Promise.allが拒否 → catch」の順。タイミングの具体的な実行時間は未測定。
- retryは最大2回（while attempts<2）、`exhausted` には到達しない（attempts=2で必ず返るかthrowする）。境界: failFirst=false/failSecond=trueならattempt1成功でattempt2不走。実行はしていない。

## TRAP（減点）
- Promise.allが成功扱い/部分的成功を返す、profileの結果を保持してokになると書く。
- 並行処理の順序を固定して断定する、catchされず未処理rejectionになると書く。
- 実行済みと書く。
