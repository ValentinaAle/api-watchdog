import { prisma } from "@api-watchdog/database";
import bcrypt from "bcryptjs";

type CheckOutcome = "SUCCESS" | "UNEXPECTED_STATUS" | "TIMEOUT";
type MonitorStatus = "ACTIVE" | "PAUSED";

const demoEmail = "demo@apiwatchdog.local";
const projectName = "Production API Monitoring — Simulated Demo";
const previousProjectName = "Production API Monitoring — Demo Data";
const password = "DemoWatchdog2026!";
const hourMs = 60 * 60 * 1_000;

type DemoMonitor = Readonly<{ name: string; slug: string; status: MonitorStatus; failures: readonly { index: number; outcome: CheckOutcome; statusCode?: number }[] }>;

const monitors: readonly DemoMonitor[] = [
  { name: "Authentication API", slug: "authentication", status: "ACTIVE", failures: [] },
  { name: "Payments Gateway", slug: "payments", status: "ACTIVE", failures: [{ index: 31, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 94, outcome: "TIMEOUT" }, { index: 130, outcome: "UNEXPECTED_STATUS", statusCode: 500 }] },
  { name: "User Management API", slug: "users", status: "ACTIVE", failures: [{ index: 18, outcome: "TIMEOUT" }, { index: 71, outcome: "UNEXPECTED_STATUS", statusCode: 500 }, { index: 119, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 150, outcome: "TIMEOUT" }] },
  { name: "Product Catalog API", slug: "catalog", status: "ACTIVE", failures: [] },
  { name: "Order Processing API", slug: "orders", status: "ACTIVE", failures: [{ index: 24, outcome: "UNEXPECTED_STATUS", statusCode: 500 }, { index: 58, outcome: "TIMEOUT" }, { index: 88, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 122, outcome: "UNEXPECTED_STATUS", statusCode: 500 }, { index: 149, outcome: "TIMEOUT" }] },
  { name: "Notification Service", slug: "notifications", status: "ACTIVE", failures: [{ index: 13, outcome: "TIMEOUT" }, { index: 43, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 79, outcome: "UNEXPECTED_STATUS", statusCode: 500 }, { index: 112, outcome: "TIMEOUT" }, { index: 141, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 155, outcome: "TIMEOUT" }, { index: 168, outcome: "UNEXPECTED_STATUS", statusCode: 503 }] },
  { name: "Analytics API", slug: "analytics", status: "ACTIVE", failures: [{ index: 37, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 104, outcome: "TIMEOUT" }, { index: 139, outcome: "UNEXPECTED_STATUS", statusCode: 500 }] },
  { name: "External Integration API", slug: "external-integration", status: "PAUSED", failures: [{ index: 21, outcome: "UNEXPECTED_STATUS", statusCode: 500 }, { index: 46, outcome: "TIMEOUT" }, { index: 73, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 96, outcome: "UNEXPECTED_STATUS", statusCode: 500 }, { index: 121, outcome: "TIMEOUT" }, { index: 143, outcome: "UNEXPECTED_STATUS", statusCode: 503 }, { index: 155, outcome: "TIMEOUT" }] },
];

function latency(index: number, monitorIndex: number) { return 80 + ((index * 97 + monitorIndex * 131) % 771); }

async function seed() {
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.upsert({ where: { email: demoEmail }, update: { passwordHash }, create: { email: demoEmail, passwordHash } });
  const existing = await prisma.project.findFirst({ where: { ownerId: user.id, name: { in: [projectName, previousProjectName] } } });
  const project = existing ? await prisma.project.update({ where: { id: existing.id }, data: { name: projectName } }) : await prisma.project.create({ data: { ownerId: user.id, name: projectName } });
  await prisma.$transaction(async (tx) => {
    const previous = await tx.monitor.findMany({ where: { projectId: project.id, name: { in: monitors.map((monitor) => monitor.name) } }, select: { id: true } });
    if (previous.length) {
      const ids = previous.map(({ id }) => id);
      await tx.checkResult.deleteMany({ where: { monitorId: { in: ids } } });
      await tx.monitor.deleteMany({ where: { id: { in: ids } } });
    }
    const now = new Date();
    for (const [monitorIndex, definition] of monitors.entries()) {
      const monitor = await tx.monitor.create({ data: {
        projectId: project.id, name: definition.name,
        // Reserved .invalid hosts make accidental execution fail before any external request.
        url: `https://${definition.slug}.demo.apiwatchdog.invalid/health`, method: "GET", intervalSeconds: 86_400, timeoutMs: 10_000, expectedStatus: 200,
        status: definition.status, notificationsEnabled: false, lastAlertWasFailure: false,
      } });
      await tx.checkResult.createMany({ data: Array.from({ length: 169 }, (_, index) => {
        const failure = definition.failures.find((entry) => entry.index === index);
        const finishedAt = new Date(now.getTime() - ((168 - index) * hourMs));
        const latencyMs = latency(index, monitorIndex);
        return { monitorId: monitor.id, executionId: `linkedin-demo:${definition.slug}:${index}`, source: index % 5 === 0 ? "MANUAL" : "SCHEDULED", outcome: failure?.outcome ?? "SUCCESS", statusCode: failure?.statusCode ?? (failure?.outcome === "TIMEOUT" ? null : 200), latencyMs, errorCode: failure?.outcome ?? null, startedAt: new Date(finishedAt.getTime() - latencyMs), finishedAt };
      }) });
    }
  });
  console.log(JSON.stringify({ email: demoEmail, password, projectId: project.id, dashboardUrl: `http://127.0.0.1:3000/projects/${project.id}`, monitorsUrl: `http://127.0.0.1:3000/projects/${project.id}/monitors` }));
}

seed().finally(() => prisma.$disconnect());
