import { createFileRoute, useRouter } from "@tanstack/react-router";
import { History } from "lucide-react";
import { useState } from "react";
import { AppFrame } from "@/client/components/AppFrame";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { ProjectFrame, ProjectNotFound } from "@/client/components/ProjectFrame";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/client/components/ui/dialog";
import { messageOf } from "@/client/lib/errors";
import { formatDate } from "@/client/lib/format";
import { getVersionHtml, getVersions, restoreVersion } from "@/serverFunctions/app";

export const Route = createFileRoute("/projects/$projectId/versions")({
  loader: ({ params }) => getVersions({ data: { projectId: params.projectId } }),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `Versions · ${loaderData.name}` : "Versions" }] }),
  component: Versions,
});

interface Version {
  id: string;
  number: number;
}

function Versions() {
  const page = Route.useLoaderData();
  const router = useRouter();
  const [preview, setPreview] = useState<{ number: number; html: string } | null>(null);
  const [restoring, setRestoring] = useState<Version | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!page) return <ProjectNotFound />;

  async function openPreview(version: Version) {
    setError(null);
    try {
      setPreview(await getVersionHtml({ data: { projectId: page!.id, versionId: version.id } }));
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function restore() {
    if (!restoring) return;
    setPending(true);
    setError(null);
    try {
      await restoreVersion({ data: { projectId: page!.id, versionId: restoring.id } });
      await router.invalidate();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setPending(false);
      setRestoring(null);
    }
  }

  return (
    <ProjectFrame projectId={page.id} name={page.name} tab="versions">
      {error ? (
        <Alert variant="destructive" data-testid="action-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {page.versions.length === 0 ? (
        <EmptyState icon={History} title="No versions yet" description="Each change the AI makes is saved here." />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {page.versions.map((v) => {
            const current = v.id === page.currentVersionId;
            return (
              <li key={v.id} data-testid="version-row" data-number={v.number} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    Version {v.number}
                    {current ? <Badge>Current</Badge> : null}
                    {v.id === page.publishedVersionId ? <Badge variant="secondary">Live</Badge> : null}
                  </p>
                  <p className="truncate text-sm">{v.note}</p>
                  <p className="text-xs text-muted-foreground">
                    {v.authorEmail} · {formatDate(v.createdAt)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" data-testid="version-preview" onClick={() => openPreview(v)}>
                    Preview
                  </Button>
                  {current ? null : (
                    <Button size="sm" variant="outline" data-testid="version-restore" onClick={() => setRestoring(v)}>
                      Restore
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Version {preview?.number}</DialogTitle>
          </DialogHeader>
          {preview ? (
            <div className="h-[70dvh]">
              <AppFrame projectId={page.id} html={preview.html} title={`Version ${preview.number}`} testId="version-preview-frame" />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
      {restoring ? (
        <ConfirmDialog
          title={`Restore version ${restoring.number}?`}
          confirmLabel="Restore"
          pending={pending}
          onConfirm={restore}
          onClose={() => setRestoring(null)}
        >
          It becomes a new current version. Later versions stay in the history.
        </ConfirmDialog>
      ) : null}
    </ProjectFrame>
  );
}
