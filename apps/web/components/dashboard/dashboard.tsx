"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useProjectId } from "../projects/project-context";
import { formatLatency, operationalState, operationalTone, telemetryBuckets } from "../monitors/telemetry";
import { formatDate, monitorHistoryApiPath, projectDashboardApiPath, readApiError, type MonitorHistory, type ProjectDashboardData } from "../monitors/types";

const refreshMs = 30_000;
const percent = (value: number | null) => value === null ? "No data" : `${value.toFixed(1)}%`;

function DashboardCharts({ histories }: { histories: MonitorHistory[] }) {
  const buckets = useMemo(() => telemetryBuckets(histories), [histories]);
  const maxLatency = Math.max(...buckets.map((bucket) => bucket.averageLatencyMs ?? 0), 1);
  return <section className="dashboard__charts" aria-label="Seven-day observability trends">
    <article className="dashboard__card dashboard__chart-card">
      <div className="dashboard__card-heading"><div><h2>Availability</h2><p>Recorded check success rate · last 7 days</p></div><span className="dashboard__period">7 days</span></div>
      <div className="dashboard__bars" aria-label="Availability by recorded time period">
        {buckets.map((bucket, index) => <span key={index} className={`dashboard__bar dashboard__bar--availability ${bucket.successRate === null ? "is-empty" : bucket.successRate === 100 ? "is-good" : "is-warning"}`} style={{ height: `${bucket.successRate ?? 8}%` }} title={bucket.successRate === null ? "No recorded checks" : `${bucket.successRate}% availability across ${bucket.checks} checks`} />)}
      </div>
      <div className="dashboard__chart-scale"><span>7 days ago</span><span>Now</span></div>
    </article>
    <article className="dashboard__card dashboard__chart-card">
      <div className="dashboard__card-heading"><div><h2>Response time</h2><p>Average latency from recorded checks · last 7 days</p></div><span className="dashboard__period">ms</span></div>
      <div className="dashboard__bars" aria-label="Average response time by recorded time period">
        {buckets.map((bucket, index) => <span key={index} className={`dashboard__bar dashboard__bar--latency ${bucket.averageLatencyMs === null ? "is-empty" : ""}`} style={{ height: `${bucket.averageLatencyMs === null ? 8 : Math.max(12, (bucket.averageLatencyMs / maxLatency) * 100)}%` }} title={bucket.averageLatencyMs === null ? "No recorded checks" : `${bucket.averageLatencyMs} ms across ${bucket.checks} checks`} />)}
      </div>
      <div className="dashboard__chart-scale"><span>7 days ago</span><span>Now</span></div>
    </article>
  </section>;
}

export function Dashboard() {
  const projectId = useProjectId();
  const [data, setData] = useState<ProjectDashboardData | null>(null);
  const [histories, setHistories] = useState<Record<string, MonitorHistory>>({});
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const response = await fetch(projectDashboardApiPath(projectId), { cache: "no-store" });
      if (!response.ok) { setError((await readApiError(response))?.message ?? "Dashboard data is unavailable."); return; }
      const next = (await response.json() as { data: ProjectDashboardData }).data;
      setData(next); setError(null);
      const entries = await Promise.all(next.current.map(async (entry) => {
        try {
          const historyResponse = await fetch(monitorHistoryApiPath(projectId, entry.monitorId), { cache: "no-store" });
          if (!historyResponse.ok) return undefined;
          return await historyResponse.json() as { data: MonitorHistory };
        } catch { return undefined; }
      }));
      setHistories(Object.fromEntries(entries.filter((entry): entry is { data: MonitorHistory } => Boolean(entry)).map((entry) => [entry.data.monitorId, entry.data])));
    } catch { setError("Dashboard data is unavailable."); }
  }, [projectId]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), refreshMs); return () => clearInterval(timer); }, [load]);
  if (!projectId) return <section className="app-shell__empty-state"><h1>Dashboard</h1><p>No project context.</p></section>;
  const availableHistories = Object.values(histories);
  return <div className="dashboard" aria-labelledby="dashboard-title">
    <div className="dashboard__heading"><div><p className="dashboard__eyebrow">Monitoring overview</p><h1 id="dashboard-title">System health</h1></div><p className="dashboard__project">Live telemetry · refreshes every 30 seconds</p></div>
    {error ? <p role="alert" className="dashboard__notice">{error}</p> : null}
    {!data && !error ? <p role="status" className="dashboard__notice">Loading monitoring data…</p> : null}
    {data ? <>
      <section className="dashboard__metrics" aria-label="Project metrics">
        <article className="dashboard__card"><h2>Monitors</h2><p className="dashboard__unavailable">{data.monitorCount}</p><p>{data.activeCount} active · {data.pausedCount} paused</p></article>
        <article className="dashboard__card"><h2>Availability</h2><p className="dashboard__unavailable">{percent(data.uptime24h.percent)}</p><p>Last 24 hours · {data.uptime24h.total ? `${data.uptime24h.successful}/${data.uptime24h.total} successful` : "No checks yet"}</p></article>
        <article className="dashboard__card"><h2>Availability</h2><p className="dashboard__unavailable">{percent(data.uptime7d.percent)}</p><p>Last 7 days · {data.uptime7d.total ? `${data.uptime7d.successful}/${data.uptime7d.total} successful` : "No checks yet"}</p></article>
        <article className="dashboard__card"><h2>Response time</h2><p className="dashboard__unavailable">{data.averageLatencyMs === null ? "No data" : `${data.averageLatencyMs} ms`}</p><p>Average from recorded checks · last 7 days</p></article>
      </section>
      <DashboardCharts histories={availableHistories} />
      <section className="dashboard__card dashboard__table-card" aria-label="Monitor status table">
        <div className="dashboard__card-heading"><div><h2>Monitor status</h2><p>Latest recorded result and rolling uptime · last 7 days</p></div><span className="dashboard__period">{data.current.length} monitors</span></div>
        {data.current.length ? <div className="dashboard__table-wrap"><table className="observability-table"><thead><tr><th scope="col">Monitor</th><th scope="col">Status</th><th scope="col">Latency</th><th scope="col">Uptime</th><th scope="col">Last check</th></tr></thead><tbody>{data.current.map((entry) => {
          const history = histories[entry.monitorId]; const state = operationalState(entry.status, entry.result); const tone = operationalTone(state);
          return <tr key={entry.monitorId}><th scope="row">{entry.name}</th><td><span className={`observability-status observability-status--${tone}`}><span aria-hidden="true" />{state}</span></td><td>{formatLatency(entry.result?.latencyMs)}</td><td>{history ? percent(history.uptime7d.percent) : "—"}</td><td>{entry.result ? formatDate(entry.result.finishedAt) : "No checks yet"}</td></tr>;
        })}</tbody></table></div> : <p className="dashboard__empty-copy">No monitors yet.</p>}
      </section>
    </> : null}
  </div>;
}
