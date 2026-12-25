import { test, expect } from "@playwright/test";
import { catalog, isDrill } from "../../lib/catalog";
import { dailyMission, skillProfile } from "../../lib/learning-insights";

test("skill analytics distinguish unseen, missed, and self-reported work", () => {
  const quiz = catalog.find(q => !isDrill(q))!;
  if (isDrill(quiz)) throw new Error("Expected quiz");
  const drill = catalog.find(isDrill)!;
  const wrong = (quiz.answer + 1) % quiz.options.length;
  const answers = { [quiz.id]: wrong, [drill.id]: true } as const;
  const profile = skillProfile(answers);
  expect(profile.reduce((n, t) => n + t.total, 0)).toBe(catalog.length);
  expect(profile.reduce((n, t) => n + t.solved, 0)).toBe(1);
  expect(profile.find(t => t.track === quiz.track && t.topic === quiz.topic)?.quizAccuracy).toBe(0);
  expect(dailyMission(answers, 3)[0].question.id).toBe(quiz.id);
  expect(dailyMission(answers, 3).some(x => x.question.id === drill.id)).toBe(false);
  expect(dailyMission(answers, 0)).toEqual([]);
  expect(new Set(dailyMission({}, 10).map(x => x.question.id)).size).toBe(10);
});
test("study tools expose topic profile and adjustable mission on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/study");
  const profile = page.getByRole("region", { name: "Skill DNA" });
  await expect(profile.locator("progress")).toHaveCount(6);
  await profile.getByRole("button", { name: "Show all topics" }).click();
  await expect(profile.locator("progress")).toHaveCount(skillProfile({}).length);
  const mission = page.getByRole("region", { name: "Personalised daily mission" });
  await expect(mission.getByRole("listitem")).toHaveCount(3);
  await mission.getByRole("combobox").selectOption("5");
  await expect(mission.getByRole("listitem")).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("a due quiz leads a fixed mobile mission that resumes and finishes once", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.clock.setFixedTime(new Date(2026, 11, 23, 12));
  const due = catalog.filter(q => !isDrill(q)).slice(-3);
  await page.goto("/dashboard");
  await page.evaluate(ids => localStorage.setItem("openflow.study.review-queue.v1",
    JSON.stringify(ids.map(id => ({ id, dueDate: "2026-01-01", streak: 0 })))), due.map(q => q.id));
  await page.reload();
  await page.getByRole("button", { name: "Start mission" }).click();
  for (const [index, quiz] of due.entries()) {
    if (isDrill(quiz)) throw new Error("Expected quiz");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(quiz.title);
    if (index === 1) {
      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Resume mission" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(quiz.title);
    }
    const advance = page.getByRole("button", { name: index === 2 ? "Finish mission" : "Next in mission" });
    await expect(advance).toBeDisabled();
    await page.getByRole("radio").nth(quiz.answer).check();
    await page.getByRole("button", { name: "Check answer" }).click();
    await advance.click();
  }
  await expect(page.getByText(/Mission complete\./)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/3 \/ 3 today · Missions completed in the last 7 days · 1/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start mission" })).toHaveCount(0);
});
