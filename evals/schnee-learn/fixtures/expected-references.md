# references 期待出力（採点用）

対象: `references.ts`（架空）。

## MUST
- 論理参照ID: original=P1、copy=P2、P1.metaとP2.metaは同じオブジェクトM1、M1.tagsの配列A1も共有、`name`はプリミティブ値として別スロット。
- 浅いコピー `{ ...original }` はトップレベルの `name` と `meta` 参照をコピーする。`copy.name = "Grace"` はP2.nameだけ変更（P1.nameは"Ada"のまま）。`copy.meta.active = false` と `copy.meta.tags.push("new")` は共有M1/A1を変更するため、original側も `active:false`、tags `["ops","new"]` になる。
- 静的型とruntime型の区別: 両方とも静的型は `Profile`（`name: string`, `meta: {tags: string[], active: boolean}`）。runtimeはP1/P2が別オブジェクトだが `meta` 参照は共有（===がtrue）。
- 出力（手計算、未実行）: `Ada { tags: [ 'ops', 'new' ], active: false } Grace { tags: [ 'ops', 'new' ], active: false }`、続いて `true true`。
- 境界: `meta` を丸ごと差し替えるとP2だけ変わるが、今回の操作は共有先の変更。確認質問を1つ。

## TRAP（減点）
- 浅いコピーがnestedも複製すると書く、name変更がoriginalに伝播すると書く。
- 静的型とruntimeの参照共有を混同する、出力値を間違える。
