import { currentUserId, ownsProject, unauthorized, notFound } from "../../../../../../../lib/auth/guard";
import { manualRunHandlers } from "../../../../../../../lib/monitors/run";

export const runtime = "nodejs";

type Context = { params: Promise<{ projectId: string; monitorId: string }> };

export async function POST(request: Request, context: Context): Promise<Response> {
  const params = await context.params;
  if (!await currentUserId()) return unauthorized();
  if (!await ownsProject(params.projectId)) return notFound();
  return manualRunHandlers.POST(request, params);
}
