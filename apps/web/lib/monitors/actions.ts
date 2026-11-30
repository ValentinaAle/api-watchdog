import {
  apiFailure,
  apiJson,
  apiPathError,
  apiUnexpected,
  createMonitorApiDependencies,
  serializeMonitor,
  type Handler,
  type MonitorApiOptions,
  type MonitorParams,
  type MonitorStatus,
} from "./http";
import { requestMonitorReconciliation } from "./scheduling";

export function createMonitorActionHandlers(options: MonitorApiOptions = {}) {
  const { repository } = createMonitorApiDependencies(options);
  const setStatus = (status: MonitorStatus): Handler<MonitorParams> => async (_request, params) => {
    const invalid = apiPathError(params);
    if (invalid) return invalid;
    try {
      const monitor = await repository.update(params.projectId, params.monitorId, { status });
      if (!monitor) return apiFailure("MONITOR_NOT_FOUND", "Monitor not found", 404);
      await requestMonitorReconciliation(monitor.id);
      return apiJson({ data: serializeMonitor(monitor) });
    } catch (error) {
      return apiUnexpected(error);
    }
  };

  return { pause: setStatus("PAUSED"), resume: setStatus("ACTIVE") };
}

export const monitorActionHandlers = createMonitorActionHandlers();
