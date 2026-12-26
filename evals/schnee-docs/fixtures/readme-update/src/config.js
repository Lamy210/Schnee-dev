export const DEFAULT_PORT = 8080;
export const API_PREFIX = "/api/v1";

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT ?? DEFAULT_PORT),
    apiKey: env.API_KEY ?? "",
  };
}
