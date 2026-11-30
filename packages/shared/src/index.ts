export const QUEUE_NAME = "monitoring";
/** Control-plane queue is separate so its worker can never consume check jobs. */
export const SCHEDULER_CONTROL_QUEUE_NAME = "monitoring-scheduler";
export const FOUNDATION_PING_JOB = "foundation:ping";
export const SCHEDULED_CHECK_JOB = "scheduled-monitor:execute";
export const SCHEDULED_RECONCILE_JOB = "scheduled-monitor:reconcile";
export const CHECK_RESULT_CLEANUP_JOB = "scheduled-monitor:cleanup";

export type FoundationPingJob = { enqueuedAt: string };
export type ScheduledCheckJob = Readonly<{ monitorId: string; scheduleVersion: number }>;
export type ScheduledReconcileJob = Readonly<{ monitorId?: string }>;
export type CheckResultCleanupJob = Readonly<Record<never, never>>;

export function scheduledSchedulerId(monitorId: string): string {
  return `scheduled-monitor:v1:${monitorId}`;
}
