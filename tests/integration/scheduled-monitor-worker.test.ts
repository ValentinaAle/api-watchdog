import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../packages/database/src/index.ts";
import { findCheckResultByExecutionId } from "../../packages/database/src/check-results.ts";
import { createScheduledProcessor } from "../../workers/monitor-worker/src/index.ts";
import { Queue, Worker } from "../../packages/queue/node_modules/bullmq/dist/esm/index.js";

const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.SCHEDULED_TEST_REDIS_URL;
const httpSuccessUrl = process.env.SCHEDULED_HTTP_SUCCESS_URL;
const describeDatabase = databaseUrl ? describe : describe.skip;
let number = 0;
const coordinator = () => ({
  acquire: vi.fn(async () => ({ kind: "admitted", ownerToken: `owner-${++number}` })),
  release: vi.fn(async () => undefined),
});

describeDatabase("scheduled worker persistence", () => {
  beforeEach(async () => {
    await prisma.checkResult.deleteMany();
    await prisma.monitor.deleteMany();
    await prisma.project.deleteMany();
  });
  afterAll(async () => { await prisma.$disconnect(); });

  async function monitor() {
    const project = await prisma.project.create({ data: { name: `scheduled-${++number}` } });
    return prisma.monitor.create({ data: { projectId: project.id, name: "Monitor", url: "https://monitor.test", method: "GET", intervalSeconds: 60, timeoutMs: 1_000, expectedStatus: 200, status: "ACTIVE" } });
  }
  const job = (monitorId: string, scheduleVersion: number, id = "job-1") => ({ id, name: "scheduled-monitor:execute", data: { monitorId, scheduleVersion } }) as never;

  it("persists one scheduled result and never repeats its HTTP execution for the same job", async () => {
    const record = await monitor(); const admission = coordinator();
    const execute = vi.fn(async () => ({ outcome: "success" as const, latencyMs: 9, statusCode: 200 }));
    const process = createScheduledProcessor({ ...admission, execute });
    await process(job(record.id, record.scheduleVersion));
    await process(job(record.id, record.scheduleVersion));
    expect(execute).toHaveBeenCalledTimes(1);
    expect(admission.release).toHaveBeenCalledTimes(1);
    expect((await findCheckResultByExecutionId("scheduled:job-1"))?.outcome).toBe("SUCCESS");
  });

  it("drops an obsolete schedule version before admission or HTTP", async () => {
    const record = await monitor(); const admission = coordinator(); const execute = vi.fn();
    await createScheduledProcessor({ ...admission, execute })(job(record.id, record.scheduleVersion + 1, "stale"));
    expect(admission.acquire).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(await findCheckResultByExecutionId("scheduled:stale")).toBeNull();
  });

  it.skipIf(!redisUrl)("runs an enqueued BullMQ job once through the worker and persists it", async () => {
    const record = await monitor(); const admission = coordinator();
    const execute = vi.fn(async () => ({ outcome: "dns_failure" as const, latencyMs: 4 }));
    const queueName = `scheduled-worker-e2e-${++number}`;
    const connection = { host: "127.0.0.1", port: Number(new URL(redisUrl!).port) };
    const queue = new Queue(queueName, { connection });
    const worker = new Worker(queueName, createScheduledProcessor({ ...admission, execute }), { connection });
    try {
      const queued = await queue.add("scheduled-monitor:execute", { monitorId: record.id, scheduleVersion: record.scheduleVersion });
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (await findCheckResultByExecutionId(`scheduled:${queued.id}`)) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      expect(await findCheckResultByExecutionId(`scheduled:${queued.id}`)).toMatchObject({ source: "SCHEDULED", outcome: "DNS_FAILURE" });
      expect(execute).toHaveBeenCalledTimes(1);
      expect(admission.release).toHaveBeenCalledTimes(1);
    } finally {
      await worker.close(true); await queue.obliterate({ force: true }); await queue.close();
    }
  });

  it("runs the real Check Engine safely and persists its loopback SSRF rejection", async () => {
    const project = await prisma.project.create({ data: { name: `ssrf-${++number}` } });
    const record = await prisma.monitor.create({ data: { projectId: project.id, name: "Loopback", url: "http://127.0.0.1:9", method: "GET", intervalSeconds: 60, timeoutMs: 1_000, expectedStatus: 200, status: "ACTIVE" } });
    const admission = coordinator();
    await createScheduledProcessor(admission)(job(record.id, record.scheduleVersion, "ssrf"));
    expect(await findCheckResultByExecutionId("scheduled:ssrf")).toMatchObject({ source: "SCHEDULED", outcome: "DNS_FAILURE", errorCode: "DNS_FAILURE" });
    expect(admission.release).toHaveBeenCalledTimes(1);
  });

  it.skipIf(!redisUrl || !httpSuccessUrl)("runs one real successful HTTP check through BullMQ and persists the result", async () => {
    const project = await prisma.project.create({ data: { name: `httpbin-${++number}` } });
    const record = await prisma.monitor.create({ data: { projectId: project.id, name: "HTTP 200", url: httpSuccessUrl!, method: "GET", intervalSeconds: 60, timeoutMs: 10_000, expectedStatus: 200, status: "ACTIVE" } });
    const admission = coordinator(); const queueName = `scheduled-worker-http-${++number}`;
    const connection = { host: "127.0.0.1", port: Number(new URL(redisUrl!).port) };
    const queue = new Queue(queueName, { connection });
    const worker = new Worker(queueName, createScheduledProcessor(admission), { connection });
    try {
      const queued = await queue.add("scheduled-monitor:execute", { monitorId: record.id, scheduleVersion: record.scheduleVersion });
      for (let attempt = 0; attempt < 120; attempt += 1) {
        const result = await findCheckResultByExecutionId(`scheduled:${queued.id}`);
        if (result) { expect(result).toMatchObject({ source: "SCHEDULED", outcome: "SUCCESS", statusCode: 200 }); expect(result.latencyMs).toBeGreaterThanOrEqual(0); return; }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error("Scheduled HTTP result was not persisted");
    } finally { await worker.close(true); await queue.obliterate({ force: true }); await queue.close(); }
  });
});
