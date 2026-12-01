import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../../packages/database/src/index.ts";
import { getMonitorHistory, getProjectDashboard } from "../../packages/database/src/analytics.ts";

const databaseUrl = process.env.DATABASE_URL_TEST;
const describeDatabase = databaseUrl ? describe : describe.skip;

describeDatabase("monitor analytics", () => {
  beforeEach(async () => { await prisma.checkResult.deleteMany(); await prisma.monitor.deleteMany(); await prisma.project.deleteMany(); });
  afterAll(async () => { await prisma.$disconnect(); });
  async function createTestMonitor(projectName: string) {
    const project = await prisma.project.create({ data: { name: projectName } });
    const monitor = await prisma.monitor.create({ data: { projectId: project.id, name: "API", url: "https://monitor.test", method: "GET", intervalSeconds: 60, timeoutMs: 1_000, expectedStatus: 200, status: "ACTIVE" } });
    return { project, monitor };
  }
  it("keeps no-result uptime empty instead of treating it as 100 percent", async () => {
    const { project, monitor } = await createTestMonitor("empty");
    const history = await getMonitorHistory(project.id, monitor.id);
    const dashboard = await getProjectDashboard(project.id);
    expect(history).toMatchObject({ current: null, lastCheckedAt: null, uptime24h: { total: 0, percent: null }, uptime7d: { total: 0, percent: null }, averageLatencyMs: null });
    expect(dashboard).toMatchObject({ monitorCount: 1, uptime24h: { total: 0, percent: null }, uptime7d: { total: 0, percent: null } });
  });
  it("isolates result history by project and computes uptime/latency from persisted results", async () => {
    const first = await createTestMonitor("first"); const second = await createTestMonitor("second"); const now = new Date();
    await prisma.checkResult.createMany({ data: [
      { monitorId: first.monitor.id, executionId: "first-success", source: "SCHEDULED", outcome: "SUCCESS", statusCode: 200, latencyMs: 100, startedAt: now, finishedAt: now },
      { monitorId: first.monitor.id, executionId: "first-timeout", source: "MANUAL", outcome: "TIMEOUT", statusCode: null, latencyMs: 300, startedAt: now, finishedAt: new Date(now.getTime() + 1) },
      { monitorId: second.monitor.id, executionId: "second-success", source: "SCHEDULED", outcome: "SUCCESS", statusCode: 200, latencyMs: 10, startedAt: now, finishedAt: now },
    ] });
    const history = await getMonitorHistory(first.project.id, first.monitor.id, new Date(now.getTime() + 2));
    const dashboard = await getProjectDashboard(first.project.id, new Date(now.getTime() + 2));
    expect(history).toMatchObject({ uptime24h: { total: 2, successful: 1, percent: 50 }, averageLatencyMs: 200 });
    expect(history?.results).toHaveLength(2);
    expect(dashboard).toMatchObject({ monitorCount: 1, uptime7d: { total: 2, successful: 1, percent: 50 }, averageLatencyMs: 200 });
  });
});
