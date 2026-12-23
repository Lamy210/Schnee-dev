type User = { name: string; nickname?: string | null; active: boolean };

export function activeNames(users: User[]): string[] {
  return users
    .filter((u) => u.active)
    .map((u) => u.nickname ?? u.name);
}
