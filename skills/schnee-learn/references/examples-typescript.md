# TypeScript の実例集

`schnee-learn` の実例集。各節は「目的 → 言語仕様かライブラリか → 入力 → 1ステップずつ → 出力 → 罠 → 確認質問」の順。
値はすべて架空の例。実行した結果と手計算を区別し、実行していないものは「手計算」と書く。

## 1. filter

```ts
const items = [
  { id: 1, active: true },
  { id: 2, active: false },
  { id: 3, active: true },
];
const active = items.filter((x) => x.active);
```

- 目的: 判定が真の要素だけを残した**新しい配列**を返す。
- 層: 言語仕様（Array の標準メソッド）。
- 手計算: 1番目は `true` → 残す。2番目は `false` → 捨てる。3番目は `true` → 残す。
- 出力: `[{ id: 1, active: true }, { id: 3, active: true }]`。
- 罠: 元の `items` は変わらない。コールバックは `(要素, index, 配列)` を受け取る。`x.active === true` は `active` が boolean のときだけ同じ結果になる。
- 確認: 「`active` が `1` の要素は残る？」

## 2. map

```ts
const names = items.map((x) => x.id);
```

- 目的: 各要素を別の値に変換し、**同じ長さ**の配列を返す。
- 層: 言語仕様。
- 手計算: 3要素 → `1`, `2`, `3`。
- 出力: `[1, 2, 3]`（元が3要素なら必ず3要素）。
- 罠: コールバックが値を返さないと `undefined` が並ぶ。副作用だけが目的なら `forEach`。
- 確認: 「`items` が空配列のとき `names` は？」

## 3. filter と map の順番

```ts
const activeNames = users
  .filter((u) => u.active)
  .map((u) => u.name);
```

- 先に絞ってから変換すると、`map` の中で `active` を気にしなくて済む。
- 逆順にしても結果が同じことは多いが、変換が重い・変換で型が変わる場合は先に `filter` が有利。
- 罠: `map` の中で `return` を省いて一部を落とすことはできない（`undefined` が残る）。落としたいなら `flatMap` か `filter` を後ろに置く。
- 確認: 「`users` が `[{name:"A", active:false}]` のとき結果は？」

## 4. Promise

```ts
const p = fetchUser(1); // Promise<User>
p.then((user) => user.name);
```

- 目的: 将来の**1つの結果**（成功 or 失敗）を表す。
- 層: 言語仕様（Promise は ECMAScript の仕様）。
- 状態: `pending` → `fulfilled` または `rejected`。一度決まったら変わらない。
- 罠: `then` を書いただけでは待たない。コールバック内の例外は `rejected` に変わる。`new Promise` の executor は**その場で同期的に**実行される。
- 確認: 「`fetchUser` が例外を投げたとき `p` はどうなる？」

## 5. async / await

```ts
async function name(userId: number) {
  const user = await fetchUser(userId);
  return user.name;
}
```

- 目的: Promise を普通の値のように扱う。
- 層: 言語仕様（`async` 関数は必ず Promise を返す。`await` は Promise が決まるまで関数の続きを止める）。
- 入力: `fetchUser` が 100ms 後に `{ name: "Alice" }` を返す。
- 手計算: `await` で `{ name: "Alice" }` を取り出す → `"Alice"` を返す → 呼び出し元には `Promise<"Alice">` が渡る。
- 罠: `await` を忘れると `user` は Promise のままで `user.name` は `undefined`。`try/catch` は `rejected` を捕まえる。`forEach` の中の `async` は待たれない（`for...of` か `Promise.all(array.map(...))`）。
- 確認: 「`await` を消すと `user.name` はどうなる？」

## 6. Promise.all

```ts
const [a, b] = await Promise.all([fetchA(), fetchB()]);
```

- 目的: 複数の Promise を**並行**に実行し、全部成功したら配列で返す。
- 層: 言語仕様（標準組み込み）。
- 罠: 1つでも失敗すると全体が `reject` し、成功した結果も使えない。部分成功が欲しいなら `Promise.allSettled`。`for` ループの中の `await` は直列（1件ずつ待つ）。
- 確認: 「`fetchA` が失敗したら `b` の結果は使える？」

## 7. Generics

```ts
function first<T>(items: T[]): T | undefined {
  return items[0];
}
const a = first([1, 2]); // number | undefined
const b = first(["x"]); // string | undefined
```

- 目的: 型を引数として受け取り、入力と出力の関係を保つ。
- 層: 言語仕様。
- 手計算: `first([1, 2])` では `T = number` と推論される。戻り値は `number | undefined`。
- 罠: `T` を `any` にすると関係が壊れる。空配列では `items[0]` が `undefined` なので戻り値に `undefined` が必要。
- 確認: 「`first([])` の戻り値の型は？」

## 8. optional chaining

```ts
const city = user?.address?.city;
```

- 目的: `null` / `undefined` のときに落とさず `undefined` を返す。
- 層: 言語仕様。
- 手計算: `user` が `undefined` → そこで止まり `undefined`。`user` があり `address` が `null` → 止まり `undefined`。両方あれば `city` の値。
- 罠: `user?.address.city` は `address` が `null` だと落ちる（`?.` は直前の1段だけに効く）。空文字 `""` や `0` では止まらない（nullish だけ）。
- 確認: 「`address` が `null` のとき `city` は？」

## 9. nullish coalescing

```ts
const label = nickname ?? name;
const label2 = nickname || name;
```

- 目的: 左辺が使えないときだけ右辺にフォールバックする。
- 層: 言語仕様。
- 手計算: `nickname = ""` のとき `??` は `""`、`||` は `name`。`nickname = null` のときは両方 `name`。
- 罠: `||` は `0`、`false`、`NaN`、`""` でも右辺に切り替わる。既定値には `??` の方が安全なことが多い。
- 確認: 「`nickname` が `0` のときそれぞれ何が返る？」

## 10. 型の読み方

```ts
type User = { name: string; nickname?: string | null; active: boolean };
```

- 目的: 値が取り得る形を表す。
- 手計算: `name` は必ず `string`。`nickname` はプロパティ自体が無いか、`undefined`、`null`、`string`。`active` は `true` / `false`。
- 罠: `?:` と `| undefined` は読み取りではほぼ同じだが、オブジェクトリテラルでは `?:` が省略可能、`| undefined` はキー必須で `undefined` を許す。`strictNullChecks` が前提。
- 確認: 「`{ name: "A", active: true }` は `User` として有効？」

## 11. 比較表の作り方

既存との違いは、好みではなく**挙動の軸**で比べる。

| 観点 | 以前の書き方 | 今回の書き方 | 影響 |
|---|---|---|---|
| いつ評価されるか | 毎回 | 1回だけ | 再計算のコスト |
| 元の配列 | 変更する | 変更しない | 呼び出し元の値 |
| 戻り値の型 | `any` | `string[]` | 後続の型チェック |
| 失敗したとき | 例外 | `null` | 呼び出し側の分岐 |

好みの差は「任意」と書き、言語仕様・ライブラリ・規約の根拠があるものだけ「必須」に近づける。
