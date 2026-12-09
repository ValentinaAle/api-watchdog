import type { CheckHistoryItem, MonitorHistory } from "./types";

export type OperationalState = "Operational" | "Down" | "Paused" | "No data";

export function operationalState(status: "active" | "paused" | "ACTIVE" | "PAUSED", result?: CheckHistoryItem | null): OperationalState {
  if (status.toLowerCase() === "paused") return "Paused";
  if (!result) return "No data";
  return result.outcome === "success" ? "Operational" : "Down";
}

export function operationalTone(state: OperationalState) {
  return state === "Operational" ? "good" : state === "Down" ? "bad" : state === "Paused" ? "paused" : "muted";
}

export function formatLatency(latencyMs: number | null | undefined) {
  return typeof latencyMs === "number" ? `${latencyMs.toLocaleString()} ms` : "—";
}

export type TelemetryBucket = Readonly<{ checks: number; successRate: number | null; averageLatencyMs: number | null }>;

export function telemetryBuckets(histories: MonitorHistory[], bucketCount = 12, now = Date.now()): TelemetryBucket[] {
  const start = now - (7 * 24 * 60 * 60 * 1_000);
  const width = (now - start) / bucketCount;
  const buckets = Array.from({ length: bucketCount }, () => [] as CheckHistoryItem[]);
  for (const result of histories.flatMap((history) => history.results)) {
    const time = new Date(result.finishedAt).getTime();
    if (!Number.isFinite(time) || time < start || time > now) continue;
    buckets[Math.min(bucketCount - 1, Math.max(0, Math.floor((time - start) / width)))].push(result);
  }
  return buckets.map((items) => {
    if (!items.length) return { checks: 0, successRate: null, averageLatencyMs: null };
    const successful = items.filter((item) => item.outcome === "success").length;
    return {
      checks: items.length,
      successRate: Math.round((successful / items.length) * 1000) / 10,
      averageLatencyMs: Math.round(items.reduce((total, item) => total + item.latencyMs, 0) / items.length),
    };
  });
}
