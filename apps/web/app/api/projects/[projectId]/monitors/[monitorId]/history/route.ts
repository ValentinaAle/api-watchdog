import { monitorHistory } from "../../../../../../../lib/analytics";

export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ projectId: string; monitorId: string }> }): Promise<Response> {
  return monitorHistory(await context.params);
}
