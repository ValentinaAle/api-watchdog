import "server-only";

import { createRedisConnection, createSchedulerControlQueue } from "@api-watchdog/queue";

/** Derived scheduler state is best-effort; PostgreSQL monitor mutation remains authoritative. */
export async function requestMonitorReconciliation(monitorId?: string): Promise<void> {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return;
  const connection = createRedisConnection(redisUrl);
  const queue = createSchedulerControlQueue(connection);
  try { await queue.reconcile(monitorId); } catch { /* periodic scheduler convergence repairs this */ }
  finally { await queue.close().catch(() => undefined); connection.disconnect(); }
}
