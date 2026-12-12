// A local stand-in for the Gateway's AI proxy, used only by the checks. It
// answers chat completions with fixed, realistic output so the builder's
// main path can run without a real model.
const v1 = (heading, withRating) => `<!doctype html>
<html><head><meta charset="utf-8"><title>${heading}</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;max-width:560px}form{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}li{padding:6px 0}</style>
</head><body>
<h1>${heading}</h1>
<p>Books we want to read next.</p>
<form id="add"><input id="title" placeholder="Title" required><input id="author" placeholder="Author">${withRating ? '<input id="rating" type="number" min="1" max="5" placeholder="Rating">' : ""}<button type="submit">Add book</button></form>
${withRating ? "<h2>Ratings</h2>" : ""}
<ul id="list"></ul>
<script>
async function load() {
  const rows = await appData.list("books");
  const list = document.getElementById("list");
  list.innerHTML = "";
  for (const row of rows) {
    const li = document.createElement("li");
    li.textContent = row.title + " by " + row.author${withRating ? ' + (row.rating ? " (" + row.rating + "/5)" : "")' : ""};
    list.appendChild(li);
  }
}
document.getElementById("add").addEventListener("submit", async (event) => {
  event.preventDefault();
  const record = { title: document.getElementById("title").value, author: document.getElementById("author").value };
  ${withRating ? 'const r = document.getElementById("rating").value; if (r) record.rating = Number(r);' : ""}
  await appData.create("books", record);
  event.target.reset();
  load();
});
load();
</script></body></html>`;

function answer(body) {
  const system = String(body.messages?.[0]?.content ?? "");
  const last = String(body.messages?.at(-1)?.content ?? "").toLowerCase();
  if (!system.includes('"html"')) {
    return "A rating field would work well: a number from 1 to 5 on each book, shown next to the title. Say the word in build mode and I'll add it.";
  }
  const fields = [
    { name: "title", type: "text" },
    { name: "author", type: "text" },
  ];
  let heading = "Book Club Reads";
  let rating = false;
  let note = "Reading list with an add-book form";
  if (last.includes("rating")) {
    rating = true;
    note = "Added a 1 to 5 rating";
  }
  if (last.includes("heading to our book club")) {
    rating = true;
    heading = "Our Book Club";
    note = "Renamed the heading";
  }
  if (rating) fields.push({ name: "rating", type: "number" });
  return JSON.stringify({
    name: "Book Club Reads",
    reply: rating ? `Done: ${note.toLowerCase()}.` : "Here is a reading list where members add the books they want to read.",
    note,
    html: v1(heading, rating),
    tables: [{ name: "books", publicRead: true, publicCreate: true, fields }],
  });
}

const script = `const answer = ${answer.toString()}; const v1 = ${v1.toString()};
export default { async fetch(request) {
  const url = new URL(request.url);
  if (!url.pathname.endsWith("/chat/completions")) return new Response("not found", { status: 404 });
  const body = await request.json();
  const content = answer(body);
  return Response.json({ id: "c1", object: "chat.completion", model: body.model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }] });
} };`;

export const fakeAiWorker = {
  config: {
    name: "fake-ai-gateway",
    compatibilityDate: "2026-06-01",
    manifest: { mainModule: "fake.mjs", modules: { "fake.mjs": { type: "esm", contents: script } } },
  },
};

export const fakeAiBindings = {
  EVERY_APP_GATEWAY: { type: "worker", worker: "fake-ai-gateway" },
};
