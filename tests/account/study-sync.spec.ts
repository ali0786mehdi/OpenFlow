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
  await expect(page.getByText(/Browser-only note/)).toBeVisible();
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
  await page.getByRole("radio").nth(quizzes[0].answer).check();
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
