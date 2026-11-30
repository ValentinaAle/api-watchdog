import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../packages/database/src/index.ts";
import { cleanupExpiredCheckResults, findCheckResultByExecutionId, persistCheckResult } from "../../packages/database/src/check-results.ts";

const projects: string[] = [];
const now = new Date("2026-11-29T12:00:00.000Z");

async function monitor(name = "monitor") {
  const project = await prisma.project.create({ data: { name: `${name}-${crypto.randomUUID()}` } });
  projects.push(project.id);
  return prisma.monitor.create({ data: { projectId: project.id, name, url: "https://example.com/health", method: "GET", intervalSeconds: 60, timeoutMs: 5_000, expectedStatus: 200, status: "ACTIVE" } });
}

function input(monitorId: string, executionId = crypto.randomUUID(), overrides = {}) {
  return { monitorId, executionId, source: "MANUAL" as const, outcome: "SUCCESS" as const, statusCode: 200, latencyMs: 42, errorCode: null, startedAt: new Date(now.getTime() - 42), finishedAt: now, ...overrides };
}

async function clean() {
  const ids = projects.splice(0);
  if (!ids.length) return;
  await prisma.monitor.deleteMany({ where: { projectId: { in: ids } } });
  await prisma.project.deleteMany({ where: { id: { in: ids } } });
}

describe("CheckResult repository", () => {
  beforeAll(async () => { if (!process.env.DATABASE_URL_TEST) throw new Error("DATABASE_URL_TEST is required"); await prisma.$connect(); });
  beforeEach(clean);
  afterAll(async () => { await clean().catch(() => undefined); await prisma.$disconnect(); });

  it.each(["MANUAL", "SCHEDULED"] as const)("persists a redacted %s result", async (source) => {
    const owner = await monitor(source);
    const saved = await persistCheckResult(input(owner.id, crypto.randomUUID(), { source, statusCode: null, outcome: "DNS_FAILURE", errorCode: "DNS_FAILURE" }));
    expect(saved).toMatchObject({ kind: "created", result: { monitorId: owner.id, source, outcome: "DNS_FAILURE", statusCode: null, errorCode: "DNS_FAILURE" } });
    expect(JSON.stringify(saved)).not.toContain("example.com");
  });

  it("finds a result by execution identity", async () => {
    const owner = await monitor(); const value = input(owner.id, "find-execution");
    await persistCheckResult(value);
    await expect(findCheckResultByExecutionId(value.executionId)).resolves.toMatchObject({ monitorId: owner.id });
  });

  it("is idempotent sequentially without overwriting the original", async () => {
    const owner = await monitor(); const value = input(owner.id, "same-execution");
    await persistCheckResult(value);
    const duplicate = await persistCheckResult({ ...value, latencyMs: 99 });
    expect(duplicate).toMatchObject({ kind: "conflict" });
    await expect(findCheckResultByExecutionId(value.executionId)).resolves.toMatchObject({ latencyMs: 42 });
  });

  it("allows concurrent equivalent deliveries to create only one row", async () => {
    const owner = await monitor(); const value = input(owner.id, "concurrent-execution");
    const results = await Promise.all(Array.from({ length: 6 }, () => persistCheckResult(value)));
    expect(results.filter((result) => result.kind === "created")).toHaveLength(1);
    await expect(prisma.checkResult.count({ where: { executionId: value.executionId } })).resolves.toBe(1);
  });

  it("does not return a result from another monitor for a conflicting identity", async () => {
    const first = await monitor("first"); const second = await monitor("second"); const value = input(first.id, "cross-monitor");
    await persistCheckResult(value);
    await expect(persistCheckResult(input(second.id, value.executionId))).resolves.toMatchObject({ kind: "identity_conflict" });
  });

  it("reports a deleted or absent monitor without creating an orphan", async () => {
    const owner = await monitor(); await prisma.monitor.delete({ where: { id: owner.id } });
    const value = input(owner.id, "deleted-monitor");
    await expect(persistCheckResult(value)).resolves.toMatchObject({ kind: "monitor_missing" });
    await expect(prisma.checkResult.count({ where: { executionId: value.executionId } })).resolves.toBe(0);
  });

  it("leaves no orphan when deletion races persistence", async () => {
    const owner = await monitor();
    const value = input(owner.id, "delete-race");
    await Promise.all([
      persistCheckResult(value),
      prisma.monitor.delete({ where: { id: owner.id } }),
    ]).catch(() => undefined);
    await expect(prisma.checkResult.count({ where: { monitorId: owner.id } })).resolves.toBe(0);
  });

  it("keeps exactly-30-day-old and recent results while deleting expired rows in batches", async () => {
    const owner = await monitor(); const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    await prisma.checkResult.createMany({ data: [
      input(owner.id, "expired-a", { finishedAt: new Date(cutoff.getTime() - 2), startedAt: new Date(cutoff.getTime() - 3) }),
      input(owner.id, "expired-b", { finishedAt: new Date(cutoff.getTime() - 1), startedAt: new Date(cutoff.getTime() - 2) }),
      input(owner.id, "exact-boundary", { finishedAt: cutoff, startedAt: new Date(cutoff.getTime() - 1) }),
      input(owner.id, "recent", { finishedAt: now, startedAt: new Date(now.getTime() - 1) }),
    ] });
    await expect(cleanupExpiredCheckResults({ now: () => now, batchSize: 1, maxBatches: 10 })).resolves.toMatchObject({ deleted: 2, batches: 2 });
    await expect(prisma.checkResult.findMany({ orderBy: { executionId: "asc" } })).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({ executionId: "exact-boundary" }), expect.objectContaining({ executionId: "recent" }),
    ]));
  });

  it("bounds concurrent cleanup and preserves monitors", async () => {
    const owner = await monitor(); const old = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
    await prisma.checkResult.createMany({ data: Array.from({ length: 4 }, (_, index) => input(owner.id, `old-${index}`, { finishedAt: old, startedAt: old })) });
    await Promise.all([cleanupExpiredCheckResults({ now: () => now, batchSize: 2, maxBatches: 1 }), cleanupExpiredCheckResults({ now: () => now, batchSize: 2, maxBatches: 1 })]);
    await expect(prisma.checkResult.count({ where: { monitorId: owner.id } })).resolves.toBeLessThanOrEqual(2);
    await cleanupExpiredCheckResults({ now: () => now, batchSize: 2, maxBatches: 10 });
    await expect(prisma.checkResult.count({ where: { monitorId: owner.id } })).resolves.toBe(0);
    await expect(prisma.monitor.findUnique({ where: { id: owner.id } })).resolves.not.toBeNull();
  });
});
