import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/client/components/AppShell";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { Button } from "@/client/components/ui/button";

const TABS = [
  { id: "build", label: "Build", to: "/projects/$projectId" },
  { id: "data", label: "Data", to: "/projects/$projectId/data" },
  { id: "versions", label: "Versions", to: "/projects/$projectId/versions" },
  { id: "settings", label: "Share & publish", to: "/projects/$projectId/settings" },
] as const;

type ProjectTab = (typeof TABS)[number]["id"];

/** A project page: the shell, the project's name and its tabs. */
export function ProjectFrame({
  projectId,
  name,
  tab,
  actions,
  wide,
  children,
}: {
  projectId: string;
  name: string;
  tab: ProjectTab;
  actions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <AppShell
      wide={wide}
      nav={
        <Link to="/" className="truncate text-sm text-muted-foreground transition-colors hover:text-foreground">
          Projects
        </Link>
      }
    >
      <div className="space-y-4">
        <PageHeader title={name} actions={actions} />
        <nav className="flex flex-wrap gap-1 border-b border-border pb-2">
          {TABS.map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant={t.id === tab ? "secondary" : "ghost"}
              data-testid={`nav-${t.id}`}
              render={<Link to={t.to} params={{ projectId }} />}
            >
              {t.label}
            </Button>
          ))}
        </nav>
      </div>
      {children}
    </AppShell>
  );
}

export function ProjectNotFound() {
  return (
    <AppShell>
      <PageHeader title="Project not found" />
      <div data-testid="project-not-found">
        <EmptyState
          kind="filtered"
          title="This project doesn't exist or isn't shared with you"
          action={
            <Button variant="outline" render={<Link to="/" />}>
              Your projects
            </Button>
          }
        />
      </div>
    </AppShell>
  );
}
