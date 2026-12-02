import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "../../../components/shell/app-shell";
import { normalizeProjectId } from "../../../lib/projects/project-id";
import { currentUserId, ownsProject } from "../../../lib/auth/guard";
type LayoutProps = { children: ReactNode; params: Promise<{ projectId: string }> };
export default async function ProjectLayout({ children, params }: LayoutProps) {
  const { projectId } = await params;
  const normalizedProjectId = normalizeProjectId(projectId);
  if (!normalizedProjectId) notFound();
  if (!await currentUserId()) redirect("/login");
  if (!await ownsProject(normalizedProjectId)) notFound();
  return <AppShell projectId={normalizedProjectId}>{children}</AppShell>;
}
