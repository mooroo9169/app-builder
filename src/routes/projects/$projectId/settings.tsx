import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { Trash2, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { CopyButton } from "@/client/components/CopyButton";
import { ProjectFrame, ProjectNotFound } from "@/client/components/ProjectFrame";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { messageOf } from "@/client/lib/errors";
import { formatDate } from "@/client/lib/format";
import {
  addCollaborator,
  deleteProject,
  getSettings,
  publish,
  removeCollaborator,
  unpublish,
} from "@/serverFunctions/app";

export const Route = createFileRoute("/projects/$projectId/settings")({
  loader: ({ params }) => getSettings({ data: { projectId: params.projectId } }),
  head: () => ({ meta: [{ title: "Share & publish" }] }),
  component: Settings,
});

type Confirm = "unpublish" | "delete" | null;

function Settings() {
  const page = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const [slug, setSlug] = useState(page?.slug ?? slugFrom(page?.name ?? ""));
  const [email, setEmail] = useState("");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!page) return <ProjectNotFound />;
  const owner = page.role === "owner";
  const canDelete = owner || page.admin;
  const link = page.slug ? `${window.location.origin}/s/${page.slug}` : null;

  async function run(key: string, work: () => Promise<unknown>, onError = setError) {
    setPending(key);
    setError(null);
    setPublishError(null);
    try {
      await work();
      await router.invalidate();
      return true;
    } catch (cause) {
      onError(messageOf(cause));
      return false;
    } finally {
      setPending(null);
    }
  }

  return (
    <ProjectFrame projectId={page.id} name={page.name} tab="settings">
      {error ? (
        <Alert variant="destructive" data-testid="action-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {!owner ? (
        <Alert data-testid="owner-only">
          <AlertDescription>
            {page.ownerEmail || "The owner"} owns this project. Only they can publish it or share it.
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Public link</CardTitle>
          <CardDescription>Anyone with the link can use the published app and the tables you open to visitors.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {link ? (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <a data-testid="public-link" href={link} target="_blank" rel="noreferrer" className="break-all text-primary underline-offset-4 hover:underline">
                  {link}
                </a>
                <CopyButton value={link} successMessage="Link copied" />
              </div>
              <p data-testid="published-version" className="text-sm text-muted-foreground">
                Live: version {page.publishedVersion}
                {page.publishedAt ? ` · published ${formatDate(page.publishedAt)}` : ""}
                {page.currentVersion !== page.publishedVersion ? ` · version ${page.currentVersion} is newer` : ""}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Not published.</p>
          )}
          {owner ? (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run("publish", () => publish({ data: { projectId: page.id, slug } }), setPublishError);
              }}
            >
              <div className="min-w-48 flex-1 space-y-1.5">
                <Label htmlFor="publish-slug">Link name</Label>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <span>/s/</span>
                  <Input id="publish-slug" data-testid="publish-slug" value={slug} onChange={(e) => setSlug(e.target.value)} required />
                </div>
              </div>
              <Button type="submit" data-testid="publish-button" pending={pending === "publish"} disabled={!page.currentVersion}>
                {page.slug ? "Publish latest version" : "Publish"}
              </Button>
              {page.slug ? (
                <Button type="button" variant="outline" data-testid="unpublish-button" onClick={() => setConfirm("unpublish")}>
                  Unpublish
                </Button>
              ) : null}
            </form>
          ) : null}
          {publishError ? (
            <Alert variant="destructive" data-testid="publish-error">
              <AlertDescription>{publishError}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Editors</CardTitle>
          <CardDescription>Editors can chat with the AI, edit data and restore versions.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="divide-y divide-border rounded-lg border border-border">
            <li className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="truncate">{page.ownerEmail}</span>
              <span className="text-muted-foreground">Owner</span>
            </li>
            {page.collaborators.map((c) => (
              <li key={c.email} data-testid="collaborator-row" className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="truncate">{c.email}</span>
                {owner ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${c.email}`}
                    data-testid="collaborator-remove"
                    onClick={() => run("remove", () => removeCollaborator({ data: { projectId: page.id, email: c.email } }))}
                  >
                    <X aria-hidden />
                  </Button>
                ) : (
                  <span className="text-muted-foreground">Editor</span>
                )}
              </li>
            ))}
          </ul>
          {owner ? (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run("add", () => addCollaborator({ data: { projectId: page.id, email } }))) setEmail("");
              }}
            >
              <Input
                data-testid="collaborator-email"
                aria-label="Member's email"
                type="email"
                list="known-members"
                placeholder="name@company.com"
                className="min-w-48 flex-1"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <datalist id="known-members">
                {page.knownEmails.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <Button type="submit" variant="outline" data-testid="collaborator-add" pending={pending === "add"}>
                <UserPlus aria-hidden />
                Add editor
              </Button>
            </form>
          ) : null}
        </CardContent>
      </Card>

      {canDelete ? (
        <Card>
          <CardHeader>
            <CardTitle>Delete project</CardTitle>
            <CardDescription>Removes the app, its versions, chat, data and files, and takes its link down.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="destructive" data-testid="delete-project" onClick={() => setConfirm("delete")}>
              <Trash2 aria-hidden />
              Delete project
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {confirm === "unpublish" ? (
        <ConfirmDialog
          title="Unpublish this app?"
          confirmLabel="Unpublish"
          pending={pending === "unpublish"}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await run("unpublish", () => unpublish({ data: { projectId: page.id } }));
            setConfirm(null);
          }}
        >
          The link stops working. The data is kept.
        </ConfirmDialog>
      ) : null}
      {confirm === "delete" ? (
        <ConfirmDialog
          title={`Delete ${page.name}?`}
          confirmLabel="Delete"
          destructive
          pending={pending === "delete"}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            setPending("delete");
            setError(null);
            try {
              await deleteProject({ data: { projectId: page.id } });
              await navigate({ to: "/" });
            } catch (cause) {
              setError(messageOf(cause));
              setConfirm(null);
              setPending(null);
            }
          }}
        >
          This can't be undone.
        </ConfirmDialog>
      ) : null}
    </ProjectFrame>
  );
}

function slugFrom(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}
