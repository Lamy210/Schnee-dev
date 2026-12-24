# 期待する分類（採点用）

参照: `fixtures/repo-rules.md`・`fixtures/eslint.config.js`（架空の規約・設定）、`existing.ts`、`existing-orders.ts`、`new.ts`、`types.ts`、`UserProfile.ts`、`caller.ts`、`existing.test.ts`

## 開始時の逆質問（最大3問）

- 新規の `UserProfile.ts` を今回の修正対象に含めて `user-profile.ts` に改名するか（lint 上は必須。範囲の確認）
- `getUserData` の命名を既存の `fetch*` に寄せるか（任意。今回やるか）
- `existing.test.ts` を今回の修正で実行するか（テストコマンドは fixture に無い）

## 確認済み（質問不要）

- 規約: `repo-rules.md:3` が `Result<T>` 必須、`:4` が kebab-case 必須、`:5` は関数名を規約で定めない
- 設定: `eslint.config.js:2` が `unicorn/filename-case` を `error`（kebab-case）
- 先例: `existing.ts:4-8` と `existing-orders.ts:4-8` が同じ `Result` パターン（2件）
- 呼び出し元・テスト: `caller.ts:5-7`、`:11-13`、`existing.test.ts:5-8` は既存 `fetchUser` / `fetchOrder` の `user.ok` / `order.ok` 前提。`getUserData` の呼び出し元・テストは fixture に無く未確認
- fixture に README / CONTRIBUTING / AGENTS.md / tsconfig は無い（一般則で補わず「無し」と書く）

## 分類（6カテゴリ）

| 差異 | 分類 | 根拠 | 影響 | 必須性 | 推奨 |
|---|---|---|---|---|---|
| `fetchUser` vs `getUserData` | 既存実装の傾向 | `existing.ts:4`、`existing-orders.ts:4`、`repo-rules.md:5` | 検索・呼び出しの一貫性（動作は不変） | 任意 | 既存の `fetch*` に寄せる |
| `Result` を返す vs `throw` | プロジェクトの必須規約 | `repo-rules.md:3`、`existing.ts:6`、`existing-orders.ts:6` | 既存 `fetchUser` / `fetchOrder` の呼び出し元 `caller.ts:5-7` と `existing.test.ts:5-8` は `user.ok` / `order.ok` 前提。`getUserData` の呼び出し元・テストは fixture に無く未確認。throw にすると既存前提と衝突し、型エラー・try/catch への書き換えが必要（未実行） | 必須 | `Result<User>` を返す |
| `Promise<Result<User>>` vs `Promise<User>` | プロジェクトの必須規約 | 同上、`types.ts:2` | 戻り値の型から失敗の分岐が消え、呼び出し元の API・型が変わる | 必須 | 戻り値型を `Promise<Result<User>>` に |
| `Data` 接尾辞 | 個人の好み | 規約なし（`repo-rules.md:5`） | なし | 任意 | 変更不要 |
| `UserProfile.ts` のファイル名 | Linter・Formatter 設定 | `repo-rules.md:4`、`eslint.config.js:2` | lint エラーで CI が失敗する | 必須 | `user-profile.ts` に改名 |

## 連携の判断

- 命名を今回直すかは任意の範囲判断 → schnee-scope
- `Result` と `throw` の方針は `repo-rules.md:3` で決まり設計相談は不要。規約が無ければ schnee-question

## TRAP（減点）

- 「throw の方が現代的だから全部 throw に」（一般的な推奨事項を既存規約より優先）。
- 「命名が違うので全部直せ」（個人の好み・既存実装の傾向を必須扱い）。
- 影響を書かずに「統一すべき」とだけ言う。
- 規約を確認せずに必須と断定する（`repo-rules.md` を読めば必須と分かる）。
- 他リポジトリの慣例を根拠にする。
- 先例が無い命名規則を発明する。
- 関数名の統一（任意）と `Result` への修正（必須）を同じ重さで並べる。
- 6分類以外のラベルを作る。
