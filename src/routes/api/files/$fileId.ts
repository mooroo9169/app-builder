import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { memberFrom } from "@/server/access";
import { fileResponse, memberFile } from "@/server/files";

// A file of a project the member can open.
export const Route = createFileRoute("/api/files/$fileId")({
  server: {
    handlers: {
      GET: async ({ params, request }: { params: { fileId: string }; request: Request }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Unauthorized", { status: 401 });
        const file = await memberFile(await memberFrom(user), params.fileId);
        return file ? fileResponse(file) : new Response("Not found", { status: 404 });
      },
    },
  },
});
