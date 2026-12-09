"use client";

import { useCallback, useEffect, useState } from "react";
import { projectMonitorPath, projectMonitorsPath, projectNewMonitorPath } from "../../lib/projects/paths";
import { useProjectId } from "../projects/project-context";
import { formatDate, formatInterval, monitorApiPath, monitorHistoryApiPath, readApiError, type Monitor, type MonitorHistory } from "./types";
import { formatLatency, operationalState, operationalTone } from "./telemetry";

function Status({ tone, children }: { tone: string; children: string }) {
  return <span className={`observability-status observability-status--${tone}`}><span aria-hidden="true" />{children}</span>;
}

export function MonitorList({ projectId: suppliedProjectId }: { projectId?: string }) {
  const contextProjectId = useProjectId();
  const routeProjectId = suppliedProjectId ?? contextProjectId;
  if (!routeProjectId) throw new Error("MonitorList requires project context.");
  const projectId: string = routeProjectId;
  const [monitors, setMonitors] = useState<Monitor[] | null>(null);
  const [histories, setHistories] = useState<Record<string, MonitorHistory>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const response = await fetch(monitorApiPath(projectId), { cache: "no-store" });
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem?.code === "PROJECT_NOT_FOUND" ? "This project was not found." : problem?.message ?? "Monitors could not be loaded."); setMonitors(null); return;
      }
      const next = (await response.json() as { data: Monitor[] }).data;
      setMonitors(next);
      const entries = await Promise.all(next.map(async (monitor) => {
        try {
          const historyResponse = await fetch(monitorHistoryApiPath(projectId, monitor.id), { cache: "no-store" });
          return historyResponse.ok ? await historyResponse.json() as { data: MonitorHistory } : undefined;
        } catch { return undefined; }
      }));
      setHistories(Object.fromEntries(entries.filter((entry): entry is { data: MonitorHistory } => Boolean(entry)).map((entry) => [entry.data.monitorId, entry.data])));
    } catch { setMonitors(null); setError("We could not reach the monitor service. Try again."); }
    finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);
  const base = projectMonitorsPath(projectId);

  return <div className="monitor-list mx-auto w-full max-w-6xl px-4 pb-16 pt-7 sm:px-8 sm:pt-10">
    <header className="monitor-list__header"><div><p className="dashboard__eyebrow">Endpoint inventory</p><h1 id="monitor-heading">Monitors</h1><p className="monitor-list__subtitle">Live configuration and latest recorded telemetry.</p></div><a className="monitor-list__create" href={projectNewMonitorPath(projectId)}><span aria-hidden="true">＋</span> Create monitor</a></header>
    <section aria-labelledby="monitor-heading">
      {loading && monitors === null && !error ? <div role="status" className="dashboard__notice">Loading monitors…</div> : null}
      {error ? <div role="alert" className="monitor-list__error"><p>{error}</p><button onClick={() => void load()} disabled={loading}>{loading ? "Retrying…" : "Try again"}</button></div> : null}
      {monitors?.length === 0 ? <div className="monitor-list__empty"><span aria-hidden="true">⌁</span><h2>No monitors yet</h2><p>Add an endpoint to start recording health and performance.</p><a href={projectNewMonitorPath(projectId)}>Create your first monitor</a></div> : null}
      {monitors && monitors.length > 0 ? <div className="monitor-list__table-wrap"><table className="observability-table monitor-list__table"><thead><tr><th scope="col">Monitor</th><th scope="col">Endpoint</th><th scope="col">Method</th><th scope="col">Health</th><th scope="col">Schedule</th><th scope="col">Interval</th><th scope="col">Latency</th><th scope="col"><span className="sr-only">Open monitor</span></th></tr></thead><tbody>{monitors.map((monitor) => {
        const history = histories[monitor.id]; const state = operationalState(monitor.status, history?.current); const tone = operationalTone(state);
        return <tr key={monitor.id}><th scope="row"><a href={projectMonitorPath(projectId, monitor.id)}>{monitor.name}</a><span className="monitor-list__updated">{history?.lastCheckedAt ? `Checked ${formatDate(history.lastCheckedAt)}` : "No checks yet"}</span></th><td className="monitor-list__endpoint" title={monitor.url}>{monitor.url}</td><td><code>{monitor.method}</code></td><td><Status tone={tone}>{state}</Status></td><td><Status tone={monitor.status === "active" ? "good" : "paused"}>{monitor.status === "active" ? "Scheduled" : "Paused"}</Status></td><td>{formatInterval(monitor.intervalSeconds)}</td><td>{formatLatency(history?.current?.latencyMs)}</td><td><a className="monitor-list__open" href={projectMonitorPath(projectId, monitor.id)} aria-label={`Open ${monitor.name}`}>View <span aria-hidden="true">→</span></a></td></tr>;
      })}</tbody></table></div> : null}
    </section>
    <footer className="monitor-list__footer">Project ID <span>{projectId}</span></footer>
  </div>;
}
