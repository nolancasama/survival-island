import { expect, test, type Page } from "@playwright/test";
import { boot, firstNode, goTo, hook, promptOpen, startGame, state, tap, waitFor } from "./helpers";

interface SpeechControls {
  __speech: { hold: boolean; starts: number };
  __recognitions: Array<{ result(text: string, isFinal?: boolean): void; error(error: string): void; end(): void }>;
  __tts: {
    spoken: string[]; hold: boolean; holdCancel: boolean; pending: number; cancelling: number; startsWhileSpeaking: number;
    finish(): void; finishCancel(): void;
  };
}

async function holdRecognition(page: Page) {
  await page.evaluate(() => { (window as unknown as SpeechControls).__speech.hold = true; });
}

async function beginRecording(page: Page): Promise<number> {
  const before = await page.evaluate(() => (window as unknown as SpeechControls).__speech.starts);
  await page.getByTestId("mic").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as SpeechControls).__speech.starts)).toBe(before + 1);
  await waitFor(page, (s) => s.prompt?.status === "listening");
  return before;
}

async function deliver(page: Page, index: number, event: { text?: string; final?: boolean; error?: string; end?: boolean }) {
  await page.evaluate(({ index: i, event: e }) => {
    const rec = (window as unknown as SpeechControls).__recognitions[i];
    if (e.text !== undefined) rec.result(e.text, e.final ?? true);
    if (e.error) rec.error(e.error);
    if (e.end) rec.end();
  }, { index, event });
}

async function expectNoAttempts(page: Page) {
  const p = (await state(page)).prompt!;
  expect(p.misses).toBe(0);
  expect(p.buttons).toBe(false);
}

test("missing microphone shows startup teacher warning, without student mode choices", async ({ page }) => {
  const errors = await boot(page);
  await expect(page.getByTestId("mode-speak")).toHaveCount(0);
  await expect(page.getByTestId("mode-tap")).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as { __micUnavailable: boolean }).__micUnavailable = true; });
  await page.getByTestId("start").click();
  await expect(page.getByTestId("mic-startup-overlay")).toBeVisible();
  await expect(page.getByText("Please ask your teacher for help.")).toBeVisible();
  await page.getByTestId("mic-retry").click();
  await expect(page.getByTestId("mic-startup-overlay")).toBeVisible();
  await page.getByTestId("teacher-options").click();
  await page.getByTestId("teacher-tap").click();
  await expect(page.getByTestId("mic-startup-overlay")).toHaveCount(0);
  await waitFor(page, (s) => s.prompt !== null && s.prompt.buttons);
  expect((await state(page)).micState).toBe("blocked");
  expect(errors).toEqual([]);
});

test("retry after connecting a microphone resumes speaking", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => { (window as unknown as { __micUnavailable: boolean }).__micUnavailable = true; });
  await page.getByTestId("start").click();
  await expect(page.getByTestId("mic-startup-overlay")).toBeVisible();
  await page.evaluate(() => { (window as unknown as { __micUnavailable: boolean }).__micUnavailable = false; });
  await page.getByTestId("mic-retry").click();
  await expect(page.getByTestId("mic-startup-overlay")).toHaveCount(0);
  await waitFor(page, (s) => s.prompt !== null && !s.prompt.buttons);
  expect((await state(page)).micState).toBe("ready");
  expect(errors).toEqual([]);
});

test("the teacher options start closed every time the warning appears in a session", async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => { (window as unknown as { __micUnavailable: boolean }).__micUnavailable = true; });
  for (let round = 0; round < 2; round++) {
    await page.getByTestId("start").click();
    await expect(page.getByTestId("mic-startup-overlay")).toBeVisible();
    await expect(page.getByTestId("teacher-tap")).toHaveCount(0);
    await page.getByTestId("teacher-options").click();
    await page.getByTestId("teacher-tap").click();
    await expect(page.getByTestId("mic-startup-overlay")).toHaveCount(0);
    await waitFor(page, (s) => s.prompt !== null && s.prompt.buttons);
    // Back to the title for a second start (as a teacher does between classes).
    await tap(page, "hungry");
    await waitFor(page, (s) => s.mode === "explore");
    await page.getByTestId("btn-settings").click();
    await page.getByTestId("settings-title").click();
    await waitFor(page, (s) => s.screen === "title");
  }
  expect(errors).toEqual([]);
});

test("rapid microphone toggles and Cancel never count, and stale callbacks cannot affect a new session", async ({ page }) => {
  const errors = await boot(page);
  await page.getByTestId("start").click();
  await waitFor(page, promptOpen);
  await holdRecognition(page);
  // The opening story prompt is mandatory: recording can be cancelled, the prompt cannot.
  await expect(page.getByTestId("prompt-close")).toHaveCount(0);
  for (let i = 0; i < 4; i++) {
    await beginRecording(page);
    await expect(page.getByTestId("prompt-cancel")).toBeVisible();
    await expect(page.getByTestId("replay")).toBeDisabled();
    await page.getByTestId("mic").click();
    await waitFor(page, (s) => s.prompt?.status === "ready");
  }
  await expectNoAttempts(page);
  const current = await beginRecording(page);
  // Simulate native result/error/end events that were queued before an old abort.
  await deliver(page, 0, { text: "I'm hungry", error: "not-allowed", end: true });
  expect((await state(page)).prompt?.status).toBe("listening");
  expect((await state(page)).micState).toBe("ready");
  await expectNoAttempts(page);
  await page.getByTestId("prompt-cancel").click();
  await waitFor(page, (s) => s.prompt?.status === "ready");
  await deliver(page, current, { text: "I'm hungry", end: true });
  await expectNoAttempts(page);
  await beginRecording(page);
  await page.keyboard.press("Escape");
  await waitFor(page, (s) => s.prompt?.status === "ready");
  await expect(page.getByTestId("prompt")).toBeVisible();
  await expectNoAttempts(page);
  expect(errors).toEqual([]);
});

test("silence, recognition errors, interim-only and letter-free results do not count as attempts", async ({ page }) => {
  const errors = await boot(page);
  await page.getByTestId("start").click();
  await waitFor(page, promptOpen);
  await holdRecognition(page);
  const outcomes = [
    { end: true },
    { error: "no-speech", end: true },
    { error: "aborted", end: true },
    { error: "network", end: true },
    { error: "language-not-supported", end: true },
    { text: "", end: true },
    { text: "123 !!!", end: true },
    { text: "banana", final: false, end: true },
    // An error invalidates even a final word result from the same session.
    { text: "banana", error: "network", end: true }
  ];
  for (const outcome of outcomes) {
    const index = await beginRecording(page);
    await deliver(page, index, outcome);
    await waitFor(page, (s) => s.prompt?.status === "ready");
    await expectNoAttempts(page);
  }
  expect(errors).toEqual([]);
});

test("only final wrong spoken answers reveal choices; targets are voiced only by the manual speaker", async ({ page }) => {
  const errors = await boot(page);
  await startGame(page);
  await holdRecognition(page);
  await page.evaluate(() => { (window as unknown as SpeechControls).__tts.spoken = []; });
  await goTo(page, await firstNode(page, "wood"));
  await page.keyboard.press("KeyE");
  await waitFor(page, promptOpen);
  for (let misses = 1; misses <= 3; misses++) {
    const index = await beginRecording(page);
    // No minimum recording duration: deliver a final wrong answer immediately.
    await deliver(page, index, { text: "banana", end: true });
    await waitFor(page, (s, n) => s.prompt?.misses === n, 10_000, misses);
    expect((await state(page)).prompt?.buttons).toBe(misses === 3);
    expect(await page.evaluate(() => (window as unknown as SpeechControls).__tts.spoken)).toEqual([]);
  }
  expect((await state(page)).bag.wood ?? 0).toBe(0);
  await page.getByTestId("replay").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as SpeechControls).__tts.spoken)).toEqual(["Get the wood."]);
  await tap(page, "getWood");
  expect((await state(page)).bag.wood).toBe(1);
  expect(errors).toEqual([]);
});

test("recording waits for speech cancellation, and results delivered during game speech are ignored", async ({ page }) => {
  const errors = await boot(page);
  await page.getByTestId("start").click();
  await waitFor(page, promptOpen);
  await holdRecognition(page);
  await page.evaluate(() => {
    const t = (window as unknown as SpeechControls).__tts;
    t.finish();
    t.hold = true;
    t.holdCancel = true;
  });
  await page.getByTestId("replay").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as SpeechControls).__tts.pending)).toBe(1);
  const before = await page.evaluate(() => (window as unknown as SpeechControls).__speech.starts);
  await page.getByTestId("mic").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as SpeechControls).__tts.cancelling)).toBe(1);
  expect(await page.evaluate(() => (window as unknown as SpeechControls).__speech.starts)).toBe(before);
  await expect(page.getByTestId("replay")).toBeDisabled();
  await page.evaluate(() => (window as unknown as SpeechControls).__tts.finishCancel());
  await expect.poll(() => page.evaluate(() => (window as unknown as SpeechControls).__speech.starts)).toBe(before + 1);
  expect(await page.evaluate(() => (window as unknown as SpeechControls).__tts.startsWhileSpeaking)).toBe(0);
  await hook(page, "speech", "A game line is playing.");
  await expect.poll(() => page.evaluate(() => (window as unknown as SpeechControls).__tts.pending)).toBe(1);
  await deliver(page, before, { text: "I'm hungry", error: "not-allowed", end: true });
  await waitFor(page, (s) => s.prompt?.status === "ready");
  await expectNoAttempts(page);
  expect((await state(page)).micState).toBe("ready");
  await page.evaluate(() => (window as unknown as SpeechControls).__tts.finish());
  expect(errors).toEqual([]);
});

test.describe("touch prompt controls", () => {
  test.use({ hasTouch: true });

  test("Close and Escape cancel interaction prompts without gathering or completing anything", async ({ page }) => {
    const errors = await boot(page);
    await startGame(page);
    const wood = await firstNode(page, "wood");
    const before = await state(page);
    for (const method of ["touch", "keyboard", "escape"] as const) {
      await goTo(page, wood);
      await page.keyboard.press("KeyE");
      await waitFor(page, promptOpen);
      await expect(page.getByTestId("prompt-close")).toBeVisible();
      if (method === "touch") {
        await holdRecognition(page);
        await beginRecording(page);
        await page.getByTestId("prompt-cancel").tap();
        await waitFor(page, (s) => s.prompt?.status === "ready");
        await expectNoAttempts(page);
        await page.getByTestId("prompt-close").tap();
      } else if (method === "keyboard") {
        await page.getByTestId("prompt-close").focus();
        await page.keyboard.press("Enter");
      } else {
        await page.keyboard.press("Escape");
      }
      await waitFor(page, (s) => s.mode === "explore" && s.prompt === null);
      const after = await state(page);
      expect(after.bag).toEqual(before.bag);
      expect(after.quest.done).toEqual(before.quest.done);
      expect(after.said).toEqual(before.said);
      expect(after.taken).not.toContain(wood);
    }
    expect(errors).toEqual([]);
  });
});
