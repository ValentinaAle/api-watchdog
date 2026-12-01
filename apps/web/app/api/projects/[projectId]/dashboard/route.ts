import { projectDashboard } from "../../../../../lib/analytics";

export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ projectId: string }> }): Promise<Response> {
  return projectDashboard(await context.params);
}
