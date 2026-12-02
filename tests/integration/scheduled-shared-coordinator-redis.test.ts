import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createSharedCheckCoordinator, createRedisConnection } from "../../packages/queue/src/index.ts";

const redisUrl = process.env.SCHEDULED_TEST_REDIS_URL;
const describeRedis = redisUrl ? describe : describe.skip;
let redis: ReturnType<typeof createRedisConnection>;
let coordinator: ReturnType<typeof createSharedCheckCoordinator>;
let sequence = 0;
const id = (name: string) => `scheduled-mvp-${name}-${++sequence}`;

describeRedis("scheduled shared coordinator (real Redis/Lua)", () => {
  beforeAll(async () => {
    redis = createRedisConnection(redisUrl!);
    await redis.ping();
    coordinator = createSharedCheckCoordinator(redis, () => `token-${++sequence}`);
  });
  beforeEach(async () => { await redis.flushdb(); });
  afterAll(async () => { await redis.quit(); });

  it("atomically excludes a concurrent manual and scheduled run of one monitor", async () => {
    const project = id("project"); const monitor = id("monitor");
    const [manual, scheduled] = await Promise.all([
      coordinator.acquire(project, monitor, "MANUAL"),
      coordinator.acquire(project, monitor, "SCHEDULED"),
    ]);
    expect([manual.kind, scheduled.kind].filter((kind) => kind === "admitted")).toHaveLength(1);
    const admitted = manual.kind === "admitted" ? manual : scheduled;
    const source = manual.kind === "admitted" ? "MANUAL" : "SCHEDULED";
    await coordinator.release(project, monitor, source, admitted.ownerToken);
  });

  it("keeps a lease when a stale owner attempts release", async () => {
    const project = id("project"); const monitor = id("monitor");
    const admission = await coordinator.acquire(project, monitor, "SCHEDULED");
    expect(admission.kind).toBe("admitted");
    if (admission.kind !== "admitted") return;
    await coordinator.release(project, monitor, "SCHEDULED", "stale-owner");
    expect((await coordinator.acquire(project, monitor, "SCHEDULED")).kind).toBe("in_progress");
    await coordinator.release(project, monitor, "SCHEDULED", admission.ownerToken);
  });

  it("enforces project capacity and cleans it through owner releases", async () => {
    const project = id("project");
    const monitors = [id("monitor-0"), id("monitor-1"), id("monitor-2")];
    const admissions = await Promise.all(monitors.map((monitor) => coordinator.acquire(project, monitor, "SCHEDULED")));
    expect(admissions.every((admission) => admission.kind === "admitted")).toBe(true);
    expect((await coordinator.acquire(project, id("fourth"), "SCHEDULED")).kind).toBe("project_capacity");
    await Promise.all(admissions.map((admission, n) => admission.kind === "admitted" ? coordinator.release(project, monitors[n]!, "SCHEDULED", admission.ownerToken) : undefined));
  });

  it("rejects an expired Redis-side admission before any lease mutation", async () => {
    const project = id("project"); const monitor = id("monitor");
    expect((await coordinator.acquire(project, monitor, "SCHEDULED", 0)).kind).toBe("unavailable");
    expect((await coordinator.acquire(project, monitor, "SCHEDULED")).kind).toBe("admitted");
  });

  it("returns the Redis TTL for a manual cooldown after its lease is released", async () => {
    const project = id("project"); const monitor = id("monitor");
    const admission = await coordinator.acquire(project, monitor, "MANUAL");
    if (admission.kind !== "admitted") throw new Error("expected manual admission");
    await coordinator.release(project, monitor, "MANUAL", admission.ownerToken);

    const cooldown = await coordinator.acquire(project, monitor, "MANUAL");
    expect(cooldown.kind).toBe("cooldown");
    if (cooldown.kind !== "cooldown") return;
    expect(cooldown.cooldownRemainingMs).toBeGreaterThan(0);
    expect(cooldown.cooldownRemainingMs).toBeLessThanOrEqual(30_000);
  });
});
