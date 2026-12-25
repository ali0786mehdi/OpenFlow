import { expect, test } from "@playwright/test";
import { catalog, quizzes } from "../../lib/catalog";

const drills = catalog.filter(q => "referenceSql" in q);

test("SQL drills stay out of the timed quiz pool", () => {
  expect(drills.map(q => q.id)).toEqual(expect.arrayContaining(["sql-lab-scores", "sql-empty-workshops"]));
  const quizIds = quizzes.map(q => q.id);
  for (const drill of drills) {
    expect(quizIds).not.toContain(drill.id);
  }
  expect(quizzes.some(q => q.id === "sql-join")).toBe(true);
});

for (const drill of drills) {
  test(drill.id + " is discoverable and keeps only self-solved progress", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const library = "/dashboard?track=CS%20fundamentals&q=sql";
    await page.goto(library);
    const link = page.getByRole("link", { name: new RegExp(drill.title) });
    await link.click();
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(page.getByRole("table").getByRole("columnheader")).toHaveText(drill.expectedColumns);
    await expect(page.getByRole("cell")).toHaveText(drill.expectedRows.flat().map(String));
    await page.getByLabel("Your SQL query").fill("SELECT 1");
    const reference = page.getByText(drill.referenceSql, { exact: true });
    await expect(reference).toBeHidden();
    await page.getByText("Reference SQL and explanation").press("Enter");
    await expect(reference).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const mark = page.getByRole("button", { name: "Mark self-solved" });
    const undo = page.getByRole("button", { name: "Undo self-solved" });
    await mark.click();
    await expect(undo).toBeVisible();
    await page.goto(library);
    await expect(link).toContainText("Self-solved");
    await link.click();
    await expect(page.getByLabel("Your SQL query")).toHaveValue("");
    await undo.click();
    await expect(mark).toBeVisible();
    await page.reload();
    await expect(mark).toBeEnabled();
  });
}
