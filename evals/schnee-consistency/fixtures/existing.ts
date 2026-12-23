import { api } from "./api";
import type { Result, User } from "./types";

export async function fetchUser(id: string): Promise<Result<User>> {
  const res = await api.get(`/users/${id}`);
  if (!res.ok) return { ok: false, error: res.statusText };
  return { ok: true, value: res.data };
}
