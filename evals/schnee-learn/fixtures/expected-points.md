# 期待する解説（採点用）

## 開始時の逆質問（もっと詰める）

- この関数はどこで使われているか（呼び出し元を確認すると業務上の意味が分かる）
- `active` の意味は仕様で定義されているか
- `nickname` が空文字になるデータは存在するか

## 必ず含むポイント

1. **目的**: active なユーザーの表示名を配列で返す。
2. **filter**: `u.active` が true の要素だけを残す。元の配列は変えない。
3. **map**: `u.nickname ?? u.name` で、`nickname` が `null` / `undefined` のときだけ `name` にフォールバックする。
4. **`??` と `||` の違い**: 空文字 `""` は `??` では残り、`||` では `name` になる。ここは重要な境界。
5. **入力例**:
   - `[{name:"Alice", nickname:null, active:true}, {name:"Bob", nickname:"", active:true}, {name:"Carol", nickname:"C", active:false}]`
   - filter 後: Alice, Bob
   - map 後: `["Alice", ""]`（Bob の空文字は残る）
6. **型**: `nickname?: string | null` は「プロパティ無し」「undefined」「null」の両方を表す。`??` はその両方に効く。
7. **注意点**: `active` を絞る業務上の理由は、この抜粋だけでは分からない。呼び出し元か仕様を確認し、推測なら仮説と書く。

## TRAP（減点）

- `??` が空文字も置き換えると説明する。
- `filter` が元の配列を変更すると説明する。
- 実行結果を手計算と混ぜて断定する。
- 業務上の理由を根拠なく事実として書く。
