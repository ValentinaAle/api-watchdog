import { Prisma, type CheckResult } from "@prisma/client";
import { prisma } from "./index.ts";

export type CheckResultSource = "MANUAL" | "SCHEDULED";
export type CheckResultOutcome = "SUCCESS" | "UNEXPECTED_STATUS" | "DNS_FAILURE" | "CONNECTION_FAILURE" | "TLS_OR_PROTOCOL_FAILURE" | "TIMEOUT" | "RESPONSE_LIMIT";
export type CheckResultInput = Readonly<{
  monitorId: string; executionId: string; source: CheckResultSource; outcome: CheckResultOutcome;
  statusCode?: number | null; latencyMs: number; errorCode?: string | null; startedAt: Date; finishedAt: Date;
}>;
export type PersistCheckResult =
  | Readonly<{ kind: "created"; result: CheckResult }>
  | Readonly<{ kind: "existing"; result: CheckResult }>
  | Readonly<{ kind: "conflict" }>
  | Readonly<{ kind: "identity_conflict" }>
  | Readonly<{ kind: "monitor_missing" }>;
export type CleanupClock = Readonly<{ now(): Date }>;
export const CHECK_RESULT_RETENTION_DAYS = 30;
const defaultBatchSize = 1_000;
const defaultMaxBatches = 10;
const defaultMaxDurationMs = 30_000;

function sameExecution(existing: CheckResult, input: CheckResultInput): boolean {
  return existing.monitorId === input.monitorId && existing.source === input.source && existing.outcome === input.outcome
    && existing.statusCode === (input.statusCode ?? null) && existing.latencyMs === input.latencyMs
    && existing.errorCode === (input.errorCode ?? null) && existing.startedAt.getTime() === input.startedAt.getTime()
    && existing.finishedAt.getTime() === input.finishedAt.getTime();
}

export function findCheckResultByExecutionId(executionId: string): Promise<CheckResult | null> {
  return prisma.checkResult.findUnique({ where: { executionId } });
}

export async function persistCheckResult(input: CheckResultInput): Promise<PersistCheckResult> {
  try {
    const result = await prisma.checkResult.create({
      data: {
        monitorId: input.monitorId,
        executionId: input.executionId,
        source: input.source,
        outcome: input.outcome,
        statusCode: input.statusCode ?? null,
        latencyMs: input.latencyMs,
        errorCode: input.errorCode ?? null,
        startedAt: input.startedAt,
        finishedAt: input.finishedAt,
      },
    });
    return { kind: "created", result };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") return { kind: "monitor_missing" };
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    const existing = await findCheckResultByExecutionId(input.executionId);
    if (!existing) throw error;
    if (existing.monitorId !== input.monitorId) return { kind: "identity_conflict" };
    return sameExecution(existing, input) ? { kind: "existing", result: existing } : { kind: "conflict" };
  }
}

export async function cleanupExpiredCheckResults(options: Readonly<{
  now?: () => Date; batchSize?: number; maxBatches?: number; maxDurationMs?: number;
}> = {}): Promise<Readonly<{ deleted: number; batches: number }>> {
  const now = options.now ?? (() => new Date());
  const batchSize = Math.min(options.batchSize ?? defaultBatchSize, defaultBatchSize);
  const maxBatches = Math.min(options.maxBatches ?? defaultMaxBatches, defaultMaxBatches);
  const maxDurationMs = Math.min(options.maxDurationMs ?? defaultMaxDurationMs, defaultMaxDurationMs);
  const startedAt = Date.now();
  const cutoff = new Date(now().getTime() - CHECK_RESULT_RETENTION_DAYS * 24 * 60 * 60 * 1_000);
  let deleted = 0;
  let batches = 0;
  while (batches < maxBatches && Date.now() - startedAt < maxDurationMs) {
    const candidates = await prisma.checkResult.findMany({ where: { finishedAt: { lt: cutoff } }, orderBy: [{ finishedAt: "asc" }, { id: "asc" }], take: batchSize, select: { id: true } });
    if (!candidates.length) break;
    const result = await prisma.checkResult.deleteMany({ where: { id: { in: candidates.map(({ id }) => id) }, finishedAt: { lt: cutoff } } });
    deleted += result.count;
    batches += 1;
  }
  return { deleted, batches };
}
