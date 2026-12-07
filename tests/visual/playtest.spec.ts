import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { boot, hook, state, tap, waitFor } from "../e2e/helpers";

/**
 * Evidence for the 2026-12-07 playtest fixes (Tier 2, visual): the empty rain
 * catcher site right after placement, and the guided Day 7 bucket test (a
 * miss, then a hit). Screenshots go to .tmp/shots/playtest/; the semantic
 * assertions only guard that each picture shows the intended moment.
 */
const out = ".tmp/shots/playtest";

async function settle(page: Page, seconds = 0.4) {
  const t = (await state(page)).time;
  await waitFor(page, (s, until) => s.time > until, 20_000, t + seconds);
}

test("Day 6: the rain catcher site is visible right after placement", async ({ page }) => {
  const errors = await boot(page);
  await mkdir(out, { recursive: true });
  await hook(page, "setMic", false);
  await hook(page, "startDay", 6);
  await waitFor(page, (s) => s.prompt?.question === "How's the weather?", 45_000);
  await tap(page, "raining");
  await waitFor(page, (s) => Boolean(s.prompt?.choices.includes("weNeedWater")));
  await tap(page, "weNeedWater");
  await waitFor(page, (s) => (s.bag.catcher ?? 0) === 1 && s.screen === "game" && s.mode === "explore" && !s.line && !s.prompt, 45_000);
  await hook(page, "setRain", 0);

  await hook(page, "teleport", -1, 13, Math.PI);
  await hook(page, "setCameraYaw", 0);
  await page.getByTestId("slot-catcher").click();
  await waitFor(page, (s) => s.mode === "place" && s.placeOk);
  await page.keyboard.press("KeyE");
  await waitFor(page, (s) => s.buildings.some((b) => b.type === "catcher") && s.screen === "game" && s.mode === "explore" && !s.line && !s.prompt);
  const site = (await state(page)).buildings.find((b) => b.type === "catcher")!;
  expect((site as { parts?: string[] }).parts ?? []).toEqual([]);

  const floor = (await state(page)).player.y;
  for (const [i, at] of [{ x: site.x + 4.5, z: site.z + 5 }, { x: site.x - 5.5, z: site.z + 2 }].entries()) {
    await hook(page, "setCameraShot", { x: at.x, y: floor + 3.2, z: at.z }, { x: site.x, y: floor + 0.4, z: site.z });
    await settle(page);
    await page.screenshot({ path: `${out}/catcher-empty-${i + 1}.png` });
  }
  expect(errors).toEqual([]);
});

test("Day 7: one intake, a fixed bucket, a miss and then a hit", async ({ page }) => {
  const errors = await boot(page);
  await mkdir(out, { recursive: true });
  await hook(page, "setMic", false);
  await hook(page, "startDay", 7);
  await waitFor(page, (s) => s.day === 7 && s.screen === "game" && s.mode === "explore" && !s.line && !s.prompt, 60_000);
  await hook(page, "setChapterThree", { reachedUpper: true, pipePlan: true, kaiStage: "upper" });
  // Poles come from the fallen bamboo, as in play.
  await hook(page, "goTo", "tangle");
  await waitFor(page, (s) => s.focus?.id === "tangle");
  await page.keyboard.press("KeyE");
  await waitFor(page, (s) => Boolean(s.prompt?.choices.includes("cutBamboo")) || (s.bag.pole ?? 0) > 0);
  if ((await state(page)).prompt) await tap(page, "cutBamboo");
  await waitFor(page, (s) => (s.bag.pole ?? 0) > 0 && s.screen === "game" && s.mode === "explore" && !s.prompt, 30_000);
  // Kai's "A way down!" line may still be open.
  for (let i = 0; i < 4 && (await state(page)).line; i++) await page.keyboard.press("KeyE");
  const s0 = await state(page);
  await hook(page, "setBuildings", [...s0.buildings, { id: "bShotBucket", type: "bucket", x: -49, z: -9.6, rot: 0, water: 0 }]);

  await hook(page, "goTo", "i:upper");
  await waitFor(page, (s) => s.focus?.id === "i:upper");
  await page.keyboard.press("KeyE");
  await waitFor(page, (s) => s.mode === "pipe" && s.chapterThree.pipe?.kind === "lay");
  const floor = (await state(page)).player.y;
  const shot = async (name: string) => {
    await hook(page, "setCameraShot", { x: -47.5, y: floor + 3.6, z: -4.2 }, { x: -51, y: floor, z: -9 });
    await settle(page, 0.8);
    await page.screenshot({ path: `${out}/${name}.png` });
  };

  // A miss: one direction beside the bucket.
  await hook(page, "setPipeDir", 6);
  await waitFor(page, (s) => Boolean(s.chapterThree.plan) && !s.chapterThree.plan!.problem && s.chapterThree.plan!.snap === null);
  await page.getByTestId("pipe-put").click();
  await waitFor(page, (s) => Boolean(s.prompt?.choices.includes("putHere")) || s.chapterThree.water.pipes.length === 1);
  if ((await state(page)).prompt) await tap(page, "putHere");
  await waitFor(page, (s) => s.toasts.includes("The water misses the bucket. Point the pipe at it!"));
  await hook(page, "settleWater");
  await shot("bucket-day7-miss");

  // Take it off and aim at the bucket: it snaps on and fills.
  await page.keyboard.press("Backspace");
  await waitFor(page, (s) => s.chapterThree.water.pipes.length === 0);
  await hook(page, "setPipeDir", 5);
  await waitFor(page, (s) => s.chapterThree.plan?.snap?.kind === "container");
  await page.getByTestId("pipe-put").click();
  await waitFor(page, (s) => Boolean(s.prompt?.choices.includes("connect")) || s.chapterThree.water.pipes.length === 1);
  if ((await state(page)).prompt) await tap(page, "connect");
  await waitFor(page, (s) => s.chapterThree.water.pipes.length === 1);
  await hook(page, "settleWater");
  await waitFor(page, (s) => (s.chapterThree.fills.bShotBucket ?? 0) > 0);
  await shot("bucket-day7-hit");
  expect(errors).toEqual([]);
});
