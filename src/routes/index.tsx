import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Globe } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/client/components/AppShell";
import { EmptyState } from "@/client/components/EmptyState";
import { PageHeader } from "@/client/components/PageHeader";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Textarea } from "@/client/components/ui/textarea";
import { messageOf } from "@/client/lib/errors";
import { formatDate } from "@/client/lib/format";
import { createProject, getProjects, sendMessage } from "@/serverFunctions/app";
import type { ProjectSummary } from "@/server/projects";

export const Route = createFileRoute("/")({
  loader: () => getProjects(),
  head: () => ({ meta: [{ title: "App Builder" }] }),
  component: Home,
});

function Home() {
  const { owned, shared, others } = Route.useLoaderData();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { id } = await createProject({ data: { prompt } });
      // The first build starts here; the builder page shows its result.
      await sendMessage({ data: { projectId: id, content: prompt, mode: "build" } }).catch(() => null);
      await navigate({ to: "/projects/$projectId", params: { projectId: id } });
    } catch (cause) {
      setError(messageOf(cause));
      setPending(false);
    }
  }

  return (
    <AppShell>
      <PageHeader title="App Builder" description="Describe an app and AI builds it, with its own data, ready to publish." />
      <Card>
        <CardContent>
          <form onSubmit={create} className="space-y-3">
            <Textarea
              data-testid="new-project-prompt"
              aria-label="Describe your app"
              placeholder="A sign-up sheet for weekend volunteer shifts, with a list of who's coming"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              required
              minLength={3}
            />
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="flex justify-end">
              <Button type="submit" data-testid="new-project-submit" pending={pending}>
                {pending ? "Building…" : "Build app"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <ProjectList testId="owned-projects" title="Your projects" projects={owned} empty="No projects yet. Describe an app above to start one." />
      {shared.length ? <ProjectList testId="shared-projects" title="Shared with you" projects={shared} showOwner /> : null}
      {others?.length ? <ProjectList testId="all-projects" title="Other members' projects" projects={others} showOwner /> : null}
    </AppShell>
  );
}

function ProjectList({
  testId,
  title,
  projects,
  empty,
  showOwner = false,
}: {
  testId: string;
  title: string;
  projects: ProjectSummary[];
  empty?: string;
  showOwner?: boolean;
}) {
  return (
    <section data-testid={testId} className="space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      {projects.length === 0 ? (
        <EmptyState title={empty} size="sm" />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {projects.map((p) => (
            <li key={p.id} data-testid="project-row">
              <Link
                to="/projects/$projectId"
                params={{ projectId: p.id }}
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {showOwner ? `${p.ownerEmail} · ` : ""}
                    Updated {formatDate(p.updatedAt)}
                  </span>
                </span>
                {p.published ? (
                  <Badge variant="secondary">
                    <Globe aria-hidden />
                    Published
                  </Badge>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
