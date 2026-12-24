import type { User } from "./types";

export function displayUser(user: User): string {
  return user.name;
}
