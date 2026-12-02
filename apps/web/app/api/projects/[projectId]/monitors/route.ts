import { currentUserId, ownsProject, unauthorized, notFound } from "../../../../../lib/auth/guard";
import { monitorApi } from "../../../../../lib/monitors";

export const runtime = "nodejs";

type Context = { params: Promise<{ projectId: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  const params = await context.params;
  if (!await currentUserId()) return unauthorized();
  if (!await ownsProject(params.projectId)) return notFound();
  return monitorApi.collection.GET(request, params);
}

export async function POST(request: Request, context: Context): Promise<Response> {
  const params = await context.params;
  if (!await currentUserId()) return unauthorized();
  if (!await ownsProject(params.projectId)) return notFound();
  return monitorApi.collection.POST(request, params);
}
