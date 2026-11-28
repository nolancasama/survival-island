// Visual check: plays Chapter 1, the Chapter 2 morning, the developer Finale and a classroom pass.
// Usage: node scripts/shots.mjs [baseUrl] [viewport WxH] [--touch] [--tap]
//   --tap: play in mic-free mode (tap the sentences)
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const base = process.argv[2] ?? "http://127.0.0.1:4174/";
const [vw, vh] = (process.argv[3] ?? "1366x768").split("x").map(Number);
const touch = process.argv.includes("--touch");
const tap = process.argv.includes("--tap");
const swiftshader = process.env.CB_SWIFTSHADER === "1";
const outDir = path.join(root, ".tmp", swiftshader ? "shots-swiftshader" : "shots");
fs.mkdirSync(outDir, { recursive: true });

const stubsSrc = fs.readFileSync(path.join(root, "tests", "e2e", "stubs.ts"), "utf8");
const stubs = stubsSrc.slice(stubsSrc.indexOf("`") + 1, stubsSrc.lastIndexOf("`"));

let server;
let browser;
const stop = async () => {
  try { await browser?.close(); } finally {
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      const exited = new Promise((resolve) => server.once("exit", resolve));
      server.kill();
      await exited;
    }
  }
};
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => { void stop().finally(() => process.exit(1)); });
}
try {
if (!process.argv[2]) {
  server = spawn(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "preview", "--host", "127.0.0.1", "--port", "4174", "--strictPort"], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
  let output = "";
  server.stdout.on("data", (chunk) => { process.stdout.write(chunk); output += chunk.toString(); });
  let serverError;
  server.once("error", (error) => { serverError = error; });
  const deadline = Date.now() + 60_000;
  while (true) {
    if (serverError) throw serverError;
    if (server.exitCode !== null || server.signalCode !== null) throw new Error("Preview server exited before becoming ready");
    try { if (output.includes("Local:") && (await fetch(base)).ok) break; } catch { /* Wait for the preview to listen. */ }
    if (Date.now() >= deadline) throw new Error("Preview server did not become ready");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
browser = await chromium.launch({
  channel: "chromium",
  args: [...(swiftshader ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : []), "--autoplay-policy=no-user-gesture-required"]
});
const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, hasTouch: touch, isMobile: false });
const page = await context.newPage();
const renderer = await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
  const ext = gl?.getExtension("WEBGL_debug_renderer_info");
  return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "not available";
});
console.log(`[WebGL UNMASKED_RENDERER] ${renderer}`);
const logs = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") logs.push(`[${m.type()}] ${m.text()}`);
});
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.addInitScript(stubs);

const tag = `${vw}x${vh}${touch ? "-touch" : ""}${tap ? "-tap" : ""}`;
let n = 0;
const shot = async (name) => {
  const file = path.join(outDir, `${tag}-${String(++n).padStart(2, "0")}-${name}.png`);
  await page.screenshot({ path: file });
  console.log("saved", path.relative(root, file));
};
const st = () => page.evaluate(() => window.__si.state());
const waitFor = (fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout });
const waitMode = (mode) => waitFor((m) => window.__si.state().mode === m, mode);
const waitLine = () => waitFor(() => window.__si.state().line !== null, null);
const waitPrompt = () => waitFor(() => { const p = window.__si.state().prompt; return p !== null && p.status !== "correct"; }, null);
const next = async () => {
  await waitLine();
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(150);
};
/** Answer the open prompt: speak (stubbed) or tap the right choice. */
const answer = async (sayText, choiceId) => {
  await waitPrompt();
  if (tap) {
    await page.locator(`[data-testid=choice][data-id=${choiceId}]`).click();
  } else {
    await page.evaluate((s) => (window.__speech.say = s), sayText);
    await page.keyboard.press("Space");
  }
  await waitFor(() => { const p = window.__si.state().prompt; return p === null || p.status === "correct"; }, null);
  await page.waitForTimeout(800);
};
const goTo = async (id) => {
  await page.evaluate((x) => window.__si.goTo(x), id);
  await page.waitForTimeout(400);
};

await page.goto(`${base}?e2e=1&seed=3`);
await page.waitForTimeout(3000);
if (tap) await page.evaluate(() => { window.__micUnavailable = true; });
await shot("title");

await page.getByTestId("start").click();
if (tap) {
  await page.getByTestId("mic-startup-overlay").waitFor();
  await page.getByTestId("teacher-options").click();
  await page.getByTestId("teacher-tap").click();
}
await waitLine();
await page.waitForTimeout(900);
await shot("intro-where-am-i");
await next();
await next();
await waitPrompt();
await page.waitForTimeout(500);
await shot("hungry-prompt");
await answer("I'm hungry", "hungry");
await waitMode("explore");
await page.waitForTimeout(700);
await shot("beacons");

// Walk a little.
await page.keyboard.down("KeyW");
await page.waitForTimeout(800);
await page.keyboard.up("KeyW");
await page.waitForTimeout(400);
await shot("walked");
console.log("perf (beach view):", JSON.stringify(await page.evaluate(() => window.__si.perf())));

// Coconut.
await goTo("coconut-1");
await shot("near-coconut");
await page.keyboard.press("KeyE");
await waitPrompt();
await page.waitForTimeout(500);
await shot("get-coconut-prompt");
await answer("get the coconut", "getCoconut");
await shot("got-coconut");
await page.keyboard.press("KeyF");
await waitPrompt();
await answer("eat the coconut", "eatCoconut");
await shot("ate");

// Kai.
await goTo("kai");
await shot("near-kai");
await page.keyboard.press("KeyE");
await waitLine();
await page.waitForTimeout(1500);
await shot("kai-hi");
await next();
await next();
await waitPrompt();
await page.waitForTimeout(500);
await shot("kai-what-do-you-need");
await answer("I need food", "needFood");
await next();
await next();
await next(); // It's getting dark.
await waitPrompt();
await shot("kai-can-you");
await answer("no I can't", "noICant");
await next();
await next();
await waitLine();
await shot("kai-recipe");
await next();
await waitMode("explore");
await page.waitForTimeout(600);
await shot("after-kai");

// Gather wood and stones (first one spoken, the rest quick).
const gather = async (kind, need, sayText, phrase) => {
  for (let i = 0; i < 6; i++) {
    const s = await st();
    if ((s.bag[kind] ?? 0) >= need) return;
    const id = (await page.evaluate((k) => window.__si.nodes(k), kind))[0];
    await goTo(id);
    await page.keyboard.press("KeyE");
    await page.waitForTimeout(300);
    if ((await st()).prompt) await answer(sayText, phrase);
    await page.waitForTimeout(600);
  }
};
await gather("wood", 3, "get the wood", "getWood");
await shot("wood");
await gather("stone", 2, "get the stone", "getStone");
await shot("stones");

// Crate.
await goTo("crate");
await page.keyboard.press("KeyE");
await answer("open the box", "openBox");
await page.waitForTimeout(500);
await shot("crate");

// Craft.
await page.evaluate(() => window.__si.teleport(1, 6, 0));
await page.waitForTimeout(500);
await page.keyboard.press("KeyC");
await page.waitForTimeout(500);
await shot("craft-menu");
await page.getByTestId("make-campfire").click();
await waitPrompt();
await page.waitForTimeout(400);
await shot("craft-prompt");
await answer("I want to make a campfire", "craftCampfire");
await waitMode("place");
await page.waitForTimeout(600);
await shot("placing");
await page.keyboard.press("KeyE");
await waitMode("explore");
await page.waitForTimeout(600);
await shot("placed");

// Light it.
const b = (await st()).buildings[0];
await goTo(b.id);
await page.keyboard.press("KeyE");
await answer("make a fire", "makeFire");
await page.waitForTimeout(1500);
await shot("fire-lit");
await waitLine();
await page.waitForTimeout(1200);
await shot("celebrate-kai");
await next();
await waitLine();
await page.waitForTimeout(600);
await shot("its-late");
await next();

// Day 1 ends with "I want to sleep." by the fire.
await waitPrompt();
await page.waitForTimeout(500);
await shot("sleep-prompt");
console.log("perf (night, fire):", JSON.stringify(await page.evaluate(() => window.__si.perf())));
await answer("I want to sleep", "sleep");
await waitFor(() => window.__si.state().sleeping, null, 10000);
await page.waitForTimeout(900);
await shot("sleeping");
await waitFor(() => window.__si.state().screen === "dayEnd", null, 30000);
await page.waitForTimeout(1500);
await shot("day1-end");

// Day 2 morning: the day title, then Kai's talk.
await page.getByTestId("next-day").click();
await waitFor(() => window.__si.state().dayTitle === 2, null, 10000);
await page.waitForTimeout(1100);
await shot("day2-title");
await waitLine();
await page.waitForTimeout(900);
await shot("day2-good-morning");
await next();
await next();
await next();
await waitLine();
await page.waitForTimeout(600);
await shot("day2-tree-in-the-way");
await next();
await waitPrompt();
await page.waitForTimeout(500);
await shot("day2-can-you-axe");
await answer("yes I can", "yesICan");
await next(); // Great! Show me!
await waitLine();
await shot("day2-axe-recipe");
await next();
await waitMode("explore");
await page.waitForTimeout(600);
await shot("day2-explore");

/** Click through any scripted lines until play resumes (a line can follow an action after a pause). */
const settle = async () => {
  for (let i = 0; i < 60; i++) {
    const s = await st();
    if (s.line) {
      if (s.line.en.startsWith("Leaves!")) await shot("day2-leaves-discovery");
      await next();
      continue;
    }
    if (s.mode === "explore" && !s.prompt && i > 3) return;
    await page.waitForTimeout(200);
  }
  throw new Error("play did not resume");
};

/** Collect `item` from nodes of `kind` until the bag holds `need` (the first one may be spoken). */
const gatherItem = async (kind, item, need, sayText, phrase) => {
  for (let i = 0; i < 6; i++) {
    const s = await st();
    if ((s.bag[item] ?? 0) >= need) return;
    const id = (await page.evaluate((k) => window.__si.nodes(k), kind))[0];
    await goTo(id);
    await page.keyboard.press("KeyE");
    await page.waitForTimeout(300);
    if ((await st()).prompt) await answer(sayText, phrase);
    await settle();
  }
};

// The stone axe.
await gatherItem("wood", "wood", 2, "get the wood", "getWood");
await gatherItem("stone", "stone", 1, "get the stone", "getStone");
await page.keyboard.press("KeyC");
await page.waitForTimeout(500);
await shot("day2-craft-axe");
await page.getByTestId("make-axe").click();
await answer("I want to make a stone axe", "craftAxe");
await waitMode("explore");

// The fallen palm.
await goTo("fallenTree");
await page.waitForTimeout(300);
await shot("day2-fallen-palm");
await page.keyboard.press("KeyE");
await waitPrompt();
await page.waitForTimeout(400);
await shot("day2-cut-prompt");
await answer("cut the tree", "cutTree");
await page.waitForTimeout(1400);
await shot("day2-forest-opens");
await next(); // Wow! The forest!
await waitMode("explore");

// "I need leaves." with the camera turned to the sea: arrows at the edge point to the forest.
await page.evaluate(() => window.__si.teleport(14, 9, 0));
await page.evaluate(() => window.__si.setCameraYaw(Math.PI));
await page.waitForTimeout(500);
await page.keyboard.press("KeyQ");
await waitPrompt();
await page.waitForTimeout(400);
await shot("day2-needs-menu");
await answer("I need leaves", "needLeaves");
await page.waitForTimeout(800);
await shot("day2-edge-arrows");
await page.evaluate(() => window.__si.setCameraYaw(0.35));

// Leaves: the first discovers the tent.
await gatherItem("leaves", "leaves", 2, "get the leaves", "getLeaves");
await shot("day2-leaves");
await gatherItem("leaves", "leaves", 4, "get the leaves", "getLeaves");
await shot("day2-forest");
console.log("perf (forest):", JSON.stringify(await page.evaluate(() => window.__si.perf())));

// Trees need the axe (+2 wood).
const tree = (await page.evaluate(() => window.__si.nodes("tree")))[0];
await goTo(tree);
await page.waitForTimeout(300);
await shot("day2-tree-label");
await page.keyboard.press("KeyE");
await page.waitForTimeout(260);
await shot("day2-chop");
await waitMode("explore");
await gatherItem("tree", "wood", 4, "cut the tree", "cutTree");

// The shelter: make, place, build.
await page.evaluate(() => window.__si.teleport(9, 9.5, Math.PI));
await page.evaluate(() => window.__si.setCameraYaw(0));
await page.waitForTimeout(500);
await page.keyboard.press("KeyC");
await page.waitForTimeout(500);
await shot("day2-craft-shelter");
await page.getByTestId("make-shelter").click();
await answer("I want to make a tent", "craftShelter");
await waitMode("place");
await waitFor(() => window.__si.state().placeOk, null);
await page.waitForTimeout(400);
await shot("day2-placing-shelter");
await page.keyboard.press("KeyE");
await waitMode("explore");
const frame = (await st()).buildings.find((x) => x.type === "shelter");
await goTo(frame.id);
await page.waitForTimeout(400);
await shot("day2-shelter-frame");
await page.keyboard.press("KeyE");
await answer("build a tent", "buildShelter");
await page.waitForTimeout(1300);
await shot("day2-shelter-built");

// Evening: Kai's line, then night by the clock.
await waitLine();
await page.waitForTimeout(600);
await shot("day2-evening-kai");
await next();
await waitMode("explore");
await page.waitForTimeout(4000);
await shot("day2-evening");
await page.evaluate(() => window.__si.setClock(0.95));
await page.waitForTimeout(800);
await shot("day2-night");
console.log("perf (night, shelter):", JSON.stringify(await page.evaluate(() => window.__si.perf())));
await goTo(frame.id);
await page.waitForTimeout(300);
await shot("day2-sleep-label");
await page.keyboard.press("KeyE");
await answer("I want to sleep", "sleep");
await waitFor(() => window.__si.state().screen === "dayEnd", null, 30000);
await page.waitForTimeout(1500);
await shot("day2-end");

/** New captures require the live semantic state; a missing setup is a harness error. */
const stage = async (name, predicate, arg = null, timeout = 20000) => {
  try {
    await waitFor(predicate, arg, timeout);
  } catch (error) {
    throw new Error(`HARNESS_PRECONDITION_FAILED: ${name}`, { cause: error });
  }
};
/** Wait for the fade and the follow/shot camera to catch up before a new capture. */
const settleStoryCamera = async (seconds = 1.5) => {
  const started = (await st()).time;
  await stage("story fade and camera settled", ([t, delay]) => {
    const s = window.__si.state();
    return s.fade === 0 && s.time >= t + delay;
  }, [started, seconds]);
};
const day3Target = async (id) => {
  await stage(`exploring before approaching ${id}`, () => window.__si.state().mode === "explore");
  await page.evaluate((target) => window.__si.goTo(target), id);
  await stage(`focus on ${id}`, (target) => window.__si.state().focus?.id === target, id);
};
/** Submit without the usual settling delay so the brief action animation can be captured. */
const answerForAnimation = async (sayText, choiceId) => {
  await stage(`prompt offers ${choiceId}`, (id) => {
    const prompt = window.__si.state().prompt;
    return prompt !== null && prompt.status !== "correct" && prompt.choices.includes(id);
  }, choiceId);
  if (tap) {
    await page.locator(`[data-testid=choice][data-id=${choiceId}]`).click();
  } else {
    await page.evaluate((text) => (window.__speech.say = text), sayText);
    await page.keyboard.press("Space");
  }
};
const day3Gather = async (kind, item, need, sentence, phrase) => {
  await stage(`${kind} has enough reachable sources`, ([source, target, required]) => {
    return (window.__si.state().bag[target] ?? 0) >= required || window.__si.nodes(source).length > 0;
  }, [kind, item, need]);
  await gatherItem(kind, item, need, sentence, phrase);
  await stage(`${need} ${item} gathered`, ([target, required]) => (window.__si.state().bag[target] ?? 0) >= required, [item, need]);
};

// Day 3: choose water, then teach both recipes and the bridge.
await page.getByTestId("next-day").click();
await stage("Day 3 title", () => window.__si.state().dayTitle === 3);
await shot("day3-title");
await stage("Day 3 good morning", () => window.__si.state().line?.en === "Good morning!");
await next();
await stage("Kai is thirsty", () => window.__si.state().line?.en === "I'm thirsty.");
await shot("day3-thirsty");
await next();
await stage("Kai explains the broken bridge", () => window.__si.state().line?.en.startsWith("The pond has water and fish."));
await next();
await stage("Day 3 water/fish choice", () => window.__si.state().prompt?.question === "What do you want to do?");
await shot("day3-morning-choice");
await answer("I want to get water", "wantWater");
await stage("coconut carries water", () => window.__si.state().line?.en === "A coconut can carry water!");
await shot("day3-coconut-container");
await next();
await stage("container recipe lesson", () => window.__si.state().line?.en.startsWith("Make a cup"));
await shot("day3-container-recipe");
await next();
await stage("rod recipe lesson", () => window.__si.state().line?.en.startsWith("Make a fishing rod"));
await next();
await stage("boil lesson", () => window.__si.state().line?.en === "Boil the water at the fire before you drink it.");
await shot("day3-boil-lesson");
await next();
await stage("bridge lesson", () => window.__si.state().line?.en === "You need four wood for the bridge.");
await shot("day3-bridge-lesson");
await next();
await stage("Day 3 recipes unlocked", () => {
  const s = window.__si.state();
  return s.mode === "explore" && s.unlocked.includes("container") && s.unlocked.includes("rod");
});
const world = await page.evaluate(() => window.__si.world());

// Build the bridge, using the existing real collection and command flows.
await day3Gather("tree", "wood", 4, "cut the tree", "cutTree");
await day3Target(world.bridge.id);
await page.evaluate(() => window.__si.setCameraFollow(Math.PI / 2, 0.48, 8));
await shot("day3-broken-bridge");
await page.keyboard.press("KeyE");
await stage("bridge command", () => window.__si.state().prompt?.choices.includes("buildBridge"));
await shot("day3-bridge-prompt");
await answerForAnimation("build a bridge", "buildBridge");
await stage("bridge building animation", () => {
  const s = window.__si.state();
  return s.bridgeBuilt && s.action?.kind === "build";
});
await shot("day3-bridge-build");
await stage("bridge complete", () => window.__si.state().mode === "explore" && window.__si.state().quest.done.includes("bridge"));
await shot("day3-built-bridge");

// Make a container, fill it at the shore, and drink from the bag.
await day3Gather("coconut", "coconut", 1, "get the coconut", "getCoconut");
await day3Gather("leaves", "leaves", 2, "get the leaves", "getLeaves");
await page.keyboard.press("KeyC");
await shot("day3-craft-menu");
await page.getByTestId("make-container").click();
await answer("I want to make a cup", "craftContainer");
await stage("cup crafted", () => window.__si.state().bag.container === 1 && window.__si.state().mode === "explore");
const waterSpot = world.waterSpots[1];
await stage("water shore reachable across bridge", (id) => window.__si.reachable(id), waterSpot.id);
await day3Target(waterSpot.id);
await page.evaluate(() => window.__si.setCameraFollow(0.25, 0.5, 8));
await shot("day3-water-shore");
await page.keyboard.press("KeyE");
await answer("get some water", "getWater");
await stage("water collected", () => window.__si.state().counters.gotWater >= 1 && window.__si.state().bag.water >= 1);
await shot("day3-got-water");
// Safe water: collected water is boiled at the fire before it is drunk.
await page.getByTestId("slot-water").click();
await stage("boil-first reminder", () => window.__si.state().toasts.includes("Boil it first! Use a fire."));
await shot("day3-boil-first");
const boilFire = (await st()).buildings.find((b) => b.type === "campfire" && b.lit);
if (!boilFire) throw new Error("HARNESS_PRECONDITION_FAILED: no lit campfire to boil water");
await day3Target(boilFire.id);
await page.keyboard.press("KeyE");
await answer("boil the water", "boilWater");
await stage("water boiled", () => (window.__si.state().bag.boiledWater ?? 0) >= 1 && window.__si.state().mode === "explore");
await shot("day3-boiled-water");
await page.getByTestId("slot-boiledWater").click();
await answerForAnimation("drink the water", "drinkWater");
await stage("drinking animation", () => window.__si.state().counters.drank >= 1 && window.__si.state().action?.kind === "drink");
await shot("day3-drinking");
await stage("drinking complete", () => window.__si.state().mode === "explore" && window.__si.state().action === null);

// Make the rod and wait automatically for the fish to bite.
await day3Gather("tree", "wood", 2, "cut the tree", "cutTree");
if (!(await st()).crateOpened) {
  await day3Target("crate");
  await page.keyboard.press("KeyE");
  await answer("open the box", "openBox");
}
await stage("rope available for rod", () => (window.__si.state().bag.rope ?? 0) >= 1);
await page.keyboard.press("KeyC");
await page.getByTestId("make-rod").click();
await answer("I want to make a fishing rod", "craftRod");
await stage("rod crafted", () => window.__si.state().bag.rod === 1 && window.__si.state().mode === "explore");
// The dock is separated from the water targets, so its focus is unambiguous.
const fishSpot = world.fishSpots[1];
await day3Target(fishSpot.id);
await page.evaluate(() => window.__si.setCameraFollow(Math.PI / 2, 0.45, 7));
await shot("day3-fishing-spot");
await page.keyboard.press("KeyE");
await stage("catch fish prompt", () => window.__si.state().prompt?.choices.includes("catchFish"));
await shot("day3-fishing-prompt");
await answerForAnimation("catch a fish", "catchFish");
await stage("fishing wait with bobber", () => window.__si.state().fishing?.phase === "wait");
await shot("day3-fishing-bobber");
await stage("raw fish caught and spot resting", (id) => {
  const s = window.__si.state();
  return s.mode === "explore" && s.counters.caught >= 1 && s.bag.fish >= 1 && s.fishRests[id] > 0;
}, fishSpot.id);
await shot("day3-caught-fish");

// Raw fish asks to be cooked; the lit campfire transforms it.
await page.getByTestId("slot-fish").click();
await stage("raw fish cooking reminder", () => window.__si.state().toasts.includes("Cook it first!"));
await shot("day3-cook-it-first");
const cookingFire = (await st()).buildings.find((building) => building.type === "campfire" && building.lit);
if (!cookingFire) throw new Error("HARNESS_PRECONDITION_FAILED: lit cooking campfire exists");
await day3Target(cookingFire.id);
await page.evaluate(() => window.__si.setCameraFollow(0.4, 0.42, 7));
await page.keyboard.press("KeyE");
await stage("cook fish prompt", () => window.__si.state().prompt?.choices.includes("cookFish"));
await shot("day3-cooking-prompt");
// Arm the action observer before answering so capture starts on the first cooking frame.
await Promise.all([
  stage("cooking animation", () => window.__si.state().counters.cooked >= 1 && window.__si.state().action?.kind === "craft")
    .then(() => shot("day3-cooking")),
  answerForAnimation("cook the fish", "cookFish")
]);
await stage("Kai thanks the water choice", () => window.__si.state().line?.en === "Fresh water! Thank you!");
await shot("day3-evening-thanks");
await next();
await stage("Kai says sleep in shelter", () => window.__si.state().line?.en.startsWith("It's getting dark. Let's sleep"));
await next();
await stage("evening conversation finished", () => window.__si.state().mode === "explore");
await page.getByTestId("slot-grilledFish").click();
await stage("eat grilled fish prompt", () => window.__si.state().prompt?.choices.includes("eatFish"));
await shot("day3-eat-fish-prompt");
await answer("eat the fish", "eatFish");
await stage("grilled fish eaten", () => window.__si.state().known.includes("eatFish") && !window.__si.state().bag.grilledFish);
await page.evaluate(() => window.__si.setClock(0.95));
await stage("Day 3 night", () => window.__si.state().day === 3 && window.__si.state().isNight);
await day3Target(frame.id);
await shot("day3-night");
await page.keyboard.press("KeyE");
await answer("I want to sleep", "sleep");
await stage("Kai spots the shipwreck", () => window.__si.state().line?.en === "Look! Boxes from the ship!");
await next();
await stage("the cove camera shot", () => window.__si.state().line?.en === "They're in the next cove!");
await settleStoryCamera();
await shot("day3-cove-wreckage");
await next();
await stage("Chapter 1 card", () => window.__si.state().day === 3 && window.__si.state().screen === "dayEnd", null, 30000);
await settleStoryCamera();
await shot("day3-chapter1-card");
await page.getByTestId("next-chapter").click();

// Chapter 2 begins at low tide.
await stage("Day 4 Chapter 2 morning", () => window.__si.state().day === 4 && window.__si.state().line?.en === "Good morning! Remember the boxes we saw? Let's make our camp better!");
await shot("day4-chapter2-morning");
await next();
await stage("Day 4 big box line", () => window.__si.state().line?.en === "Our bags are full. We need a big box.");
await next();
await stage("Day 4 low tide look", () => window.__si.state().line?.en === "Look! The water is low. We can walk to the next cove!");
await settleStoryCamera();
await shot("day4-low-tide");
await next();
await stage("Day 4 meet in the cove", () => window.__si.state().line?.en === "Let's go! I'll meet you there.");
await next();
await stage("Day 4 Chapter 2 exploring", () => {
  const s = window.__si.state();
  return s.day === 4 && !s.freePlay && s.chapterTwo.coveOpen && s.step === "cove" && s.mode === "explore";
});
await settleStoryCamera();
await shot("day4-cove-goal");

// Finale: Discover starts independently of the main story.
await page.evaluate(() => window.__si.startDay(-2));
await stage("Finale: Discover title", () => window.__si.state().dayTitle === -2 && !window.__si.state().freePlay);
await shot("finale-discover-title");
await stage("Finale cave greeting", () => window.__si.state().line?.en === "Good morning! Look at the cave.");
await next();
await stage("dark cave lesson", () => window.__si.state().line?.en === "The cave is dark.");
await next();
await stage("torch question", () => window.__si.state().prompt?.question === "Can you make a torch?");
await shot("finale-discover-torch-question");
await answer("yes I can", "yesICan");
await stage("Kai says show me", () => window.__si.state().line?.en === "Show me!");
await next();
await stage("torch unlocked", () => window.__si.state().mode === "explore" && window.__si.state().unlocked.includes("torch"));
await day3Target("caveMouth");
await page.keyboard.press("KeyE");
await stage("dark cave refusal", () => window.__si.state().line?.en === "It's dark! I need a torch.");
await shot("finale-discover-dark-cave-refusal");
await next();
await stage("refusal returns to play", () => window.__si.state().mode === "explore");

/** New collection captures wait on the actual prompt and inventory transition. */
const storyGather = async (kind, item, need, sentence, phrase) => {
  for (let guard = 0; guard < 8; guard++) {
    const before = (await st()).bag[item] ?? 0;
    if (before >= need) return;
    const ids = await page.evaluate((source) => window.__si.nodes(source), kind);
    if (!ids.length) throw new Error(`HARNESS_PRECONDITION_FAILED: reachable ${kind} source`);
    await day3Target(ids[0]);
    const familiar = (await st()).known.includes(phrase);
    await page.keyboard.press("KeyE");
    if (!familiar) {
      await stage(`new ${kind} prompt`, (id) => window.__si.state().prompt?.choices.includes(id), phrase);
      if (kind === "metal") await shot("finale-discover-metal-prompt");
      await answer(sentence, phrase);
    }
    await stage(`${item} inventory increased`, ([target, n]) => (window.__si.state().bag[target] ?? 0) > n, [item, before]);
    await stage(`${item} collection finished`, () => window.__si.state().mode === "explore");
  }
  throw new Error(`HARNESS_PRECONDITION_FAILED: gathered ${need} ${item}`);
};
await storyGather("tree", "wood", 1, "cut the tree", "cutTree");
await storyGather("leaves", "leaves", 1, "get the leaves", "getLeaves");
await page.keyboard.press("KeyC"); // the pulsing Make button is never "stable" to click
await stage("torch craft menu", () => window.__si.state().craftOpen);
await shot("finale-discover-torch-recipe");
await page.getByTestId("make-torch").click();
await answer("I want to make a torch", "craftTorch");
await stage("torch crafted", () => window.__si.state().bag.torch === 1 && window.__si.state().mode === "explore");
await day3Target("caveMouth");
await page.keyboard.press("KeyE");
await stage("go cave prompt", () => window.__si.state().prompt?.choices.includes("goCave"));
await shot("finale-discover-go-in-prompt");
await answer("go in the cave", "goCave");
await stage("inside cave after fade", () => window.__si.state().inCave && window.__si.state().enteredCave && window.__si.state().mode === "explore");
await shot("finale-discover-cave-entry");
await storyGather("metal", "metal", 2, "get the metal", "getMetal");
await shot("finale-discover-metal");
await day3Target("caveBox");
await page.keyboard.press("KeyE");
await stage("old box command", () => window.__si.state().prompt?.choices.includes("openBox"));
await shot("finale-discover-box-prompt");
await Promise.all([
  stage("old box lid opening", () => {
    const s = window.__si.state();
    return s.caveBoxOpened && s.worldAnimation.caveBoxOpenT0 >= 0;
  }).then(() => shot("finale-discover-box-opening")),
  answerForAnimation("open the box", "openBox")
]);
await stage("radio discovery", () => window.__si.state().line?.en === "A radio! It's old, but it works!");
await shot("finale-discover-radio-line");
await next();
await stage("radio exploration resumes", () => window.__si.state().mode === "explore" && window.__si.state().bag.radio === 1);
const caveWorld = await page.evaluate(() => window.__si.world());
await page.evaluate((exit) => window.__si.teleport(exit.x, exit.z), caveWorld.caveExit);
await stage("cave exit fade completed", () => !window.__si.state().inCave && window.__si.state().mode === "explore");
await shot("finale-discover-leaving-cave");
await day3Target("kai");
await settleStoryCamera();
await page.keyboard.press("KeyE");
await stage("Kai inventory question", () => window.__si.state().prompt?.question === "What do you have?");
await shot("finale-discover-what-do-you-have");
await answer("I have a radio", "haveRadio");
await stage("Kai radio reply", () => window.__si.state().line?.en === "A radio! We can call for help!");
await next();
await stage("Kai tomorrow plan", () => window.__si.state().line?.en.startsWith("Tomorrow, let's go to the clifftop."));
await shot("finale-discover-tomorrow-plan");
await next();
await stage("Finale Discover evening", () => window.__si.state().line?.en === "Tomorrow, let's call for help!");
await shot("finale-discover-evening-kai");
await next();
await stage("Finale Discover shelter bedtime line", () => window.__si.state().line?.en === "It's getting dark. Let's sleep in the tent!");
await next();
await stage("Finale Discover ready for sleep", () => window.__si.state().mode === "explore" && window.__si.state().step === "sleep");
await page.evaluate(() => window.__si.setClock(0.95));
await stage("Finale Discover night", () => window.__si.state().isNight);
const finaleTent = (await st()).buildings.find((building) => building.type === "shelter" && building.built);
if (!finaleTent) throw new Error("HARNESS_PRECONDITION_FAILED: a built Finale tent exists");
await day3Target(finaleTent.id);
await page.keyboard.press("KeyE");
await answer("I want to sleep", "sleep");
await stage("Finale Discover complete card", () => window.__si.state().screen === "dayEnd" && window.__si.state().sleptDay === -2, null, 30000);
await settleStoryCamera();
await shot("finale-discover-end");

const escapeTarget = async (id) => {
  await day3Target(id);
  await settleStoryCamera();
};

// Finale: Escape follows Discover.
await page.getByTestId("next-day").click();
await stage("Finale: Escape title", () => window.__si.state().dayTitle === -1);
await settleStoryCamera(1.1);
await shot("finale-escape-title");
await stage("Finale Escape morning promise", () => window.__si.state().line?.en === "Good morning! Let's call for help!");
await settleStoryCamera();
await shot("finale-escape-morning");
await next();
await stage("Finale Escape blocked path lesson", () => window.__si.state().line?.en === "Let's go to the clifftop. But rocks are on the path.");
await next();
await stage("Kai says meet you there", () => window.__si.state().line?.en === "I'll meet you there.");
await next();
await stage("Kai starts walking to rockfall", () => {
  const s = window.__si.state();
  return s.mode === "explore" && !s.kaiRouteEmpty && s.kaiStage === "camp";
});
await settleStoryCamera();
await shot("finale-escape-kai-walking");
await escapeTarget("rockfall");
await stage("Kai still coming to rockfall", () => !window.__si.state().kaiRouteEmpty && window.__si.state().kaiStage === "camp");
await page.keyboard.press("KeyE");
await stage("Kai is coming toast", () => window.__si.state().toasts.includes("Kai is coming!"));
await shot("finale-escape-kai-is-coming");
await stage("Kai arrived at rockfall", () => {
  const s = window.__si.state();
  return s.kaiStage === "rockfall" && s.kaiRouteEmpty;
}, null, 45000);
await page.keyboard.press("KeyE");
await stage("Can you help me command", () => window.__si.state().prompt?.sentences[0] === "Can you help me?");
await shot("finale-escape-can-you-help-me");
await answer("can you help me", "canHelp");
await stage("Kai agrees to push", () => window.__si.state().line?.en === "Yes, I can! One, two, three!");
await next();
await stage("rocks begin rolling aside", () => window.__si.state().cliffOpen && window.__si.state().worldAnimation.cliffOpenT0 >= 0);
const rocksT0 = (await st()).worldAnimation.cliffOpenT0;
await stage("rocks visibly rolling", (t0) => window.__si.state().time >= t0 + 0.45, rocksT0);
await shot("finale-escape-rocks-rolling-aside");
await stage("Kai walks up opened path", () => window.__si.state().mode === "explore" && !window.__si.state().kaiRouteEmpty);

// The summit is explored before crafting, so the pad's bag requirement is visible.
const escapeWorld = await page.evaluate(() => window.__si.world());
for (const point of escapeWorld.cliffPath.slice(1)) {
  await page.evaluate((p) => window.__si.teleport(p.x, p.z), point);
  await stage("player reaches next cliff waypoint", (p) => {
    const at = window.__si.state().player;
    return Math.hypot(at.x - p.x, at.z - p.z) < 0.5;
  }, point);
  await settleStoryCamera();
  if (point === escapeWorld.cliffPath[3]) await shot("finale-escape-climb");
}
await stage("clifftop arrival line", () => window.__si.state().reachedClifftop && window.__si.state().line?.en === "Wow! I can see the whole island!");
await page.evaluate(() => window.__si.setCameraFollow(Math.PI, 0.42, 10));
await settleStoryCamera();
await shot("finale-escape-clifftop-view");
await next();
await stage("clifftop arrival finished", () => window.__si.state().mode === "explore");
await page.evaluate(() => window.__si.setCameraFollow(0.35, 0.42, 8));
await escapeTarget("signalPad");
await page.keyboard.press("KeyE");
await stage("pad refuses without signal fire", () => window.__si.state().line?.en === "We need a signal fire.");
await shot("finale-escape-pad-refusal");
await next();
await stage("pad refusal finished", () => window.__si.state().mode === "explore");
await storyGather("wood", "wood", 4, "get the wood", "getWood");
await storyGather("leaves", "leaves", 3, "get the leaves", "getLeaves");
await stage("Finale Escape gather steps done", () => {
  const done = window.__si.state().quest.done;
  return done.includes("wood") && done.includes("leaves");
});
await page.keyboard.press("KeyC"); // the pulsing Make button is never stable to click
await stage("signal fire recipe open", () => window.__si.state().craftOpen);
await shot("finale-escape-signal-fire-recipe");
await page.getByTestId("make-signalFire").click();
await answer("I want to make a signal fire", "craftSignalFire");
await stage("signal fire is a bag item", () => window.__si.state().bag.signalFire === 1 && window.__si.state().mode === "explore" && !window.__si.state().placing);
await escapeTarget("signalPad");
await page.keyboard.press("KeyE");
await stage("climax Make a fire prompt", () => window.__si.state().prompt?.sentences[0] === "Make a fire.");
await shot("finale-escape-make-a-fire");
await answerForAnimation("make a fire", "makeFire");
await stage("signal fire lit on pad", () => window.__si.state().signalLit && window.__si.state().worldAnimation.signalLitT0 >= 0);
await settleStoryCamera(0.7);
await shot("finale-escape-signal-fire-smoke");
await stage("Kai admires smoke", () => window.__si.state().line?.en === "Look at the smoke!");
await next();
await stage("radio asks what you need", () => window.__si.state().prompt?.question === "Hello? Hello? What do you need?");
await shot("finale-escape-radio-prompt");
await answer("I need help", "needHelp");
await stage("radio confirms help", () => window.__si.state().line?.en === "Help is on the way!");
await shot("finale-escape-radio-answer");
await next();
await stage("helicopter mid-flight", () => {
  const { phase, elapsed, duration } = window.__si.state().rescue;
  return phase === "flight" && elapsed >= 5 && elapsed < duration - 1;
});
await shot("finale-escape-helicopter-flight");
await stage("the helicopter lands", () => window.__si.state().rescue.phase === "landed");
await shot("finale-escape-helicopter-landed");
await stage("Kai celebrates the rescue", () => window.__si.state().line?.en === "We did it! We're going home!");
await next();
const keepExploring = page.getByTestId("keep-exploring");
await keepExploring.waitFor();
await shot("finale-escape-rescued-card");
await keepExploring.click();
await stage("free play after the rescue", () => window.__si.state().day === 9 && window.__si.state().mode === "explore");

// A separate Day 1 pass shows the teacher setting and the active smaller counts.
await page.getByTestId("btn-settings").click();
await page.getByTestId("settings-title").click();
await stage("title before classroom pass", () => window.__si.state().screen === "title");
await page.getByTestId("mode-classroom").click();
await stage("classroom teacher setting enabled", () => window.__si.state().classroom);
await shot("classroom-title");
if (tap) await page.evaluate(() => { window.__micUnavailable = true; });
await page.getByTestId("start").click();
if (tap) {
  await page.getByTestId("mic-startup-overlay").waitFor();
  await page.getByTestId("teacher-options").click();
  await page.getByTestId("teacher-tap").click();
}
await stage("classroom intro self line", () => window.__si.state().line?.en === "Where am I?");
await next();
await stage("classroom storm intro", () => window.__si.state().line?.en.startsWith("A storm broke your ship."));
await next();
await answer("I'm hungry", "hungry");
await stage("classroom Day 1 exploring", () => window.__si.state().day === 1 && window.__si.state().mode === "explore");
await shot("classroom-day1-hud-goals");
await storyGather("coconut", "coconut", 1, "get the coconut", "getCoconut");
await page.getByTestId("slot-coconut").click();
await answer("eat the coconut", "eatCoconut");
await stage("classroom ate coconut", () => window.__si.state().quest.done.includes("eat") && window.__si.state().mode === "explore");
await day3Target("kai");
await page.keyboard.press("KeyE");
await stage("classroom Kai greeting", () => window.__si.state().line?.en === "Hi! I'm Kai.");
await next();
await next();
await stage("classroom need question", () => window.__si.state().prompt?.question === "What do you need?");
await answer("I need wood", "needWood");
await next();
await next();
await next();
await stage("classroom can fire question", () => window.__si.state().prompt?.question === "Can you make a fire?");
await answer("yes I can", "yesICan");
await next();
await stage("classroom recipe lesson has smaller amounts", () => window.__si.state().line?.en === "You need two wood and one stone.");
await shot("classroom-recipe-lesson");
await next();
await stage("classroom wood step", () => window.__si.state().step === "wood" && window.__si.state().mode === "explore");
await shot("classroom-day1-wood-goal");
await page.keyboard.press("KeyC"); // the pulsing Make button is never "stable" to click
await stage("classroom recipe cards open", () => window.__si.state().craftOpen);
await shot("classroom-craft-counts");
await page.getByTestId("craft-close").click();
const automaticBefore = (await st()).automaticHintCount;
await page.evaluate(() => window.__si.setCameraYaw(Math.PI));
await stage("classroom automatic hint", (count) => {
  const s = window.__si.state();
  return s.classroom && s.mode === "explore" && s.automaticHintCount > count && s.beacons.length > 0;
}, automaticBefore, 45000);
await shot("classroom-automatic-hint");

const s = await st();
console.log("final:", JSON.stringify({ quest: s.quest, daySaid: s.daySaid, dayNew: s.dayNew, bag: s.bag, stats: s.stats, kai: s.kai }));
console.log(logs.length ? logs.join("\n") : "no console errors");
} finally {
  await stop();
}
