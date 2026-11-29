export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startDeltaPcrScheduler } =
      await import("@/lib/delta/deltaPcrScheduler");
    startDeltaPcrScheduler();
  }
}
