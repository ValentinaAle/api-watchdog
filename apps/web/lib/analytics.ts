import "server-only";

import { getMonitorHistory, getProjectDashboard } from "@api-watchdog/database";
import { apiFailure, apiJson, apiPathError, noStore, type MonitorParams, type ProjectParams } from "./monitors/http";

export async function projectDashboard(params: ProjectParams): Promise<Response> {
  const invalid = apiPathError(params);
  if (invalid) return invalid;
  try {
    const data = await getProjectDashboard(params.projectId);
    return data ? apiJson({ data }, 200, noStore) : apiFailure("PROJECT_NOT_FOUND", "Project not found", 404);
  } catch { return apiFailure("SERVICE_UNAVAILABLE", "Monitoring data is temporarily unavailable", 503); }
}

export async function monitorHistory(params: MonitorParams): Promise<Response> {
  const invalid = apiPathError(params);
  if (invalid) return invalid;
  try {
    const data = await getMonitorHistory(params.projectId, params.monitorId);
    return data ? apiJson({ data }, 200, noStore) : apiFailure("MONITOR_NOT_FOUND", "Monitor not found", 404);
  } catch { return apiFailure("SERVICE_UNAVAILABLE", "Monitoring data is temporarily unavailable", 503); }
}
