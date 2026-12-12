import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { fakeAiBindings, fakeAiWorker } from "./fake-ai.mjs";

const runtime = await startRuntime({ bindings: fakeAiBindings, workers: [fakeAiWorker] });
let origin;

async function createProject(page, prompt) {
  await page.goto("/");
  await page.getByTestId("new-project-prompt").fill(prompt);
  await page.getByTestId("new-project-submit").click();
  await page.waitForURL(/\/projects\/[^/]+$/);
  await expect(page.frameLocator('[data-testid="preview-frame"]').locator("h1")).toBeVisible({ timeout: 30000 });
  return page.url().split("/projects/")[1];
}

/** Rewrites every server-function request so it names another project. */
async function retarget(page, fromId, toId) {
  await page.route("**/_serverFn/**", async (route) => {
    const request = route.request();
    const body = request.postData();
    await route.continue({
      url: request.url().replaceAll(fromId, toId),
      ...(body ? { postData: body.replaceAll(fromId, toId) } : {}),
    });
  });
}

try {
  await runtime.assertPrivateAccess(["/"]);

  // The app has no sign-in of its own.
  for (const path of ["/login", "/signin", "/sign-in", "/signup", "/logout"]) {
    expect((await runtime.fetch(path, { role: "member" })).status).toBe(404);
  }

  const ownerPage = await (await runtime.context("owner")).newPage();
  const memberPage = await (await runtime.context("member")).newPage();
  await ownerPage.goto("/");
  origin = new URL(ownerPage.url()).origin;
  expect(new URL(origin).host).toBe(runtime.hostname);
  expect(await ownerPage.locator('input[type="password"]').count()).toBe(0);

  const ownerProject = await createProject(ownerPage, "A private budget tracker for the leadership team");
  const memberProject = await createProject(memberPage, "A reading list for my own book club");

  // A file and a record in the owner's project.
  await ownerPage.getByTestId("nav-data").click();
  await ownerPage.getByTestId("table-tab").filter({ hasText: "books" }).click();
  await ownerPage.getByTestId("perm-read").click();
  await expect(ownerPage.getByTestId("perm-read")).not.toBeChecked();
  await ownerPage.getByTestId("perm-create").click();
  await expect(ownerPage.getByTestId("perm-create")).not.toBeChecked();
  await ownerPage.getByTestId("add-record").click();
  await ownerPage.getByTestId("field-title").fill("Confidential pick");
  await ownerPage.getByTestId("field-author").fill("Board only");
  await ownerPage.getByTestId("record-save").click();
  await expect(ownerPage.getByTestId("record-row")).toHaveCount(1);

  await ownerPage.getByTestId("new-table").click();
  await ownerPage.getByTestId("table-name").fill("contracts");
  await ownerPage.getByTestId("field-name-0").fill("scan");
  await ownerPage.getByTestId("field-type-0").click();
  await ownerPage.getByRole("option", { name: "File" }).click();
  await ownerPage.getByTestId("table-save").click();
  await ownerPage.getByTestId("add-record").click();
  await ownerPage.getByTestId("field-scan").setInputFiles({ name: "salaries.txt", mimeType: "text/plain", buffer: Buffer.from("secret numbers") });
  await ownerPage.getByTestId("record-save").click();
  const fileHref = await ownerPage.getByTestId("file-link").getAttribute("href");
  const fileId = fileHref.split("/").pop();

  // The owner publishes with private tables.
  await ownerPage.getByTestId("nav-settings").click();
  await ownerPage.getByTestId("publish-slug").fill("leadership-budget");
  await ownerPage.getByTestId("publish-button").click();
  await expect(ownerPage.getByTestId("public-link")).toBeVisible();

  // Public routes expose only what the tables allow.
  expect((await runtime.fetch("/s/leadership-budget")).status).toBe(200);
  const publicHtml = await (await runtime.fetch("/s/leadership-budget")).text();
  expect(publicHtml).not.toContain("Confidential pick");
  expect(publicHtml).not.toContain("owner@example.test");
  expect((await runtime.fetch("/s/leadership-budget/api/books")).status).toBe(403);
  expect((await runtime.fetch("/s/leadership-budget/api/contracts")).status).toBe(403);
  expect((await runtime.fetch("/s/leadership-budget/api/nothing")).status).toBe(404);
  expect((await runtime.fetch(`/s/leadership-budget/files/${fileId}`)).status).toBe(404);
  const refusedCreate = await runtime.fetch("/s/leadership-budget/api/books", {
    method: "POST", headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ title: "Spam", author: "Bot" }),
  });
  expect(refusedCreate.status).toBe(403);
  expect((await runtime.fetch("/s/no-such-app")).status).toBe(404);
  expect((await runtime.fetch(`/api/files/${fileId}`)).status).not.toBe(200);
  expect((await runtime.fetch(`/api/files/${fileId}`, { role: "outsider" })).status).not.toBe(200);

  // Another member can't see the owner's private project.
  await memberPage.goto("/");
  await expect(memberPage.getByTestId("project-row").filter({ hasText: "Book Club Reads" })).toHaveCount(1);
  await expect(memberPage.getByTestId("all-projects")).toHaveCount(0);
  await memberPage.goto(`/projects/${ownerProject}`);
  await expect(memberPage.getByTestId("project-not-found")).toBeVisible();
  await memberPage.goto(`/projects/${ownerProject}/data`);
  await expect(memberPage.getByTestId("project-not-found")).toBeVisible();
  const memberFile = await memberPage.evaluate((href) => fetch(href).then((r) => r.status), fileHref);
  expect(memberFile).toBe(404);
  const memberUpload = await memberPage.evaluate(async (id) => {
    const form = new FormData();
    form.append("file", new Blob(["x"], { type: "text/plain" }), "x.txt");
    return (await fetch(`/api/projects/${id}/files`, { method: "POST", body: form })).status;
  }, ownerProject);
  expect(memberUpload).toBe(404);

  // ... nor change it by tampering with its own requests.
  const db = await runtime.database();
  const ownerRecords = async () =>
    (await db.prepare("select count(*) as n from records where project_id = ?").bind(ownerProject).first()).n;
  const before = await ownerRecords();
  await memberPage.goto(`/projects/${memberProject}/data`);
  await memberPage.getByTestId("table-tab").filter({ hasText: "books" }).click();
  await retarget(memberPage, memberProject, ownerProject);
  await memberPage.getByTestId("add-record").click();
  await memberPage.getByTestId("field-title").fill("Injected");
  await memberPage.getByTestId("field-author").fill("Intruder");
  await memberPage.getByTestId("record-save").click();
  await expect(memberPage.getByTestId("record-error")).toBeVisible();
  expect(await ownerRecords()).toBe(before);
  await memberPage.unrouteAll();

  // Only the owner shares, publishes or deletes; editors can't.
  await memberPage.goto(`/projects/${memberProject}/settings`);
  await retarget(memberPage, memberProject, ownerProject);
  await memberPage.getByTestId("unpublish-button").or(memberPage.getByTestId("publish-button")).first().waitFor();
  await memberPage.getByTestId("delete-project").click();
  await memberPage.getByTestId("confirm-action").click();
  await expect(memberPage.getByTestId("action-error")).toBeVisible();
  await memberPage.unrouteAll();
  expect((await db.prepare("select count(*) as n from projects where id = ?").bind(ownerProject).first()).n).toBe(1);

  // Sharing: the owner adds the member as an editor.
  await ownerPage.getByTestId("collaborator-email").fill("member@example.test");
  await ownerPage.getByTestId("collaborator-add").click();
  await expect(ownerPage.getByTestId("collaborator-row").filter({ hasText: "member@example.test" })).toBeVisible();

  await memberPage.goto("/");
  await expect(memberPage.getByTestId("shared-projects").getByTestId("project-row")).toHaveCount(1);
  await memberPage.goto(`/projects/${ownerProject}`);
  await expect(memberPage.getByTestId("chat-input")).toBeVisible();
  await memberPage.goto(`/projects/${ownerProject}/data`);
  await memberPage.getByTestId("table-tab").filter({ hasText: "books" }).click();
  await expect(memberPage.getByTestId("record-row").filter({ hasText: "Confidential pick" })).toBeVisible();
  await memberPage.getByTestId("add-record").click();
  await memberPage.getByTestId("field-title").fill("Editor suggestion");
  await memberPage.getByTestId("field-author").fill("A colleague");
  await memberPage.getByTestId("record-save").click();
  await expect(memberPage.getByTestId("record-row").filter({ hasText: "Editor suggestion" })).toBeVisible();

  // The editor sees no owner controls and the server refuses them anyway.
  await memberPage.goto(`/projects/${ownerProject}/settings`);
  await expect(memberPage.getByTestId("owner-only")).toBeVisible();
  await expect(memberPage.getByTestId("delete-project")).toHaveCount(0);
  await expect(memberPage.getByTestId("unpublish-button")).toHaveCount(0);
  await expect(memberPage.getByTestId("collaborator-add")).toHaveCount(0);
  await memberPage.goto(`/projects/${memberProject}/settings`);
  await retarget(memberPage, memberProject, ownerProject);
  await memberPage.getByTestId("collaborator-email").fill("outsider@example.test");
  await memberPage.getByTestId("collaborator-add").click();
  await expect(memberPage.getByTestId("action-error")).toBeVisible();
  await memberPage.unrouteAll();
  expect((await db.prepare("select count(*) as n from collaborators where project_id = ?").bind(ownerProject).first()).n).toBe(1);

  // Removing the editor ends their access.
  await ownerPage.reload();
  await ownerPage.getByTestId("collaborator-row").filter({ hasText: "member@example.test" }).getByTestId("collaborator-remove").click();
  await expect(ownerPage.getByTestId("collaborator-row")).toHaveCount(0);
  await memberPage.goto(`/projects/${ownerProject}`);
  await expect(memberPage.getByTestId("project-not-found")).toBeVisible();

  // An admin sees every project and can delete one.
  await ownerPage.goto("/");
  const others = ownerPage.getByTestId("all-projects").getByTestId("project-row");
  await expect(others).toHaveCount(1);
  await others.first().click();
  await ownerPage.getByTestId("nav-settings").click();
  await ownerPage.getByTestId("delete-project").click();
  await ownerPage.getByTestId("confirm-action").click();
  await ownerPage.waitForURL((url) => url.pathname === "/");
  expect((await db.prepare("select count(*) as n from projects where id = ?").bind(memberProject).first()).n).toBe(0);
  expect((await db.prepare("select count(*) as n from records where project_id = ?").bind(memberProject).first()).n).toBe(0);
  console.log("authorization: ok");
} finally {
  await runtime.close();
}
