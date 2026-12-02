import type { CheckOutcome } from "@prisma/client";
import { prisma } from "./index.ts";

export type AlertTransition = Readonly<{ kind: "down" | "recovered"; email: string; monitorName: string } | { kind: "none" }>;

export async function claimAlertTransition(monitorId: string, outcome: CheckOutcome): Promise<AlertTransition> {
  const failed = outcome !== "SUCCESS";
  return prisma.$transaction(async (tx) => {
    const monitor = await tx.monitor.findUnique({ where: { id: monitorId }, include: { project: { include: { owner: true } } } });
    if (!monitor) return { kind: "none" };
    const previous = monitor.lastAlertWasFailure;
    await tx.monitor.update({ where: { id: monitor.id }, data: { lastAlertWasFailure: failed } });
    if (!monitor.notificationsEnabled || !monitor.project.owner?.email) return { kind: "none" };
    if (failed && previous !== true) return { kind: "down", email: monitor.project.owner.email, monitorName: monitor.name };
    if (!failed && previous === true) return { kind: "recovered", email: monitor.project.owner.email, monitorName: monitor.name };
    return { kind: "none" };
  });
}
