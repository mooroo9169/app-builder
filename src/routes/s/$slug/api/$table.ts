import { createFileRoute } from "@tanstack/react-router";
import { publicCall } from "@/server/data";

const MAX_BODY = 64 * 1024;

function answer(result: Awaited<ReturnType<typeof publicCall>>) {
  if ("error" in result) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result.body, { status: result.status });
}

// Public: a published app's data API. Each table's public read and public
// create settings decide what a visitor may do.
export const Route = createFileRoute("/s/$slug/api/$table")({
  server: {
    handlers: {
      GET: async ({ params }: { params: { slug: string; table: string } }) =>
        answer(await publicCall(params.slug, "list", params.table, null)),
      POST: async ({ params, request }: { params: { slug: string; table: string }; request: Request }) => {
        const text = await request.text();
        if (text.length > MAX_BODY) return Response.json({ error: "Too large" }, { status: 413 });
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          return Response.json({ error: "Send JSON" }, { status: 400 });
        }
        return answer(await publicCall(params.slug, "create", params.table, body));
      },
    },
  },
});
