import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { memberFrom } from "@/server/access";
import { uploadFile } from "@/server/files";

// A member uploads a file for a file field of a project they can edit.
export const Route = createFileRoute("/api/projects/$projectId/files")({
  server: {
    handlers: {
      POST: async ({ params, request }: { params: { projectId: string }; request: Request }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Unauthorized", { status: 401 });
        const member = await memberFrom(user);
        const form = await request.formData().catch(() => null);
        const file = form?.get("file");
        if (!(file instanceof File)) return Response.json({ error: "Send a file" }, { status: 400 });
        try {
          const stored = await uploadFile(member, params.projectId, file);
          if (!stored) return Response.json({ error: "Not found" }, { status: 404 });
          return Response.json(stored, { status: 201 });
        } catch (error) {
          if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 413 });
          throw error;
        }
      },
    },
  },
});
