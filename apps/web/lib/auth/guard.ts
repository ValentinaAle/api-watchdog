import "server-only";
import { getServerSession } from "next-auth";
import { findOwnedProject } from "@api-watchdog/database";
import { authOptions } from "./options";

export async function currentUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  return typeof session?.user?.id === "string" ? session.user.id : null;
}

export async function ownsProject(projectId: string): Promise<boolean> {
  const userId = await currentUserId();
  return Boolean(userId && await findOwnedProject(projectId, userId));
}

export function unauthorized() {
  return Response.json({ error: { code: "UNAUTHORIZED", message: "Authentication is required" } }, { status: 401 });
}
export function notFound() {
  return Response.json({ error: { code: "PROJECT_NOT_FOUND", message: "Project not found" } }, { status: 404 });
}
