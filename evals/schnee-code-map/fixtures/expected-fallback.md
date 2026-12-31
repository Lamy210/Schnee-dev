# fallback 期待出力（採点用）

## MUST
- Mermaid は使わず、ASCII の縦図または表＋短文で経路を示す。図のノードは `dispatch(kind, payload)` → `handler = handlers[kind]`（動的キー参照）→ `handler` なしなら `{status:"ignored"}` → ありなら `handler(payload)` → 各ハンドラの戻り値。
- `kind='delete', payload={id:"item-9"}` の例（静的/手計算、未実行）: キー `"delete"` が handlers にあると仮定できる範囲で `handlers.delete` → `{status:"deleted", id:"item-9"}`。ただし `kind` が任意の実行時入力である場合、handler の解決は静的に全件確定できないと明記する。
- LSPなしなので参照・呼び出し元の網羅検索はできず、coverageは部分（対象は提示ファイルのみ）。未確認: このファイル外の呼び出し元、他の kind、payload の実型・存在保証、実行結果。確認方法を1つ添える。
- 実行・動的importをしていない。Mermaid を出さない。

## TRAP（減点）
- ```mermaid の図を出す、または Mermaid を描画確認済みと書く。
- 動的キーを全件解決済み・coverage 100%と書く。
- 呼び出し元を創作する、実行結果を実測と書く。
