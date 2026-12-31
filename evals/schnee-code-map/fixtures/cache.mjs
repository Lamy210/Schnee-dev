// 確認シナリオ（架空）:
// ttlMs=100、now() は外部時計 t を返す。
// t=0 get("a"): fetchValue は 10 を返す。
// t=50 get("a")
// t=150 get("a"): fetchValue は 20 を返す。
// t=160 get("b"): fetchValue は Error("backend down") を投げる。
export function createCache(fetchValue, ttlMs, now) {
  const store = new Map();
  let apiCalls = 0;
  return async function get(key) {
    const existing = store.get(key);
    if (existing && existing.expiresAt > now()) {
      return { value: existing.value, source: "cache", apiCalls };
    }
    apiCalls += 1;
    try {
      const value = await fetchValue(key);
      store.set(key, { value, expiresAt: now() + ttlMs });
      return { value, source: "api", apiCalls };
    } catch (error) {
      return { error: error.message, source: "error", apiCalls };
    }
  };
}
