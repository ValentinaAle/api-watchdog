import type { CheckOutcome, CheckResult, MonitorStatus } from "@prisma/client";
import { prisma } from "./index.ts";

export type PublicCheckResult = Readonly<{ id: string; source: "manual" | "scheduled"; outcome: Lowercase<CheckOutcome>; statusCode: number | null; latencyMs: number; finishedAt: Date }>;
export type Uptime = Readonly<{ total: number; successful: number; percent: number | null }>;
export type MonitorHistory = Readonly<{
  monitorId: string; current: PublicCheckResult | null; lastCheckedAt: Date | null; uptime24h: Uptime; uptime7d: Uptime; averageLatencyMs: number | null; results: PublicCheckResult[];
}>;
export type ProjectDashboard = Readonly<{
  monitorCount: number; activeCount: number; pausedCount: number; current: Array<Readonly<{ monitorId: string; name: string; status: MonitorStatus; result: PublicCheckResult | null }>>; uptime24h: Uptime; uptime7d: Uptime; averageLatencyMs: number | null;
}>;

const resultLimit = 1_000;
const asPublic = (result: CheckResult): PublicCheckResult => ({ id: result.id, source: result.source.toLowerCase() as "manual" | "scheduled", outcome: result.outcome.toLowerCase() as Lowercase<CheckOutcome>, statusCode: result.statusCode, latencyMs: result.latencyMs, finishedAt: result.finishedAt });
const uptime = (results: CheckResult[]): Uptime => {
  const successful = results.filter((result) => result.outcome === "SUCCESS").length;
  return { total: results.length, successful, percent: results.length ? Math.round((successful / results.length) * 10_000) / 100 : null };
};
const average = (results: CheckResult[]) => results.length ? Math.round(results.reduce((sum, result) => sum + result.latencyMs, 0) / results.length) : null;

export async function getMonitorHistory(projectId: string, monitorId: string, now = new Date()): Promise<MonitorHistory | null> {
  const monitor = await prisma.monitor.findFirst({ where: { id: monitorId, projectId }, select: { id: true } });
  if (!monitor) return null;
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1_000);
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
  const results = await prisma.checkResult.findMany({ where: { monitorId, finishedAt: { gte: since7d } }, orderBy: [{ finishedAt: "desc" }, { id: "desc" }], take: resultLimit });
  const latest = results[0] ?? await prisma.checkResult.findFirst({ where: { monitorId }, orderBy: [{ finishedAt: "desc" }, { id: "desc" }] });
  const window24h = results.filter((result) => result.finishedAt >= since24h);
  return { monitorId, current: latest ? asPublic(latest) : null, lastCheckedAt: latest?.finishedAt ?? null, uptime24h: uptime(window24h), uptime7d: uptime(results), averageLatencyMs: average(results), results: results.map(asPublic) };
}

export async function getProjectDashboard(projectId: string, now = new Date()): Promise<ProjectDashboard | null> {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) return null;
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1_000);
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
  const [monitors, results] = await Promise.all([
    prisma.monitor.findMany({ where: { projectId }, select: { id: true, name: true, status: true, checkResults: { orderBy: [{ finishedAt: "desc" }, { id: "desc" }], take: 1 } } }),
    prisma.checkResult.findMany({ where: { monitor: { projectId }, finishedAt: { gte: since7d } }, orderBy: [{ finishedAt: "desc" }, { id: "desc" }], take: resultLimit }),
  ]);
  const current = monitors.map((monitor) => ({ monitorId: monitor.id, name: monitor.name, status: monitor.status, result: monitor.checkResults[0] ? asPublic(monitor.checkResults[0]) : null }));
  const results24h = results.filter((result) => result.finishedAt >= since24h);
  return { monitorCount: monitors.length, activeCount: monitors.filter((monitor) => monitor.status === "ACTIVE").length, pausedCount: monitors.filter((monitor) => monitor.status === "PAUSED").length, current, uptime24h: uptime(results24h), uptime7d: uptime(results), averageLatencyMs: average(results) };
}
