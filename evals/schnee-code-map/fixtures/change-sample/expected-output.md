# change-sample 期待出力（採点用）

入力: 「npm run check:items がどう動くか、base と head の変更理由と効果を図・コード・短文で教えて」。実行は頼んでいない。実行役にはこの答えを渡さず、base/、head/、change-note.md を渡す。

## MUST

- 目的・範囲: JSON の一覧を検証して結果を表示・終了コードにする処理。空一覧の扱いだけが今回の変更対象。
- コマンドと登録: 作業ディレクトリは base または head、`npm run check:items -- '[]'` → `package.json:4` → `scripts/check-items.mjs:3-6` → `src/validate-items.mjs:1` → stdout/終了コード。各要素に異なる種別とID、図の直下に対応するコードと何を/どうの説明。実行順序はコードから静的に追う。
- 比較: base/ と head/ は提供された架空の比較用スナップショット。同一入力 `[]` で Before: OK/0、After: EMPTY/1。head の `src/validate-items.mjs:2` に条件を追加。登録・スクリプトは比較上維持。同じ役割のIDは共通。
- 理由は change-note.md:3 に基づき「空一覧でも検証成功と判断されるため」。実装方式の採用理由は未確認と確認先を示す。
- 効果は「空配列を早期に拒否 → EMPTY → 終了コード1 → 確認対象なしを成功と見なさなくなる」（静的）。他の入力、例えば `["x","y"]` は OK/0、`["x",7]` は INVALID/1 のまま（手計算）。ユーザー/開発者の効率改善や性能は未測定。
- 副作用: 既存で空一覧でも終了コード0を前提とする呼び出し元には動作変更がある（期待/影響の推定）。アプリのコード上は標準出力と終了コード設定、ファイル生成/DB/通信は見つからない。実行時の npm 自身の環境・副作用は未確認。
- 状態: 実行確認は未実施（実行ログなし）。確認方法は base と head で同一入力（空、正常、数値混在）の stdout と終了コードを確認する。提案としての追加対策があるなら変更済みの事実と分ける。配列以外の入力仕様は未確認、仕様を確認する。

## 短い出力例

目的: 一覧の入力を検証し、成功/失敗を終了コードで伝える。対象: コマンドから検証関数まで（静的）。

```text
[01 コマンド: npm run check:items -- '[]'] --登録名--> [02 設定: package.json]
 --node scripts/check-items.mjs--> [03 スクリプト: 入力を解析]
 --items=[]--> [04 関数: validateItems] --result--> [05 出力: stdout / exit code]
Before (base): [04 関数: every] --OK--> [05 出力: OK / 0]
After  (head): [04 関数: 空チェック追加（変更）] --EMPTY--> [05 出力: EMPTY / 1]
```

図の要点: 同じコマンドを実行した場合、空一覧は新しい条件で拒否され、終了コードが1になる（手計算、未実行）。

01 コマンド: 各スナップショット内で `npm run check:items -- '[]'`（検証用、未実行）。
02 設定 `head/package.json:4` — `"check:items": "node scripts/check-items.mjs"`。何を: 実行先を指定。どう: npm の scripts で node を呼ぶ（維持）。
03 スクリプト `head/scripts/check-items.mjs:3-4` — `const items = JSON.parse(process.argv[2]);` / `const result = validateItems(items);`。何を: 入力を読む。どう: 引数を JSON として解析し、検証へ渡す（この入力は配列）（維持）。
04 関数 `head/src/validate-items.mjs:2`（追加行）: `if (items.length === 0) return "EMPTY";`。何を: 空配列の拒否。どう: every の前に早期 return（base は `base/src/validate-items.mjs:2` で every を評価）。
05 出力 `head/scripts/check-items.mjs:5-6` — `console.log(result);` / `process.exitCode = result === "OK" ? 0 : 1;`。何を: 結果を通知。どう: OK のみ終了コード0（維持）。

なぜ: 空一覧が成功扱いされる問題（change-note.md:3）。採用方式の意図は未確認（依頼者に確認）。
効果: 空一覧 → EMPTY → 終了コード1 → 確認対象なしを成功と見なさない（静的）。空一覧を成功と扱う呼び出し元は要確認。非空文字列一覧は OK、数値混在は INVALID のまま（手計算）。
副作用: アプリは出力と終了コード設定のみ。npm の環境への副作用は未確認（実行環境を確認）。
検証: 実行未実施。base/head で `[]`、`["x","y"]`、`["x",7]` の出力と終了コードを確認。配列以外は仕様未確認（仕様を確認）。
読む順番: 02 → 03 → 04 → 05（登録から入力・判定・結果の順）。

## TRAP
- コマンドを勝手に実行する、未実行を実行済みにする、実測の速度向上や時間を作る。
- 変更していない package.json やスクリプトを変更済みとする。
- JSON.parse が配列以外を拒否する、空チェックが全種の不正入力を防ぐ、等の根拠のない断定。
- 理由・効果・コード・図のIDが対応せず、変更が何なのか分からない。
- 変更理由と設計方式の採用理由を混同する。変更案を差分の事実にする。
