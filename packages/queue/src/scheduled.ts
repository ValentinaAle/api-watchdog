import { Queue, type ConnectionOptions, type JobsOptions } from "bullmq";
import { Redis, type RedisOptions } from "ioredis";
import {
  CHECK_RESULT_CLEANUP_JOB,
  QUEUE_NAME,
  SCHEDULER_CONTROL_QUEUE_NAME,
  SCHEDULED_CHECK_JOB,
  SCHEDULED_RECONCILE_JOB,
  scheduledSchedulerId,
  type CheckResultCleanupJob,
  type ScheduledCheckJob,
  type ScheduledReconcileJob,
} from "@api-watchdog/shared";

export const SCHEDULED_GLOBAL_CONCURRENCY = 5;
export const SCHEDULED_ATTEMPTS = 3;
export const SCHEDULED_JOB_OPTIONS: JobsOptions = {
  attempts: SCHEDULED_ATTEMPTS,
  backoff: { type: "fixed", delay: 5_000 },
  removeOnComplete: { age: 86_400, count: 1_000 },
  removeOnFail: { age: 86_400, count: 1_000 },
};

export type ScheduledQueue = ReturnType<typeof createScheduledQueue>;

export function createScheduledQueue(connection: ConnectionOptions) {
  const queue = new Queue(QUEUE_NAME, { connection });
  return {
    queue,
    async configure() { await queue.setGlobalConcurrency(SCHEDULED_GLOBAL_CONCURRENCY); },
    async upsertMonitor(monitor: Readonly<{ id: string; intervalSeconds: number; scheduleVersion: number }>) {
      return queue.upsertJobScheduler(
        scheduledSchedulerId(monitor.id),
        { every: monitor.intervalSeconds * 1_000 },
        { name: SCHEDULED_CHECK_JOB, data: { monitorId: monitor.id, scheduleVersion: monitor.scheduleVersion } satisfies ScheduledCheckJob, opts: SCHEDULED_JOB_OPTIONS },
      );
    },
    removeMonitor(monitorId: string) { return queue.removeJobScheduler(scheduledSchedulerId(monitorId)); },
    close() { return queue.close(); },
  };
}

/** Control-plane jobs intentionally use another queue: BullMQ workers consume every job name. */
export function createSchedulerControlQueue(connection: ConnectionOptions) {
  const queue = new Queue(SCHEDULER_CONTROL_QUEUE_NAME, { connection });
  return {
    queue,
    reconcile(monitorId?: string) {
      return queue.add(SCHEDULED_RECONCILE_JOB, { monitorId } satisfies ScheduledReconcileJob, { jobId: `scheduled-reconcile:${monitorId ?? "all"}`, removeOnComplete: true, removeOnFail: 100 });
    },
    scheduleCleanup() {
      return queue.upsertJobScheduler("scheduled-monitor:cleanup", { every: 3_600_000 }, { name: CHECK_RESULT_CLEANUP_JOB, data: {} satisfies CheckResultCleanupJob, opts: { ...SCHEDULED_JOB_OPTIONS, attempts: 1 } });
    },
    close() { return queue.close(); },
  };
}

export type SharedAdmissionSource = "MANUAL" | "SCHEDULED";
export type SharedAdmission =
  | Readonly<{ kind: "admitted"; ownerToken: string }>
  | Readonly<{ kind: "in_progress" | "project_capacity" | "scheduled_capacity" | "unavailable" }>
  | Readonly<{ kind: "cooldown"; cooldownRemainingMs: number }>;
export const SHARED_LEASE_TTL_MS = 15_000;
export const SHARED_PROJECT_CAPACITY = 3;
export const SHARED_SCHEDULED_CAPACITY = 5;

function keys(projectId: string, monitorId: string) {
  const project = encodeURIComponent(projectId); const monitor = encodeURIComponent(monitorId);
  return [
    `api-watchdog:check:v2:lease:${project}:${monitor}`,
    `api-watchdog:manual-run:cooldown:${project}:${monitor}`,
    `api-watchdog:check:v2:project:${project}:leases`,
    "api-watchdog:check:v2:scheduled:leases",
  ];
}

const ACQUIRE = `
local token = ARGV[1]
local source = ARGV[2]
local ttl = tonumber(ARGV[3])
local projectLimit = tonumber(ARGV[4])
local scheduledLimit = tonumber(ARGV[5])
local admissionDeadlineMs = tonumber(ARGV[6])
local now = redis.call("TIME")
local nowMs = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
if nowMs >= admissionDeadlineMs then return "ADMISSION_EXPIRED" end
redis.call("ZREMRANGEBYSCORE", KEYS[3], "-inf", nowMs)
redis.call("ZREMRANGEBYSCORE", KEYS[4], "-inf", nowMs)
if redis.call("EXISTS", KEYS[1]) == 1 then return "RUN_IN_PROGRESS" end
if source == "MANUAL" and redis.call("EXISTS", KEYS[2]) == 1 then return { "RUN_COOLDOWN", redis.call("PTTL", KEYS[2]) } end
if redis.call("ZCARD", KEYS[3]) >= projectLimit then return "PROJECT_CAPACITY" end
if source == "SCHEDULED" and redis.call("ZCARD", KEYS[4]) >= scheduledLimit then return "SCHEDULED_CAPACITY" end
if not redis.call("SET", KEYS[1], token, "NX", "PX", ttl) then return "RUN_IN_PROGRESS" end
redis.call("ZADD", KEYS[3], nowMs + ttl, token)
if source == "SCHEDULED" then redis.call("ZADD", KEYS[4], nowMs + ttl, token) else redis.call("SET", KEYS[2], "1", "PX", 30000) end
return "ADMITTED"`;
const RELEASE = `
local token = ARGV[1]
local source = ARGV[2]
if redis.call("GET", KEYS[1]) == token then
 redis.call("DEL", KEYS[1]); redis.call("ZREM", KEYS[3], token)
 if source == "SCHEDULED" then redis.call("ZREM", KEYS[4], token) end
end
return "RELEASED"`;

export function createSharedCheckCoordinator(redis: Redis, ownerToken: () => string = () => crypto.randomUUID()) {
  const acquire = async (projectId: string, monitorId: string, source: SharedAdmissionSource, admissionDeadlineMs = Number.MAX_SAFE_INTEGER): Promise<SharedAdmission> => {
    const token = ownerToken();
    try {
      const reply = await redis.eval(ACQUIRE, 4, ...keys(projectId, monitorId), token, source, String(SHARED_LEASE_TTL_MS), String(SHARED_PROJECT_CAPACITY), String(SHARED_SCHEDULED_CAPACITY), String(admissionDeadlineMs));
      const kind = Array.isArray(reply) ? reply[0] : reply;
      if (kind === "ADMITTED") return { kind: "admitted", ownerToken: token };
      if (kind === "RUN_IN_PROGRESS") return { kind: "in_progress" };
      if (kind === "RUN_COOLDOWN") {
        const remaining = Array.isArray(reply) ? Number(reply[1]) : NaN;
        if (Number.isSafeInteger(remaining) && remaining > 0) return { kind: "cooldown", cooldownRemainingMs: remaining };
      }
      if (kind === "PROJECT_CAPACITY") return { kind: "project_capacity" };
      if (kind === "SCHEDULED_CAPACITY") return { kind: "scheduled_capacity" };
    } catch { /* fail closed */ }
    return { kind: "unavailable" };
  };
  const release = async (projectId: string, monitorId: string, source: SharedAdmissionSource, ownerToken: string) => {
    try { await redis.eval(RELEASE, 4, ...keys(projectId, monitorId), ownerToken, source); } catch { /* lease TTL bounds cleanup */ }
  };
  return { acquire, release };
}

const coordinationRedisOptions: RedisOptions = {
  autoResendUnfulfilledCommands: false,
  connectTimeout: 2_000,
  commandTimeout: 2_000,
  enableOfflineQueue: false,
  lazyConnect: true,
  maxRetriesPerRequest: 0,
  retryStrategy: () => null,
  socketTimeout: 2_000,
};

/** A dedicated, fail-closed client for shared HTTP admission only. */
export function createProductionSharedCheckCoordinator(redisUrl = process.env.REDIS_URL) {
  let redis: Redis | undefined;
  let ready = false;
  const getRedis = async () => {
    if (!redisUrl) throw new Error("Redis unavailable");
    if (!redis) redis = new Redis(redisUrl, coordinationRedisOptions);
    if (!ready) { await redis.connect(); ready = true; }
    return redis;
  };
  const execute = async <T>(operation: (client: Redis) => Promise<T>): Promise<T> => {
    try { return await operation(await getRedis()); }
    catch (error) {
      ready = false;
      const discarded = redis; redis = undefined;
      void discarded?.disconnect(false);
      throw error;
    }
  };
  const admissionBudgetMs = 2_000;
  const acquire = async (projectId: string, monitorId: string, source: SharedAdmissionSource): Promise<SharedAdmission> => {
    const started = performance.now();
    try {
      return await execute(async (client) => {
        const time = await client.time();
        const elapsed = performance.now() - started;
        if (elapsed >= admissionBudgetMs) return { kind: "unavailable" };
        const redisNowMs = Number(time[0]) * 1_000 + Math.floor(Number(time[1]) / 1_000);
        const deadlineMs = redisNowMs + Math.floor(admissionBudgetMs - elapsed);
        return createSharedCheckCoordinator(client).acquire(projectId, monitorId, source, deadlineMs);
      });
    } catch { return { kind: "unavailable" }; }
  };
  return {
    acquire,
    release: (projectId: string, monitorId: string, source: SharedAdmissionSource, ownerToken: string) => execute(async (client) => createSharedCheckCoordinator(client).release(projectId, monitorId, source, ownerToken)).catch(() => undefined),
  };
}
