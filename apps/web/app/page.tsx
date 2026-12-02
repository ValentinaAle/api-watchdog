import { redirect } from "next/navigation";
import { findFirstOwnedProject } from "@api-watchdog/database";
import { currentUserId } from "../lib/auth/guard";
export default async function HomePage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const project = await findFirstOwnedProject(userId);
  if (!project) redirect("/register");
  redirect(`/projects/${project.id}`);
}
