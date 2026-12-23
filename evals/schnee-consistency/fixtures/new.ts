import { api } from "./api";
import type { User } from "./types";

export async function getUserData(id: string): Promise<User> {
  const res = await api.get(`/users/${id}`);
  if (!res.ok) throw new Error(res.statusText);
  return res.data;
}
