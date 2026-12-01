"use client";

import { useCallback, useEffect, useState } from "react";
import { useProjectId } from "../projects/project-context";
import { manualRunOutcomeMessage, projectDashboardApiPath, readApiError, type ProjectDashboardData } from "../monitors/types";

const refreshMs = 30_000;
const percent = (value: number | null) => value === null ? "No data" : `${value.toFixed(1)}%`;

export function Dashboard() {
  const projectId = useProjectId();
  const [data, setData] = useState<ProjectDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      const response = await fetch(projectDashboardApiPath(projectId), { cache: "no-store" });
      if (!response.ok) { setError((await readApiError(response))?.message ?? "Dashboard data is unavailable."); return; }
      setData((await response.json() as { data: ProjectDashboardData }).data); setError(null);
    } catch { setError("Dashboard data is unavailable."); }
  }, [projectId]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), refreshMs); return () => clearInterval(timer); }, [load]);
  if (!projectId) return <section className="app-shell__empty-state"><h1>Dashboard</h1><p>No project context.</p></section>;
  return <div className="dashboard" aria-labelledby="dashboard-title">
    <div className="dashboard__heading"><div><p className="dashboard__eyebrow">Project dashboard</p><h1 id="dashboard-title">Dashboard</h1></div><p className="dashboard__project">Live data refreshes every 30 seconds</p></div>
    {error ? <p role="alert" className="dashboard__notice">{error}</p> : null}
    {!data && !error ? <p role="status" className="dashboard__notice">Loading monitoring data…</p> : null}
    {data ? <>
      <section className="dashboard__metrics" aria-label="Project metrics">
        <article className="dashboard__card"><h2>Monitors</h2><p className="dashboard__unavailable">{data.monitorCount}</p><p>{data.activeCount} active · {data.pausedCount} paused</p></article>
        <article className="dashboard__card"><h2>Uptime</h2><p className="dashboard__unavailable">{percent(data.uptime24h.percent)}</p><p>{data.uptime24h.total ? `${data.uptime24h.successful}/${data.uptime24h.total} successful` : "No checks yet"}</p></article>
        <article className="dashboard__card"><h2>7-day uptime</h2><p className="dashboard__unavailable">{percent(data.uptime7d.percent)}</p><p>{data.uptime7d.total ? `${data.uptime7d.successful}/${data.uptime7d.total} successful` : "No checks yet"}</p></article>
        <article className="dashboard__card"><h2>Average response</h2><p className="dashboard__unavailable">{data.averageLatencyMs === null ? "No data" : `${data.averageLatencyMs} ms`}</p><p>Last 7 days</p></article>
      </section>
      <section className="dashboard__sections" aria-label="Current monitor status"><article className="dashboard__card"><h2>Current monitor status</h2>{data.current.length ? <ul className="space-y-3">{data.current.map((entry) => <li key={entry.monitorId} className="flex items-center justify-between gap-3"><span className="truncate text-slate-100">{entry.name}</span><span className={entry.result?.outcome === "success" ? "text-emerald-300" : entry.result ? "text-amber-200" : "text-slate-400"}>{entry.result ? manualRunOutcomeMessage(entry.result.outcome) : "No checks yet"}</span></li>)}</ul> : <p>No monitors yet.</p>}</article></section>
    </> : null}
  </div>;
}
