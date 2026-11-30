import { Worker } from "bullmq";
import { cleanupExpiredCheckResults, getMonitorById, listActiveMonitors } from "@api-watchdog/database";
import { createRedisConnection, createScheduledQueue, createSchedulerControlQueue } from "@api-watchdog/queue";
import { CHECK_RESULT_CLEANUP_JOB, SCHEDULER_CONTROL_QUEUE_NAME, SCHEDULED_RECONCILE_JOB, type ScheduledReconcileJob } from "@api-watchdog/shared";
import { validateEnvironment } from "@api-watchdog/validation";

export async function reconcile(queue: ReturnType<typeof createScheduledQueue>, monitorId?: string) {
  if (monitorId) {
    const monitor = await getMonitorById(monitorId);
    if (!monitor || monitor.status !== "ACTIVE") { await queue.removeMonitor(monitorId); return; }
    await queue.upsertMonitor(monitor);
    return;
  }
  let cursor: string | undefined;
  const expected = new Set<string>();
  do {
    const page = await listActiveMonitors(cursor, 100);
    for (const monitor of page) { expected.add(`scheduled-monitor:v1:${monitor.id}`); await queue.upsertMonitor(monitor); }
    cursor = page.at(-1)?.id;
    if (page.length < 100) break;
  } while (cursor);
  for (const scheduler of await queue.queue.getJobSchedulers()) {
    if (scheduler.key.startsWith("scheduled-monitor:v1:") && !expected.has(scheduler.key)) await queue.queue.removeJobScheduler(scheduler.key);
  }
}

if (process.env.SCHEDULED_MONITOR_EXECUTION_ENABLED === "true") {
  const env = validateEnvironment(process.env);
  const scheduleConnection = createRedisConnection(env.REDIS_URL);
  const controlConnection = createRedisConnection(env.REDIS_URL);
  const workerConnection = createRedisConnection(env.REDIS_URL);
  const queue = createScheduledQueue(scheduleConnection);
  const control = createSchedulerControlQueue(controlConnection);
  await queue.configure();
  await control.scheduleCleanup();
  await reconcile(queue);
  const worker = new Worker(SCHEDULER_CONTROL_QUEUE_NAME, async (job) => {
    if (job.name === SCHEDULED_RECONCILE_JOB) return reconcile(queue, (job.data as ScheduledReconcileJob).monitorId);
    if (job.name === CHECK_RESULT_CLEANUP_JOB) return cleanupExpiredCheckResults();
  }, { connection: workerConnection, concurrency: 1 });
  setInterval(() => void reconcile(queue).catch(() => console.error("Scheduled reconciliation failed")), 60_000);
  console.info("Scheduled monitoring scheduler started");
  const close = async () => { await worker.close(); await control.close(); await queue.close(); };
  process.once("SIGTERM", () => void close()); process.once("SIGINT", () => void close());
}
