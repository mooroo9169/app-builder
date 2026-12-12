import { createFileRoute } from "@tanstack/react-router";
import { publicFile } from "@/server/data";
import { fileResponse } from "@/server/files";

// Public: a file held in a public-read table of a published app.
export const Route = createFileRoute("/s/$slug/files/$fileId")({
  server: {
    handlers: {
      GET: async ({ params }: { params: { slug: string; fileId: string } }) => {
        const file = await publicFile(params.slug, params.fileId);
        return file ? fileResponse(file) : new Response("Not found", { status: 404 });
      },
    },
  },
});
