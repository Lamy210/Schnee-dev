export async function notify(url: string, payload: unknown) {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(payload) });
  return res.json();
}
