import { hash } from "bcryptjs";
import { createUserWithProject, findUserByEmail } from "@api-watchdog/database";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export async function POST(request: Request): Promise<Response> {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: { code: "INVALID_REQUEST", message: "Invalid registration" } }, { status: 400 }); }
  const { email, password } = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!emailPattern.test(normalized) || normalized.length > 320 || typeof password !== "string" || password.length < 12 || password.length > 128) {
    return Response.json({ error: { code: "INVALID_REQUEST", message: "Use a valid email and a password of at least 12 characters" } }, { status: 400 });
  }
  if (await findUserByEmail(normalized)) return Response.json({ error: { code: "REGISTRATION_FAILED", message: "Registration could not be completed" } }, { status: 409 });
  try {
    const user = await createUserWithProject(normalized, await hash(password, 12));
    return Response.json({ data: { email: user.email, projectId: user.projects[0]?.id } }, { status: 201 });
  } catch { return Response.json({ error: { code: "REGISTRATION_FAILED", message: "Registration could not be completed" } }, { status: 409 }); }
}
