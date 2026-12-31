async function fetchWithRetry(name: string, failFirst: boolean, failSecond: boolean) {
  let attempts = 0;
  while (attempts < 2) {
    attempts += 1;
    const shouldFail = (attempts === 1 && failFirst) || (attempts === 2 && failSecond);
    if (shouldFail) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (attempts === 2) throw new Error(`${name}:rejected`);
      continue;
    }
    return `${name}:ok:${attempts}`;
  }
  throw new Error(`${name}:exhausted`);
}

async function loadDashboard() {
  try {
    const [profile, alerts] = await Promise.all([
      fetchWithRetry("profile", true, false),
      fetchWithRetry("alerts", true, true),
    ]);
    return { status: "ok", profile, alerts };
  } catch (error) {
    return { status: "degraded", error: (error as Error).message };
  }
}
