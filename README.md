# API Watchdog

> A security-first API monitoring application for teams that need a clear view of endpoint health, performance, and recent failures.

![API Watchdog dashboard](docs/screenshots/dashboard-demo.png)

API Watchdog combines a Next.js control plane with reliable scheduled execution, a hardened native HTTP Check Engine, and persisted monitoring history. It is designed to make the status of an API estate understandable at a glance while keeping request execution deliberately constrained.

> **Screenshots use simulated demo data.** The demo seed uses reserved `.invalid` hosts, disables notifications, and never enables real monitoring traffic.

## Highlights

- Create, edit, pause, resume, and delete HTTP monitors.
- Run a monitor on demand with local duplicate prevention, cooldown feedback, and project concurrency control.
- Schedule active monitors through BullMQ; paused monitors are never scheduled.
- Persist manual and scheduled check results for monitor history, current status, uptime, latency, and dashboard analytics.
- Show a compact operations dashboard with seven-day availability and latency trends.
- Notify by email on failure and recovery, with transition de-duplication and per-monitor opt-out.
- Isolate projects by authenticated owner and expose a production-ready Docker deployment path.

## Screenshots

### Monitoring dashboard

The dashboard shows only recorded data: current monitor status, rolling uptime, response time, and seven-day trend buckets.

![Dashboard with simulated monitoring data](docs/screenshots/dashboard-demo.png)

### Responsive dashboard

The same live telemetry layout remains usable on a mobile viewport.

![Mobile monitoring dashboard](docs/screenshots/dashboard-mobile-demo.png)

### Monitor inventory

The monitor inventory presents endpoint configuration, operational health, schedule state, cadence, and latest latency in a compact table.

![Monitor inventory](docs/screenshots/monitors-demo.png)

## Architecture

```mermaid
flowchart LR
  Browser[Browser / Next.js UI] --> Routes[Next.js Route Handlers]
  Routes --> Auth[Auth.js sessions]
  Routes --> Prisma[Prisma repositories]
  Prisma --> Postgres[(PostgreSQL)]

  Scheduler[Scheduler] --> Queue[(Redis + BullMQ)]
  Queue --> Worker[Monitor Worker]
  Worker --> Coordinator[Shared Redis execution coordinator]
  Routes --> Coordinator
  Coordinator --> Engine[HTTP Check Engine]
  Worker --> Engine
  Engine --> Postgres
  Worker --> Alerts[SMTP alert delivery]
```

### Scheduled execution flow

```mermaid
sequenceDiagram
  participant S as Scheduler
  participant Q as BullMQ / Redis
  participant W as Worker
  participant E as HTTP Check Engine
  participant DB as PostgreSQL

  S->>Q: register/reconcile active monitor schedule
  Q->>W: deliver scheduled job (at-least-once)
  W->>DB: revalidate monitor status and scheduleVersion
  W->>E: execute only after shared Redis coordination
  E-->>W: typed, redacted CheckResult
  W->>DB: persist result and update monitoring analytics
```

## Technology stack

| Area | Technology |
| --- | --- |
| Web application | Next.js 16, React 19, TypeScript, Tailwind CSS |
| Data | PostgreSQL 17, Prisma |
| Scheduling and work | Redis 7, BullMQ |
| Request execution | Native Node.js `http` / `https` transport |
| Authentication | Auth.js credentials flow, bcryptjs |
| Notifications | SMTP via Nodemailer (Mailpit locally) |
| Testing | Vitest, Playwright, integration tests with isolated services |
| Delivery | Docker Compose, GitHub pull requests |

## Security and reliability decisions

- **SSRF-safe checks:** DNS A/AAAA responses are validated, unsafe destinations fail closed, connections are pinned to a validated IP, and the connected peer is verified.
- **TLS correctness:** HTTPS retains the original hostname for `Host`, SNI, and certificate validation. Production uses Node.js normal CA trust; test CAs are test-harness-only.
- **Bounded execution:** DNS and transport share a total deadline, redirects are terminal, and response bodies have an incremental 1 MiB safety limit.
- **Safe public results:** check outcomes are typed and redacted; URLs, credentials, response bodies, stack traces, and internal network details are not returned to the UI.
- **Shared coordination:** manual and scheduled runs use Redis leases, ownership tokens, cooldowns, and project capacity limits. Coordination uncertainty fails closed.
- **At-least-once jobs:** BullMQ delivery is treated as at-least-once. `scheduleVersion` prevents stale jobs from executing after monitor configuration changes.
- **Data isolation:** authenticated owner checks scope projects, monitors, history, and dashboard data.

## Run with Docker

### Prerequisites

- Docker Desktop (macOS/Windows) or Docker Engine with the Compose plugin (Linux)
- Node.js 24+ and Corepack-enabled pnpm 11+ for local development and tests

### Development stack

```sh
cp .env.example .env
corepack enable
pnpm install

docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Mailpit is available at [http://localhost:8025](http://localhost:8025), and the health endpoint is [http://localhost:3000/api/health](http://localhost:3000/api/health).

To apply the versioned schema after PostgreSQL is ready:

```sh
docker compose exec app pnpm --filter @api-watchdog/database generate
docker compose exec app pnpm --filter @api-watchdog/database exec prisma migrate deploy --schema prisma/schema.prisma
```

### Production-like local stack

Create an ignored `.env.production` from `.env.example`, then set strong, unique secrets and infrastructure values. Never commit this file.

```sh
docker compose --env-file .env.production -f docker-compose.production.yml up -d --build
```

The production Compose app applies versioned migrations before start. Scheduler and worker execution require `SCHEDULED_MONITOR_EXECUTION_ENABLED=true` and a working PostgreSQL/Redis configuration. Back up PostgreSQL and Redis volumes before upgrades.

## Testing

```sh
# Unit tests
pnpm test

# HTTP/HTTPS transport integration tests
pnpm test:http-transport

# Database-backed integration tests
pnpm test:integration

# Browser tests
pnpm test:e2e
```

The test suite uses local, isolated fixtures. Transport tests do not use real DNS or external endpoints. Browser screenshots in this README were captured with Playwright against the local application and simulated data.

## Engineering workflow

API Watchdog was built with two complementary practices:

- **Spec-Driven Development (SDD):** OpenSpec and Engram artifacts were used for proposal, specification, design, task decomposition, implementation progress, verification, and archive traceability on major initiatives.
- **Test-Driven Development (TDD):** security-sensitive transport, Redis coordination, scheduler/worker behavior, and route handling were developed and verified through focused RED → GREEN cycles where applicable.

### AI-assisted development

The project used AI-assisted engineering tools for code exploration, implementation support, test design, documentation, and review workflows. Technical decisions remain captured in versioned code, tests, pull requests, and SDD artifacts; automated assistance does not replace explicit security checks or runtime verification.

## Scope

API Watchdog currently focuses on HTTP API availability and performance. Billing, subscriptions, additional protocols, and advanced alerting integrations are intentionally outside the MVP scope.

---

Built for clear, safe API observability.
