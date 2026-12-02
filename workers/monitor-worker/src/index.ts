import { UnrecoverableError, Worker, type Job } from "bullmq";
import { promises as dns } from "node:dns";
import { createNativeHttpTransport, executeCheck, type CheckResult } from "@api-watchdog/check-engine";
import { claimAlertTransition, findCheckResultByExecutionId, getMonitorById, persistCheckResult } from "@api-watchdog/database";
import { sendAlert } from "./alerts.js";
import { createProductionSharedCheckCoordinator, createRedisConnection } from "@api-watchdog/queue";
import { SCHEDULED_CHECK_JOB, QUEUE_NAME, type ScheduledCheckJob } from "@api-watchdog/shared";
import { validateEnvironment } from "@api-watchdog/validation";

const executionId = (job: Job) => `scheduled:${job.id}`;
const outcome = (result: CheckResult) => result.outcome.toUpperCase().replaceAll("-", "_") as "SUCCESS";

function valid(data: unknown): data is ScheduledCheckJob {
  return typeof data === "object" && data !== null && typeof (data as ScheduledCheckJob).monitorId === "string"
    && Number.isInteger((data as ScheduledCheckJob).scheduleVersion) && (data as ScheduledCheckJob).scheduleVersion > 0;
}

async function persistWithRetry(input: Parameters<typeof persistCheckResult>[0]) {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try { return await persistCheckResult(input); } catch (error) { last = error; }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 5_000));
  }
  throw last;
}

export function createScheduledProcessor(dependencies: Readonly<{
  acquire: (projectId: string, monitorId: string, source: "SCHEDULED") => Promise<{ kind: string; ownerToken?: string }>;
  release: (projectId: string, monitorId: string, source: "SCHEDULED", ownerToken: string) => Promise<unknown>;
  execute?: typeof executeCheck;
}>): (job: Job<ScheduledCheckJob>) => Promise<void> {
  const check = dependencies.execute ?? executeCheck;
  return async (job) => {
    if (job.name !== SCHEDULED_CHECK_JOB || !valid(job.data)) throw new UnrecoverableError("Invalid scheduled job");
    const id = executionId(job);
    if (await findCheckResultByExecutionId(id)) return;
    let monitor = await getMonitorById(job.data.monitorId);
    if (!monitor || monitor.status !== "ACTIVE" || monitor.scheduleVersion !== job.data.scheduleVersion) return;
    const admittedMonitor = monitor;
    const admission = await dependencies.acquire(admittedMonitor.projectId, admittedMonitor.id, "SCHEDULED");
    if (admission.kind !== "admitted" || !admission.ownerToken) {
      if (admission.kind === "unavailable") throw new Error("Scheduled coordination unavailable");
      return;
    }
    try {
      monitor = await getMonitorById(job.data.monitorId);
      if (!monitor || monitor.status !== "ACTIVE" || monitor.scheduleVersion !== job.data.scheduleVersion) return;
      const current = monitor;
      const startedAt = new Date();
      const result = await check({ url: current.url, method: current.method as "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE", timeoutMs: current.timeoutMs, expectedStatus: current.expectedStatus }, { resolver: { resolve4: dns.resolve4, resolve6: dns.resolve6 }, transport: createNativeHttpTransport() });
      await dependencies.release(current.projectId, current.id, "SCHEDULED", admission.ownerToken);
      const persisted = await persistWithRetry({ monitorId: current.id, executionId: id, source: "SCHEDULED", outcome: outcome(result), statusCode: result.statusCode ?? null, latencyMs: result.latencyMs, errorCode: result.outcome === "success" ? null : result.outcome.toUpperCase(), startedAt, finishedAt: new Date() });
      if (persisted.kind === "created") {
        try { await sendAlert(await claimAlertTransition(current.id, persisted.result.outcome)); } catch (error) { console.error("Monitor alert delivery failed", { name: error instanceof Error ? error.name : "Error" }); }
      }
    } catch (error) {
      try { await dependencies.release(admittedMonitor.projectId, admittedMonitor.id, "SCHEDULED", admission.ownerToken); } catch { /* TTL bounds cleanup */ }
      if (error instanceof UnrecoverableError) throw error;
      throw error;
    }
  };
}

if (process.env.SCHEDULED_MONITOR_EXECUTION_ENABLED === "true") {
  const env = validateEnvironment(process.env);
  const connection = createRedisConnection(env.REDIS_URL);
  const coordinator = createProductionSharedCheckCoordinator(env.REDIS_URL);
  const worker = new Worker<ScheduledCheckJob>(QUEUE_NAME, createScheduledProcessor({ acquire: coordinator.acquire, release: coordinator.release }), { connection, concurrency: Math.min(5, Math.max(1, Number(process.env.SCHEDULED_WORKER_CONCURRENCY ?? 5))) });
  worker.on("failed", (job, error) => console.error("Scheduled job failed", { jobId: job?.id, message: error.name }));
  console.info("Scheduled monitoring worker started");
}
