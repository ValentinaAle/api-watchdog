"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ProjectIdProvider } from "../projects/project-context";
import { projectDashboardPath, projectMonitorsPath } from "../../lib/projects/paths";
import { SignOutButton } from "../auth/sign-out-button";

type AppShellProps = {
  children: ReactNode;
  projectId?: string;
};

export function AppShell({ children, projectId }: AppShellProps) {
  const pathname = usePathname();
  const dashboardHref = projectId ? projectDashboardPath(projectId) : "/";
  const monitorsHref = projectId ? projectMonitorsPath(projectId) : undefined;
  const dashboardCurrent = pathname === dashboardHref;
  const monitorsCurrent = Boolean(monitorsHref && (pathname === monitorsHref || pathname.startsWith(`${monitorsHref}/`)));

  return (
    <ProjectIdProvider projectId={projectId}>
      <div className="app-shell">
      <a className="app-shell__skip-link" href="#main-content">
        Skip to main content
      </a>
      <aside className="app-shell__sidebar">
        <a className="app-shell__brand" href={dashboardHref}>
          API WATCHDOG
        </a>
        <nav className="app-shell__nav" aria-label="Primary navigation">
          <a
            className="app-shell__nav-link"
            href={dashboardHref}
            aria-current={dashboardCurrent ? "page" : undefined}
          ><span aria-hidden="true" className="app-shell__nav-icon">▦</span>Dashboard</a>
          {monitorsHref ? (
            <a className="app-shell__nav-link" href={monitorsHref} aria-current={monitorsCurrent ? "page" : undefined}><span aria-hidden="true" className="app-shell__nav-icon">◉</span>Monitors</a>
          ) : (
            <span className="app-shell__nav-unavailable" aria-disabled="true">
              <span aria-hidden="true" className="app-shell__nav-icon">◉</span>Monitors
              <span className="app-shell__nav-note">Project context required</span>
            </span>
          )}
        </nav>
      </aside>
      <div className="app-shell__workspace">
        <header className="app-shell__topbar flex flex-wrap items-center justify-between gap-3">
          <span>{projectId ? "Project workspace" : "Project context unavailable"}</span>
          <SignOutButton />
        </header>
        <main className="app-shell__content" id="main-content" tabIndex={-1}>
          {children}
        </main>
      </div>
      </div>
    </ProjectIdProvider>
  );
}
