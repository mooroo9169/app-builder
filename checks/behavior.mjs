import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { fakeAiBindings, fakeAiWorker } from "./fake-ai.mjs";

const runtime = await startRuntime({ bindings: fakeAiBindings, workers: [fakeAiWorker] });
let origin;
try {
  const context = await runtime.context("member");
  const page = await context.newPage();

  // F001: describe an app, get a working preview and a chat history.
  await page.goto("/");
  await runtime.assertBackLink(page);
  origin = new URL(page.url()).origin;
  expect(new URL(origin).host).toBe(runtime.hostname);
  await page.getByTestId("new-project-prompt").fill(
    "A reading list for our book club where members add the books they want to read, with title and author.",
  );
  await page.getByTestId("new-project-submit").click();
  await page.waitForURL(/\/projects\/[^/]+$/);
  const projectId = page.url().split("/projects/")[1];
  const preview = page.frameLocator('[data-testid="preview-frame"]');
  await expect(preview.locator("h1")).toHaveText("Book Club Reads", { timeout: 30000 });
  await expect(page.getByTestId("chat-message").filter({ hasText: "reading list where members add" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Book Club Reads" })).toBeVisible();

  // The generated app stores data through the project's own tables.
  await preview.locator("#title").fill("The Left Hand of Darkness");
  await preview.locator("#author").fill("Ursula K. Le Guin");
  await preview.getByRole("button", { name: "Add book" }).click();
  await expect(preview.locator("li").filter({ hasText: "The Left Hand of Darkness by Ursula K. Le Guin" })).toBeVisible();

  // Discuss mode answers without changing the app.
  await page.getByTestId("mode-discuss").click();
  await page.getByTestId("chat-input").fill("Should we let people rate the books?");
  await page.getByTestId("chat-send").click();
  await expect(page.getByTestId("chat-message").filter({ hasText: "A rating field would work well" })).toBeVisible();
  await expect(preview.getByRole("heading", { name: "Ratings" })).toHaveCount(0);

  // Build mode changes the app and records a version.
  await page.getByTestId("mode-build").click();
  await page.getByTestId("chat-input").fill("Add a rating from 1 to 5 to each book");
  await page.getByTestId("chat-send").click();
  await expect(preview.getByRole("heading", { name: "Ratings" })).toBeVisible();
  await expect(page.getByTestId("chat-message")).toHaveCount(6);

  // History survives a reload.
  await page.reload();
  await expect(page.getByTestId("chat-message")).toHaveCount(6);
  await expect(page.getByTestId("chat-message").first()).toContainText("reading list for our book club");

  // F002: versions with author and note; preview; restore adds a version.
  await page.getByTestId("nav-versions").click();
  const versions = page.getByTestId("version-row");
  await expect(versions).toHaveCount(2);
  await expect(versions.first()).toContainText("Added a 1 to 5 rating");
  await expect(versions.first()).toContainText("member@example.test");
  const v1 = versions.filter({ hasText: "Reading list with an add-book form" });
  await v1.getByTestId("version-preview").click();
  await expect(page.frameLocator('[data-testid="version-preview-frame"]').locator("h1")).toHaveText("Book Club Reads");
  await expect(page.frameLocator('[data-testid="version-preview-frame"]').getByRole("heading", { name: "Ratings" })).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await v1.getByTestId("version-restore").click();
  await page.getByTestId("confirm-action").click();
  await expect(versions).toHaveCount(3);
  await expect(versions.first()).toContainText("Restored version 1");
  await expect(versions.filter({ hasText: "Added a 1 to 5 rating" })).toHaveCount(1);
  await page.getByTestId("nav-build").click();
  await expect(preview.locator("h1")).toHaveText("Book Club Reads");
  await expect(preview.getByRole("heading", { name: "Ratings" })).toHaveCount(0);

  // F003: the data dashboard.
  await page.getByTestId("nav-data").click();
  await page.getByTestId("table-tab").filter({ hasText: "books" }).click();
  const rows = page.getByTestId("record-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("The Left Hand of Darkness");
  await expect(rows.first()).toContainText("member@example.test");

  for (const [title, author] of [["Piranesi", "Susanna Clarke"], ["Kindred", "Octavia E. Butler"]]) {
    await page.getByTestId("add-record").click();
    await page.getByTestId("field-title").fill(title);
    await page.getByTestId("field-author").fill(author);
    await page.getByTestId("record-save").click();
    await expect(rows.filter({ hasText: title })).toHaveCount(1);
  }
  await expect(rows).toHaveCount(3);

  await page.getByTestId("record-search").fill("Piranesi");
  await expect(rows).toHaveCount(1);
  await page.getByTestId("record-search").fill("");
  await expect(rows).toHaveCount(3);

  await page.getByTestId("filter-field").click();
  await page.getByRole("option", { name: "author" }).click();
  await page.getByTestId("filter-value").fill("Butler");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Kindred");
  await page.getByTestId("filter-value").fill("");
  await expect(rows).toHaveCount(3);

  await page.getByTestId("sort-title").click();
  await expect(rows.first()).toContainText("Kindred");
  await page.getByTestId("sort-title").click();
  await expect(rows.first()).toContainText("The Left Hand of Darkness");

  const piranesi = rows.filter({ hasText: "Piranesi" });
  await piranesi.getByTestId("record-edit").click();
  await page.getByTestId("field-author").fill("Susanna M. Clarke");
  await page.getByTestId("record-save").click();
  await expect(rows.filter({ hasText: "Susanna M. Clarke" })).toHaveCount(1);
  await rows.filter({ hasText: "Kindred" }).getByTestId("record-delete").click();
  await page.getByTestId("confirm-action").click();
  await expect(rows).toHaveCount(2);

  // A table made by hand, with a file field.
  await page.getByTestId("new-table").click();
  await page.getByTestId("table-name").fill("meeting_notes");
  await page.getByTestId("field-name-0").fill("summary");
  await page.getByTestId("add-field").click();
  await page.getByTestId("field-name-1").fill("handout");
  await page.getByTestId("field-type-1").click();
  await page.getByRole("option", { name: "File" }).click();
  await page.getByTestId("table-save").click();
  await expect(page.getByTestId("table-tab").filter({ hasText: "meeting_notes" })).toBeVisible();
  await page.getByTestId("add-record").click();
  await page.getByTestId("field-summary").fill("March meeting: picked Piranesi");
  await page.getByTestId("field-handout").setInputFiles({ name: "march-handout.txt", mimeType: "text/plain", buffer: Buffer.from("Discussion questions for Piranesi") });
  await page.getByTestId("record-save").click();
  const fileLink = page.getByTestId("file-link").filter({ hasText: "march-handout.txt" });
  await expect(fileLink).toBeVisible();
  const fileHref = await fileLink.getAttribute("href");
  const fileBody = await page.evaluate((href) => fetch(href).then((r) => r.text()), fileHref);
  expect(fileBody).toBe("Discussion questions for Piranesi");

  // Permissions: books are public read and create, as the AI set them.
  await page.getByTestId("table-tab").filter({ hasText: "books" }).click();
  await expect(page.getByTestId("perm-read")).toBeChecked();
  await expect(page.getByTestId("perm-create")).toBeChecked();

  // F004: publish at a chosen slug.
  await page.getByTestId("nav-settings").click();
  await page.getByTestId("publish-slug").fill("book-club");
  await page.getByTestId("publish-button").click();
  const link = page.getByTestId("public-link");
  await expect(link).toHaveText(`${origin}/s/book-club`);
  await expect(page.getByTestId("published-version")).toHaveText(/^Live: version 3\b/);

  let res = await runtime.fetch("/s/book-club");
  expect(res.status).toBe(200);
  expect(await res.text()).not.toContain("Ratings");
  res = await runtime.fetch("/s/book-club/api/books");
  expect(res.status).toBe(200);
  const listed = await res.json();
  expect(listed.records.map((r) => r.title).sort()).toEqual(["Piranesi", "The Left Hand of Darkness"]);
  res = await runtime.fetch("/s/book-club/api/books", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ title: "Beloved", author: "Toni Morrison" }),
  });
  expect(res.status).toBe(201);
  res = await runtime.fetch("/s/book-club/api/books", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ title: "X", colour: "red" }),
  });
  expect(res.status).toBe(400);

  // A visitor uses the published app.
  const visitor = await (await runtime.context(null)).newPage();
  await visitor.goto("/s/book-club");
  const live = visitor.frameLocator('[data-testid="published-frame"]');
  await expect(live.locator("li").filter({ hasText: "Beloved by Toni Morrison" })).toBeVisible();
  await live.locator("#title").fill("The Overstory");
  await live.locator("#author").fill("Richard Powers");
  await live.getByRole("button", { name: "Add book" }).click();
  await expect(live.locator("li").filter({ hasText: "The Overstory by Richard Powers" })).toBeVisible();

  // Turning off public create refuses visitors' writes.
  await page.getByTestId("nav-data").click();
  await page.getByTestId("table-tab").filter({ hasText: "books" }).click();
  await expect(page.getByTestId("record-row").filter({ hasText: "The Overstory" })).toBeVisible();
  await expect(page.getByTestId("record-row").filter({ hasText: "The Overstory" })).toContainText("Visitor");
  await page.getByTestId("perm-create").click();
  await expect(page.getByTestId("perm-create")).not.toBeChecked();
  res = await runtime.fetch("/s/book-club/api/books", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ title: "Refused", author: "Nobody" }),
  });
  expect(res.status).toBe(403);

  // A new change goes live only when published again.
  await page.getByTestId("nav-build").click();
  await page.getByTestId("chat-input").fill("Change the heading to Our Book Club");
  await page.getByTestId("chat-send").click();
  await expect(preview.locator("h1")).toHaveText("Our Book Club");
  expect(await (await runtime.fetch("/s/book-club")).text()).not.toContain("Our Book Club");
  await page.getByTestId("nav-settings").click();
  await page.getByTestId("publish-button").click();
  await expect(page.getByTestId("published-version")).toHaveText(/^Live: version 4\b/);
  expect(await (await runtime.fetch("/s/book-club")).text()).toContain("Our Book Club");

  // Slugs are unique.
  const other = await context.newPage();
  await other.goto("/");
  await other.getByTestId("new-project-prompt").fill("A sign-up sheet for volunteer shifts at the community garden");
  await other.getByTestId("new-project-submit").click();
  await other.waitForURL(/\/projects\/[^/]+$/);
  await expect(other.frameLocator('[data-testid="preview-frame"]').locator("h1")).toBeVisible({ timeout: 30000 });
  await other.getByTestId("nav-settings").click();
  await other.getByTestId("publish-slug").fill("book-club");
  await other.getByTestId("publish-button").click();
  await expect(other.getByTestId("publish-error")).toBeVisible();
  await expect(other.getByTestId("public-link")).toHaveCount(0);
  await other.close();

  // Unpublish: the link is gone, the data stays.
  await page.getByTestId("unpublish-button").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("public-link")).toHaveCount(0);
  expect((await runtime.fetch("/s/book-club")).status).toBe(404);
  expect((await runtime.fetch("/s/book-club/api/books")).status).toBe(404);
  await page.getByTestId("nav-data").click();
  await page.getByTestId("table-tab").filter({ hasText: "books" }).click();
  await expect(page.getByTestId("record-row")).toHaveCount(4);

  // F005: the list shows owned projects; sharing is covered by the authorization suite.
  await page.goto("/");
  await expect(page.getByTestId("owned-projects").getByTestId("project-row")).toHaveCount(2);

  // Phone-sized smoke.
  const phone = await (await runtime.context("member", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(`/projects/${projectId}`);
  await expect(phone.getByTestId("chat-input")).toBeVisible();
  await expect(phone.frameLocator('[data-testid="preview-frame"]').locator("h1")).toHaveText("Our Book Club");
  await phone.close();

  // The journey's result, for the app's picture.
  await page.goto(`/projects/${projectId}`);
  await expect(preview.locator("li").filter({ hasText: "Beloved by Toni Morrison" })).toBeVisible();
  await runtime.screenshot(page);
  console.log("behavior: ok");
} finally {
  await runtime.close();
}
