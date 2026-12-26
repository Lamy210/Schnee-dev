export const DEFAULT_PORT = 9090;
export const API_PREFIX = "/api/v2";

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT ?? DEFAULT_PORT),
    apiKey: env.API_KEY ?? "",
  };
}
