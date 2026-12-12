import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";

// No AI is set up here: the Gateway stand-in refuses every call.
const runtime = await startRuntime();
try {
  const context = await runtime.context("member");
  let page = await context.newPage();
  await page.goto("/");
  await page.getByTestId("new-project-prompt").fill("A contact list for the volunteers at our food bank");
  await page.getByTestId("new-project-submit").click();
  await page.waitForURL(/\/projects\/[^/]+$/);
  const projectId = page.url().split("/projects/")[1];
  await expect(page.getByTestId("ai-off")).toBeVisible();
  await expect(page.getByTestId("chat-send")).toBeDisabled();

  await page.getByTestId("nav-data").click();
  await page.getByTestId("new-table").click();
  await page.getByTestId("table-name").fill("volunteers");
  await page.getByTestId("field-name-0").fill("name");
  await page.getByTestId("add-field").click();
  await page.getByTestId("field-name-1").fill("shifts");
  await page.getByTestId("field-type-1").click();
  await page.getByRole("option", { name: "Number" }).click();
  await page.getByTestId("add-field").click();
  await page.getByTestId("field-name-2").fill("driver");
  await page.getByTestId("field-type-2").click();
  await page.getByRole("option", { name: "Yes/No" }).click();
  await page.getByTestId("table-save").click();
  await page.getByTestId("add-record").click();
  await page.getByTestId("field-name").fill("Amara Okafor");
  await page.getByTestId("field-shifts").fill("12");
  await page.getByTestId("field-driver").click();
  await page.getByTestId("record-save").click();
  await expect(page.getByTestId("record-row").filter({ hasText: "Amara Okafor" })).toBeVisible();
  await page.getByTestId("perm-read").click();
  await expect(page.getByTestId("perm-read")).toBeChecked();
  await page.close();

  await runtime.restart();

  page = await (await runtime.context("member")).newPage();
  await page.goto("/");
  await expect(page.getByTestId("project-row").filter({ hasText: /contact list/i })).toBeVisible();
  await page.goto(`/projects/${projectId}`);
  await expect(page.getByTestId("chat-message").first()).toContainText("contact list for the volunteers");
  await page.goto(`/projects/${projectId}/data`);
  await page.getByTestId("table-tab").filter({ hasText: "volunteers" }).click();
  const row = page.getByTestId("record-row").filter({ hasText: "Amara Okafor" });
  await expect(row).toContainText("12");
  await expect(row).toContainText("Yes");
  await expect(page.getByTestId("perm-read")).toBeChecked();
  await expect(page.getByTestId("perm-create")).not.toBeChecked();
  console.log("persistence: ok");
} finally {
  await runtime.close();
}
