import "server-only";

// Fixed stage names and durations only: no IDs, notes, URLs, session or SQL.
export async function measureContactStage<T>(stage: "session" | "details" | "relations" | "political", run: () => Promise<T>): Promise<T> {
  const started = performance.now();
  let ok = false;
  try {
    const result = await run();
    ok = true;
    return result;
  } finally {
    console.info(JSON.stringify({ event: "contact-detail-timing", stage, durationMs: Math.round(performance.now() - started), ok }));
  }
}
