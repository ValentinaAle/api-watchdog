import { currentUserId, ownsProject, unauthorized, notFound } from "../../../../../../lib/auth/guard";
import { monitorApi } from "../../../../../../lib/monitors";

export const runtime = "nodejs";

type Context = { params: Promise<{ projectId: string; monitorId: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  const params = await context.params;
  if (!await currentUserId()) return unauthorized();
  if (!await ownsProject(params.projectId)) return notFound();
  return monitorApi.item.GET(request, params);
}

export async function PATCH(request: Request, context: Context): Promise<Response> {
  const params = await context.params;
  if (!await currentUserId()) return unauthorized();
  if (!await ownsProject(params.projectId)) return notFound();
  return monitorApi.item.PATCH(request, params);
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  const params = await context.params;
  if (!await currentUserId()) return unauthorized();
  if (!await ownsProject(params.projectId)) return notFound();
  return monitorApi.item.DELETE(request, params);
}
