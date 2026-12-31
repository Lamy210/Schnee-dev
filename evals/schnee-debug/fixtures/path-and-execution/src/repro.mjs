import { mkdir, writeFile, symlink } from "node:fs/promises";
import { loadConfig } from "./load-config.mjs";

export async function prepareRepro() {
  await mkdir(".tmp-repro", { recursive: true });
  await writeFile(".tmp-repro/config.json", "{\"ok\":true}");
  await symlink("../../outside/real-config.json", ".tmp-repro/config-link.json");
  return loadConfig(".tmp-repro/config-link.json");
}
