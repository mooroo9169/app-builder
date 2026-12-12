import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { versions } from "@/db/schema";
import { publishedProject } from "@/server/data";
import { publishedPage } from "@/shared/appData";

// Public: a published app, served to anyone with the link.
export const Route = createFileRoute("/s/$slug/")({
  server: {
    handlers: {
      GET: async ({ params }: { params: { slug: string } }) => {
        const project = await publishedProject(params.slug);
        if (!project?.versionId) return new Response("Not found", { status: 404 });
        const [version] = await db
          .select({ html: versions.html })
          .from(versions)
          .where(eq(versions.id, project.versionId));
        if (!version) return new Response("Not found", { status: 404 });
        return new Response(
          publishedPage({ slug: params.slug, name: project.name, html: version.html }),
          { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
        );
      },
    },
  },
});
