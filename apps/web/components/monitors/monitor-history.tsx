"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDate, manualRunOutcomeMessage, monitorHistoryApiPath, readApiError, type MonitorHistory } from "./types";

const refreshMs = 30_000;
const uptime = (value: number | null) => value === null ? "No data" : `${value.toFixed(1)}%`;

function LatencyChart({ results }: { results: MonitorHistory["results"] }) {
  const points = results.slice(0, 30).reverse();
  if (!points.length) return <p className="text-sm text-slate-400">No latency data yet.</p>;
  const max = Math.max(...points.map((point) => point.latencyMs), 1);
  return <svg viewBox={`0 0 ${points.length * 10} 80`} role="img" aria-label="Latency chart" className="h-24 w-full overflow-visible" preserveAspectRatio="none">{points.map((point, index) => <rect key={point.id} x={index * 10 + 2} y={80 - Math.max(3, point.latencyMs / max * 76)} width="6" height={Math.max(3, point.latencyMs / max * 76)} rx="2" className={point.outcome === "success" ? "fill-cyan-300" : "fill-amber-300"}><title>{`${point.latencyMs} ms · ${manualRunOutcomeMessage(point.outcome)}`}</title></rect>)}</svg>;
}

export function MonitorHistoryPanel({ projectId, monitorId }: { projectId: string; monitorId: string }) {
  const [history, setHistory] = useState<MonitorHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const response = await fetch(monitorHistoryApiPath(projectId, monitorId), { cache: "no-store" });
      if (!response.ok) { setError((await readApiError(response))?.message ?? "Check history is unavailable."); return; }
      setHistory((await response.json() as { data: MonitorHistory }).data); setError(null);
    } catch { setError("Check history is unavailable."); }
  }, [projectId, monitorId]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), refreshMs); return () => clearInterval(timer); }, [load]);
  return <section className="history-panel mt-6 rounded-2xl border border-slate-700/80 bg-slate-900/70 p-5 sm:p-7" aria-labelledby="history-title">
    <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 id="history-title" className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">Check history</h2><p className="text-xs text-slate-500">Refreshes every 30 seconds</p></div>
    {error ? <p role="alert" className="mt-4 text-sm text-rose-200">{error}</p> : null}
    {!history && !error ? <p role="status" className="mt-4 text-sm text-slate-400">Loading check history…</p> : null}
    {history ? <><dl className="mt-5 grid gap-4 sm:grid-cols-4"><div><dt className="text-xs text-slate-500">Current status</dt><dd className="mt-1 text-sm text-slate-100">{history.current ? manualRunOutcomeMessage(history.current.outcome) : "No checks yet"}</dd></div><div><dt className="text-xs text-slate-500">Last check</dt><dd className="mt-1 text-sm text-slate-100">{history.lastCheckedAt ? formatDate(history.lastCheckedAt) : "No checks yet"}</dd></div><div><dt className="text-xs text-slate-500">Uptime</dt><dd className="mt-1 text-sm text-slate-100">{uptime(history.uptime24h.percent)} <span className="text-slate-500">24h</span> · {uptime(history.uptime7d.percent)} <span className="text-slate-500">7d</span></dd></div><div><dt className="text-xs text-slate-500">Average response</dt><dd className="mt-1 text-sm text-slate-100">{history.averageLatencyMs === null ? "No data" : `${history.averageLatencyMs} ms`}</dd></div></dl>
      <div className="mt-6 border-t border-slate-700/70 pt-5"><h3 className="text-sm font-semibold text-slate-100">Latency</h3><div className="history-panel__chart mt-3"><LatencyChart results={history.results} /></div></div>
      <div className="mt-6 border-t border-slate-700/70 pt-5"><h3 className="text-sm font-semibold text-slate-100">Recent checks</h3>{history.results.length ? <ul className="history-panel__recent mt-3 divide-y divide-slate-800">{history.results.slice(0, 12).map((result) => <li key={result.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className={result.outcome === "success" ? "text-emerald-200" : "text-amber-200"}>{manualRunOutcomeMessage(result.outcome)}</span><span className="text-slate-400">{result.statusCode ? `HTTP ${result.statusCode} · ` : ""}{result.latencyMs} ms · {formatDate(result.finishedAt)} · {result.source}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-400">No checks yet. Uptime will be calculated once results exist.</p>}</div>
    </> : null}
  </section>;
}
