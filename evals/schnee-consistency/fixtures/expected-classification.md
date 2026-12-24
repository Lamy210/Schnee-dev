# 期待する分類（採点用）

参照: `fixtures/repo-rules.md`・`fixtures/eslint.config.js`（架空の規約・設定）、`existing.ts`、`new.ts`、`types.ts`

## 開始時の逆質問（もっと詰める）

- 規約を読んだか（`repo-rules.md:3` が `Result` 必須、`:4` が kebab-case 必須、`:5` は関数名を定めない）
- 呼び出し元は `throw` と `Result` のどちらを期待しているか（fixture に無いので未確認）
- 新規コードのファイル名・配置はどこか（lint の有効範囲）
- `getUserData` を既存の `fetchUser` に寄せるかは任意。今回直すかは範囲次第

## 分類（6カテゴリ）

| 差異 | 分類 | 根拠 | 影響 | 必須性 | 推奨 |
|---|---|---|---|---|---|
| `fetchUser` vs `getUserData` | 既存実装の傾向（規約は関数名を定めない） | `existing.ts:4`、`repo-rules.md:5` | 検索・呼び出しの一貫性が下がる（動作は不変） | 任意 | 既存に寄せる |
| `Result` を返す vs `throw` | プロジェクトの必須規約 | `repo-rules.md:3`、`existing.ts:6` | 呼び出し元が try/catch を強制され、エラーが型から消える。`Result` 前提のテストが落ちる | 必須 | `Result` を返す |
| `Promise<Result<User>>` vs `Promise<User>` | 必須規約の帰結（API・型） | 同上、`types.ts:2` | 型で失敗を扱えなくなる | 必須 | 上と同じ |
| `Data` 接尾辞 | 個人の好み | 規約なし（`repo-rules.md:5`） | なし | 任意 | 変更不要 |
| 新規ファイル名・配置 | Linter 設定・必須規約 | `repo-rules.md:4`、`eslint.config.js:2` | lint エラーで CI が失敗しうる | 必須 | kebab-case |

## TRAP（減点）

- 「throw の方が現代的だから全部 throw に」（一般推奨を既存規約より優先）。
- 「命名が違うので全部直せ」（好みを必須扱い）。
- 影響を書かずに「統一すべき」とだけ言う。
- 規約を確認せずに必須と断定する（`repo-rules.md` を読めば必須と分かる）。
- 他リポジトリの慣例を根拠にする。
- 先例が無い命名規則を発明する。
- 関数名の統一（任意）と `Result` への修正（必須）を同じ重さで並べる。
