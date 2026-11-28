import { expect, test } from "@playwright/test";
import { FINALE_CAVE_DAY, FINALE_ESCAPE_DAY } from "../../src/game/logic/quest";
import { boot, state, waitFor } from "./helpers";

test("the day picker is hidden without ?debug=1", async ({ page }) => {
  const errors = await boot(page);
  await expect(page.getByTestId("start")).toBeVisible();
  await expect(page.getByTestId("debug-days")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("?debug=1: a day button starts that day's morning after the microphone check", async ({ page }) => {
  const errors = await boot(page, "&debug=1");
  const picker = page.getByTestId("debug-days");
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("button")).toHaveCount(11);
  for (let day = 1; day <= 9; day++) await expect(picker.getByTestId(`debug-day-${day}`)).toBeVisible();
  await expect(picker.getByTestId(`debug-day-${FINALE_CAVE_DAY}`)).toContainText("Finale: Discover");
  await expect(picker.getByTestId(`debug-day-${FINALE_ESCAPE_DAY}`)).toContainText("Finale: Escape");
  await page.evaluate(() => { (window as unknown as { __micUnavailable: boolean }).__micUnavailable = true; });
  await picker.getByTestId("debug-day-5").click();
  await expect(page.getByTestId("mic-startup-overlay")).toBeVisible();
  await page.getByTestId("teacher-options").click();
  await page.getByTestId("teacher-tap").click();
  await waitFor(page, (s) => s.day === 5 && s.step === "grove" && s.screen === "game" && s.mode === "explore" && !s.line && !s.prompt, 45_000);
  const s = await state(page);
  expect(s.radioTried).toBe(false);
  expect(s.rescued).toBe(false);
  expect(s.buildings.some((b) => b.type === "storage")).toBe(true);
  expect(s.known).toContain("putHere");
  expect(errors).toEqual([]);
});

for (const finale of [
  { day: FINALE_CAVE_DAY, title: "Discover", step: "torch" },
  { day: FINALE_ESCAPE_DAY, title: "Escape", step: "cliff" }
] as const) {
  test(`?debug=1: Finale ${finale.title} starts after Chapter 3`, async ({ page }) => {
    const errors = await boot(page, "&debug=1");
    await page.getByTestId(`debug-day-${finale.day}`).click();
    await waitFor(page, (s, a) => s.day === a.day && s.step === a.step && s.screen === "game"
      && (a.step === "torch" ? s.prompt?.question === "Can you make a torch?" : s.mode === "explore" && !s.line && !s.prompt), 45_000, finale);
    const s = await state(page);
    expect(s.freePlay).toBe(false);
    expect(s.chapterThree.tankFilled).toBe(true);
    expect(s.enteredCave).toBe(finale.day === FINALE_ESCAPE_DAY);
    expect(s.bag.radio ?? 0).toBe(finale.day === FINALE_ESCAPE_DAY ? 1 : 0);
    expect(errors).toEqual([]);
  });
}
