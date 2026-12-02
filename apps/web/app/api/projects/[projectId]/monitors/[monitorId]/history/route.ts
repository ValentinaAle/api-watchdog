import { monitorHistory } from "../../../../../../../lib/analytics";
import { currentUserId, ownsProject, unauthorized, notFound } from "../../../../../../../lib/auth/guard";
export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ projectId: string; monitorId: string }> }): Promise<Response> {
  const params = await context.params;
  if (!await currentUserId()) return unauthorized();
  if (!await ownsProject(params.projectId)) return notFound();
  return monitorHistory(params);
}
