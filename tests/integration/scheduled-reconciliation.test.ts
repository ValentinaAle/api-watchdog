import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../packages/database/src/index.ts";
import { createRedisConnection, createScheduledQueue } from "../../packages/queue/src/index.ts";
import { reconcile } from "../../workers/scheduler/src/index.ts";

const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.SCHEDULED_TEST_REDIS_URL;
const describeIntegration = databaseUrl && redisUrl ? describe : describe.skip;
let sequence = 0;

describeIntegration("scheduled reconciliation", () => {
  const connection = createRedisConnection(redisUrl!);
  const queue = createScheduledQueue(connection);
  beforeEach(async () => {
    await queue.queue.obliterate({ force: true });
    await prisma.checkResult.deleteMany(); await prisma.monitor.deleteMany(); await prisma.project.deleteMany();
  });
  afterAll(async () => { await queue.close(); await connection.quit(); await prisma.$disconnect(); });

  it("schedules only active monitors and removes a paused monitor's deterministic scheduler", async () => {
    const project = await prisma.project.create({ data: { name: `reconcile-${++sequence}` } });
    const active = await prisma.monitor.create({ data: { projectId: project.id, name: "active", url: "https://monitor.test", method: "GET", intervalSeconds: 60, timeoutMs: 1_000, expectedStatus: 200, status: "ACTIVE" } });
    const paused = await prisma.monitor.create({ data: { projectId: project.id, name: "paused", url: "https://monitor.test", method: "GET", intervalSeconds: 60, timeoutMs: 1_000, expectedStatus: 200, status: "PAUSED" } });
    await reconcile(queue);
    const first = await queue.queue.getJobSchedulers();
    expect(first.map((entry) => entry.key)).toContain(`scheduled-monitor:v1:${active.id}`);
    expect(first.map((entry) => entry.key)).not.toContain(`scheduled-monitor:v1:${paused.id}`);
    await prisma.monitor.update({ where: { id: active.id }, data: { status: "PAUSED", scheduleVersion: { increment: 1 } } });
    await reconcile(queue, active.id);
    expect((await queue.queue.getJobSchedulers()).map((entry) => entry.key)).not.toContain(`scheduled-monitor:v1:${active.id}`);
  });
});
