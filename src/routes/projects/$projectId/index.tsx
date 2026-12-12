import { createFileRoute, useRouter } from "@tanstack/react-router";
import { MessageCircle, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppFrame } from "@/client/components/AppFrame";
import { EmptyState } from "@/client/components/EmptyState";
import { ProjectFrame, ProjectNotFound } from "@/client/components/ProjectFrame";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Textarea } from "@/client/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/client/components/ui/toggle-group";
import { messageOf } from "@/client/lib/errors";
import { checkAi, getBuilder, sendMessage } from "@/serverFunctions/app";

export const Route = createFileRoute("/projects/$projectId/")({
  loader: ({ params }) => getBuilder({ data: { projectId: params.projectId } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData?.name ?? "Project" }] }),
  component: Builder,
});

type Mode = "build" | "discuss";

function Builder() {
  const project = Route.useLoaderData();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("build");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const count = project?.messages.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [count, pending]);

  if (!project) return <ProjectNotFound />;
  const aiOff = project.aiOff;

  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    if (!draft.trim() || !project) return;
    setPending(true);
    setError(null);
    try {
      const result = await sendMessage({ data: { projectId: project.id, content: draft, mode } });
      if (result.ok || result.aiOff) setDraft("");
      if (!result.ok && !result.aiOff) setError(result.error);
      await router.invalidate();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setPending(false);
    }
  }

  async function recheck() {
    setChecking(true);
    try {
      await checkAi();
      await router.invalidate();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setChecking(false);
    }
  }

  return (
    <ProjectFrame
      projectId={project.id}
      name={project.name}
      tab="build"
      wide
      actions={project.version ? <Badge variant="secondary">Version {project.version.number}</Badge> : null}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="flex min-h-[28rem] flex-col rounded-lg border border-border bg-card lg:h-[calc(100dvh-16rem)]">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {project.messages.length === 0 ? (
              <EmptyState
                icon={MessageCircle}
                variant="plain"
                size="sm"
                title="Describe what the app should do"
              />
            ) : (
              project.messages.map((m) => (
                <div
                  key={m.id}
                  data-testid="chat-message"
                  data-role={m.role}
                  className={
                    m.role === "user"
                      ? "ml-8 rounded-lg bg-primary/10 px-3 py-2 text-sm"
                      : "mr-8 rounded-lg bg-muted px-3 py-2 text-sm"
                  }
                >
                  <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  {m.role === "assistant" && (m.versionNumber || m.mode === "discuss") ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {m.versionNumber ? `Version ${m.versionNumber}` : "Discussion"}
                    </p>
                  ) : null}
                  {m.role === "user" && m.authorEmail ? (
                    <p className="mt-1 text-xs text-muted-foreground">{m.authorEmail}</p>
                  ) : null}
                </div>
              ))
            )}
            {pending ? (
              <p className="text-sm text-muted-foreground" role="status">
                {mode === "build" ? "Building…" : "Thinking…"}
              </p>
            ) : null}
            <div ref={bottom} />
          </div>
          <form onSubmit={send} className="space-y-2 border-t border-border p-3">
            {aiOff ? (
              <Alert data-testid="ai-off">
                <AlertTitle>AI isn't set up</AlertTitle>
                <AlertDescription>
                  {aiOff.setup ?? "An admin needs to add an OpenRouter key to the Gateway before apps can be built."}
                </AlertDescription>
                <AlertAction>
                  <Button type="button" size="xs" variant="outline" pending={checking} onClick={recheck}>
                    Check again
                  </Button>
                </AlertAction>
              </Alert>
            ) : null}
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Textarea
              data-testid="chat-input"
              aria-label="Message"
              placeholder={mode === "build" ? "Ask for a change" : "Ask a question or plan the next step"}
              value={draft}
              rows={3}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
              }}
            />
            <div className="flex items-center justify-between gap-2">
              <ToggleGroup
                size="sm"
                value={[mode]}
                onValueChange={(next) => {
                  if (next[0] === "build" || next[0] === "discuss") setMode(next[0]);
                }}
                className="rounded-lg border border-border bg-muted p-0.5"
              >
                <ToggleGroupItem value="build" data-testid="mode-build" className="aria-pressed:bg-primary/15 aria-pressed:text-primary">
                  <Sparkles aria-hidden />
                  Build
                </ToggleGroupItem>
                <ToggleGroupItem value="discuss" data-testid="mode-discuss" className="aria-pressed:bg-primary/15 aria-pressed:text-primary">
                  <MessageCircle aria-hidden />
                  Discuss
                </ToggleGroupItem>
              </ToggleGroup>
              <Button type="submit" data-testid="chat-send" pending={pending} disabled={Boolean(aiOff) || !draft.trim()}>
                Send
              </Button>
            </div>
          </form>
        </section>
        <section className="min-h-[28rem] lg:h-[calc(100dvh-16rem)]">
          {project.version ? (
            <AppFrame projectId={project.id} html={project.version.html} title={`Preview of ${project.name}`} testId="preview-frame" />
          ) : (
            <EmptyState variant="card" title="No preview yet" description="The app appears here once it's built." />
          )}
        </section>
      </div>
    </ProjectFrame>
  );
}
