import { expect, test, type Page } from "@playwright/test";
import { quizzes } from "../../lib/catalog";
import { report, questions } from "../../app/readiness/engine";
import { createPlan } from "../../app/roadmap/plan";

const owner = "learner-1";
const id = quizzes[0].id;
const legacy = { category: "Other", note: "My browser draft", resolved: false };
const plan = createPlan(report(questions.map(q => q.answer)), 7, 1);

function fixture() {
  const rows = new Map<string, { revision: string; item_key: string; payload: unknown }>();
  let counter = 0;
  return async (page: Page) => {
    await page.route("**/fixture-study", async route => {
      const { op, where, row } = JSON.parse(route.request().postData()!);
      expect(op === "insert" ? row.learner_id : where.learner_id).toBe(owner);
      const key = op === "insert" ? row.item_key : where.item_key;
      const previous = rows.get(key);
      if (op === "read") {
        const data = [...rows.values()].filter(r => key === "note:%" ? r.item_key.startsWith("note:") : r.item_key === key);
        return route.fulfill({ json: { data } });
      }
      if (op === "insert" ? !!previous : !previous || previous.revision !== where.revision) {
        return route.fulfill({ json: { data: [] } });
      }
      if (op === "delete") rows.delete(key);
      else rows.set(key, { revision: String(++counter), item_key: key, payload: row.payload });
      await route.fulfill({ json: { data: [rows.get(key) ?? previous] } });
    });
  };
}

test("notes move only on save, survive a new session and reject stale edits", async ({ page, browser }) => {
  const connect = fixture();
  const second = await browser.newPage({ baseURL: "http://127.0.0.1:3201" });
  await connect(page);
  await connect(second);
  await page.goto("/account?signed-in");
  await page.evaluate(({ id, legacy }) => localStorage.setItem("openflow.mistakes.v1:learner-1:" + id, JSON.stringify(legacy)), { id, legacy });
  await page.goto("/mistakes?signed-in");
  await expect(page.getByText("Browser-only note. Edit and save to move it to your account.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit note" }).click();
  await page.locator("textarea").fill("Account correction");
  await page.getByRole("button", { name: "Save mistake" }).click();
  await expect(page.getByText("Account correction")).toBeVisible();
  await second.goto("/mistakes?signed-in");
  await expect(second.getByText("Account correction")).toBeVisible();
  await second.getByRole("button", { name: "Edit note" }).click();
  await second.locator("textarea").fill("Unsaved draft");
  await page.getByRole("button", { name: "Mark resolved" }).click();
  await expect(page.getByText("1 resolved")).toBeVisible();
  await second.getByRole("button", { name: "Save mistake" }).click();
  await expect(second.getByText(/changed on another device/)).toBeVisible();
  await expect(second.locator("textarea")).toHaveValue("Unsaved draft");
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(page.getByText("0 saved")).toBeVisible();
  await second.close();
});

test("saved plan checkmarks transfer and stale writes cannot erase them", async ({ page, browser }) => {
  const connect = fixture();
  const second = await browser.newPage({ baseURL: "http://127.0.0.1:3201" });
  await connect(page);
  await connect(second);
  await page.goto("/account?signed-in");
  await page.evaluate(p => localStorage.setItem("openflow.roadmap.v1:learner-1", JSON.stringify(p)), plan);
  await page.goto("/roadmap?signed-in");
  await page.getByRole("button", { name: "Save plan to account" }).click();
  await expect(page.getByText(/Saved to your account/)).toBeVisible();
  await second.goto("/roadmap?signed-in");
  await expect(second.getByText("0 of 7 days complete")).toBeVisible();
  await page.getByLabel("Complete day 1").click();
  await expect(page.getByText("1 of 7 days complete")).toBeVisible();
  await second.getByLabel("Complete day 2").click();
  await expect(second.getByText(/changed on another device/)).toBeVisible();
  await second.getByRole("button", { name: "Reload roadmap" }).click();
  await expect(second.getByLabel("Complete day 1")).toBeChecked();
  await expect(second.getByLabel("Complete day 2")).not.toBeChecked();
  await second.close();
});

test("account mission order survives a fresh browser without guest storage", async ({ page, browser }) => {
  const connect = fixture();
  const other = await browser.newPage({ baseURL: "http://127.0.0.1:3201" });
  for (const device of [page, other]) {
    await connect(device);
    await device.addInitScript(() => sessionStorage.setItem("fixture-session", "signed-in"));
    await device.route("**/fixture-evidence", route => route.fulfill({ json: [] }));
    await device.route("**/fixture-reviews", route => {
      const { answers, name, where } = route.request().postDataJSON();
      const data = name ? "2099-12-23" : answers || where?.exercise_id ? []
        : [{ exercise_id: id, due_date: "2020-01-01" }];
      return route.fulfill({ json: { data } });
    });
    await device.goto("/study?signed-in");
  }
  await page.getByRole("region", { name: "Personalised daily mission" }).getByRole("combobox").selectOption("5");
  await page.getByRole("button", { name: "Start mission" }).click();
  await expect(page).toHaveURL(/mission=/);
  await page.getByRole("radio", { name: quizzes[0].options[quizzes[0].answer], exact: true }).check();
  await page.getByRole("button", { name: "Check answer" }).click();
  await page.getByRole("button", { name: "Next in mission" }).click();
  await expect(page).not.toHaveURL(new RegExp("/practice/" + id + "[?]"));
  const resumedUrl = page.url();
  await other.reload();
  await expect(other.getByRole("button", { name: "Resume mission" })).toBeVisible();
  await expect(other.getByText(/1 \/ 5 today/)).toBeVisible();
  expect(await other.evaluate(() => localStorage.getItem("openflow.daily-mission.v1"))).toBeNull();
  await other.getByRole("button", { name: "Resume mission" }).click();
  await expect(other).toHaveURL(resumedUrl);
  await other.close();
});

test("account bookmarks stay separate from guests and reject stale device edits", async ({ page, browser }) => {
  const connect = fixture();
  const other = await browser.newPage({ baseURL: "http://127.0.0.1:3201" });
  for (const device of [page, other]) {
    await connect(device);
    await device.route("**/fixture-reviews", route => route.fulfill({ json: { data: [] } }));
  }
  await page.goto("/study");
  await page.getByText("Choose exercises to bookmark").click();
  await page.locator("details input[type=checkbox]").first().check();
  const guest = await page.evaluate(() => localStorage.getItem("openflow.study.bookmarks.v1"));
  expect(JSON.parse(guest!)).toHaveLength(1);
  await page.goto("/study?signed-in");
  await expect(page.getByText("No bookmarks yet.")).toBeVisible();
  await page.getByText("Choose exercises to bookmark").click();
  await page.locator("details input[type=checkbox]").nth(1).click();
  const remove = (device: Page) => device.getByRole("button", { name: /^Remove bookmark:/ });
  await expect(remove(page)).toHaveCount(1);
  await other.goto("/study?signed-in");
  await expect(remove(other)).toHaveCount(1);
  await remove(page).click();
  await expect(remove(page)).toHaveCount(0);
  await remove(other).click();
  await expect(other.getByText(/changed on another device/)).toBeVisible();
  await expect(remove(other)).toHaveCount(1);
  await other.getByRole("button", { name: "Reload bookmarks" }).click();
  await expect(other.getByText("No bookmarks yet.")).toBeVisible();
  expect(await other.evaluate(() => localStorage.getItem("openflow.study.bookmarks.v1"))).toBeNull();
  await page.goto("/study");
  await expect(remove(page)).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem("openflow.study.bookmarks.v1"))).toBe(guest);
  await other.close();
});

test("failed account saves leave the last confirmed bookmarks visible", async ({ page }) => {
  await page.route("**/fixture-reviews", route => route.fulfill({ json: { data: [] } }));
  await page.route("**/fixture-study", route => {
    const { op, where } = route.request().postDataJSON();
    const data = where.item_key === "bookmarks" ? [{ item_key: "bookmarks", revision: "v1", payload: { ids: [id] } }] : [];
    return route.fulfill({ json: op === "read" ? { data } : { error: { code: "unavailable" } } });
  });
  await page.goto("/study?signed-in");
  const remove = page.getByRole("button", { name: /^Remove bookmark:/ });
  await remove.click();
  await expect(page.getByText(/Save failed/)).toBeVisible();
  await expect(remove).toBeEnabled();
});

test("switching accounts does not expose the previous learner's bookmarks", async ({ page }) => {
  await page.route("**/fixture-reviews", route => route.fulfill({ json: { data: [] } }));
  await page.route("**/fixture-study", route => {
    const { where } = route.request().postDataJSON();
    const data = where.learner_id === owner && where.item_key === "bookmarks"
      ? [{ item_key: "bookmarks", revision: "v1", payload: { ids: [id] } }] : [];
    return route.fulfill({ json: { data } });
  });
  await page.goto("/study?signed-in");
  await expect(page.getByRole("button", { name: /^Remove bookmark:/ })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("fixture-learner", "learner-2"));
  await page.reload();
  await expect(page.getByText("No bookmarks yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove bookmark:/ })).toHaveCount(0);
});
