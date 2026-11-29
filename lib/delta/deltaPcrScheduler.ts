import { captureDeltaPcr, cleanupExpiredDeltaPcr } from "./deltaPcrService";

declare global {
  // eslint-disable-next-line no-var
  var __deltaPcrTimer: NodeJS.Timeout | undefined;
  // eslint-disable-next-line no-var
  var __deltaPcrRunning: boolean | undefined;
  // eslint-disable-next-line no-var
  var __deltaPcrLastCleanup: number | undefined;
}

export function startDeltaPcrScheduler() {
  if (global.__deltaPcrTimer) return; // survives HMR, prevents duplicates

  const tick = async () => {
    if (global.__deltaPcrRunning) return; // skip if previous run still going
    global.__deltaPcrRunning = true;
    try {
      await captureDeltaPcr();
      if (Date.now() - (global.__deltaPcrLastCleanup ?? 0) > 10 * 60_000) {
        await cleanupExpiredDeltaPcr();
        global.__deltaPcrLastCleanup = Date.now();
      }
    } catch (err: any) {
      console.error("[DeltaPCR] tick failed:", err?.message || err);
    } finally {
      global.__deltaPcrRunning = false;
    }
  };

  tick();
  global.__deltaPcrTimer = setInterval(tick, 10_000);
  console.log("[DeltaPCR] scheduler started (every 10s, 24x7)");
}
