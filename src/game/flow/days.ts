import { getGame, setGame, toast } from "../store";
import { rt } from "../runtime";
import { advanceDay, dayDef, FINALE_ESCAPE_DAY, isFinaleDay, isStoryDay, LAST_STORY_DAY, nextDayNumber, readyToSleep } from "../logic/quest";
import { afterSleep } from "../logic/stats";
import { canSleepAt, dayStartT, lightAt } from "../logic/clock";
import { resolveCollisions, PLAYER_R, STATIC_OBSTACLES } from "../world/collision";
import { buildingObstacles, type PlacedBuilding } from "../world/placement";
import { KAI_HOME } from "../world/island";
import { ask, fastMode, say } from "./ask";
import { currentGates, worldPropObstacles } from "./places";
import { facts, refreshQuest, save, setMood, showPlaces, syncStats, updateHint, wait } from "./session";
import { dayThreeThanks, morningTalk } from "./kai";
import { audio } from "../../audio/audio";
import { changePose, fadeFromBlack, fadeToBlack } from "./transition";
import { rainDawn } from "./chapter2";
import { RAIN_DAY } from "../logic/weather";
import { tentBed, tentEntrance, tentSleep } from "./tentSleep";

/**
 * The shape of a day: the evening (Day 1's celebration, or Kai's evening line
 * on later days), sleeping, the day-end card and the next morning. Every day
 * ends with "I want to sleep."; the card comes after sleeping, not after the
 * last task.
 */

const near = (b: PlacedBuilding) => Math.hypot(b.x - rt.player.x, b.z - rt.player.z);

/** Where the player sleeps: the nearest built shelter, else the nearest lit campfire. */
export function sleepPlace(): PlacedBuilding | null {
  const bs = getGame().buildings;
  const shelters = bs.filter((b) => b.type === "shelter" && b.built).sort((a, b) => near(a) - near(b));
  if (shelters.length) return shelters[0];
  const fires = bs.filter((b) => b.type === "campfire" && b.lit).sort((a, b) => near(a) - near(b));
  return fires[0] ?? null;
}

/** Sleeping is allowed from the evening on, and on a story day only once every other step is done. */
export function canSleepNow(): boolean {
  const q = getGame().quest;
  if (!canSleepAt(rt.clock)) return false;
  return !isStoryDay(q.day) || readyToSleep(q);
}

/** Kai stands beside the camp (the shelter or the fire), or at home before there is one. */
export function placeKaiAtCamp() {
  const bed = sleepPlace();
  const want = bed ? { x: bed.x - 1.8, z: bed.z + 1.6 } : { x: KAI_HOME.x, z: KAI_HOME.z };
  const spot = resolveCollisions(want.x, want.z, 0.4, [STATIC_OBSTACLES, buildingObstacles(getGame().buildings)], currentGates());
  rt.kai.x = spot.x;
  rt.kai.z = spot.z;
  rt.kai.walkTo = null;
  rt.kai.route = [];
  rt.kai.yaw = bed ? Math.atan2(bed.x - spot.x, bed.z - spot.z) : KAI_HOME.yaw;
}

// --------------------------------------------------------------- evening

/** Day 1: the fire is lit. Kai comes over, it is night, and the day ends with sleep by the fire. */
export async function celebrate() {
  rt.eveningDay = 1;
  setGame({ mode: "busy", focus: null });
  const fire = getGame().buildings.find((b) => b.lit);
  rt.celebrateT0 = rt.time;
  audio.play("fanfare");
  setMood("dusk");
  rt.clock = 1; // night falls during the celebration
  if (fire) {
    // Camera from the sea side, looking up the beach at the fire.
    rt.camera.mode = "shot";
    rt.camera.shot = { pos: { x: fire.x + 3.2, y: 3.4, z: fire.z + 7.2 }, target: { x: fire.x - 0.4, y: 0.9, z: fire.z } };
    const spot = resolveCollisions(fire.x - 1.8, fire.z - 0.6, 0.4, [STATIC_OBSTACLES, buildingObstacles(getGame().buildings)]);
    rt.kai.walkTo = { x: spot.x, z: spot.z, face: { x: fire.x, z: fire.z } };
    const p = rt.player;
    p.yaw = Math.atan2(fire.x - p.x, fire.z - p.z);
  }
  await wait(3200);
  if (!fastMode()) {
    // Give Kai time to arrive (he walks across the beach).
    for (let i = 0; i < 40 && rt.kai.walkTo; i++) await wait(200);
  }
  if (rt.kai.walkTo) placeKaiAtCamp();
  rt.kai.walkTo = null;
  await say("kai", "You can make a fire! Great job!", "火を つけられたね！ すごい！");
  await say("kai", "It's late. Let's sleep.", "もう おそいね。 ねよう。");
  rt.camera.mode = "follow";
  rt.camera.shot = null;
  setMood("night");
  await ask({ kind: "command", options: ["sleep"], picture: "moon", readSentence: true });
  await sleepTonight(fire ?? null);
}

/** Day 2+: only Sleep is left. Evening falls by the clock; Kai says where to sleep. */
export async function eveningCue() {
  const day = getGame().quest.day;
  rt.eveningDay = day;
  // Let the moment that finished the day play out, and never cut into a prompt or a talk.
  await wait(700);
  for (let i = 0; i < 100 && getGame().mode !== "explore"; i++) await wait(150);
  const g = getGame();
  if (g.screen !== "game" || g.mode !== "explore" || g.quest.day !== day) return;
  setGame({ mode: "busy", focus: null });
  audio.play("fanfare");
  const bed = sleepPlace();
  if (bed) showPlaces([bed.id]);
  await dayThreeThanks();
  await say("kai", "It's getting dark. Let's sleep in the tent!", "くらく なって きたね。 テントで ねよう！");
  setGame({ mode: "explore" });
  updateHint();
}

// ---------------------------------------------------------------- sleep

/** The shelter or a lit fire was used: sleep if it is time, otherwise say it is still day. */
export async function trySleep(bed: PlacedBuilding) {
  if (!canSleepNow()) {
    audio.play("full");
    toast({ en: "It's not night yet!", ja: "まだ よるじゃ ないよ。", icon: "moon", tone: "info" });
    return;
  }
  // Asked every evening: once a day is not repetition.
  const said = await ask({ kind: "command", options: ["sleep"], picture: "moon", cancellable: true, readSentence: true });
  if (!said) return;
  await sleepTonight(bed);
}

/** Walk around the solid tent to its entrance before the hidden move inside. */
async function walkToTent(bed: PlacedBuilding) {
  const p = rt.player;
  p.vx = p.vz = p.speed = 0;
  p.action = null;
  const startAngle = Math.atan2(p.x - bed.x, p.z - bed.z);
  let turn = bed.rot - startAngle;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const points = [{ x: bed.x + Math.sin(startAngle) * 2.2, z: bed.z + Math.cos(startAngle) * 2.2 }];
  const segments = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 8)));
  for (let i = 1; i <= segments; i++) {
    const a = startAngle + turn * i / segments;
    points.push({ x: bed.x + Math.sin(a) * 2.2, z: bed.z + Math.cos(a) * 2.2 });
  }
  tentSleep.walking = true;
  try {
    for (const point of points) {
      const from = { x: p.x, z: p.z };
      const duration = fastMode() ? 50 : Math.hypot(point.x - from.x, point.z - from.z) / 2.8 * 1000;
      const start = performance.now();
      p.yaw = Math.atan2(point.x - from.x, point.z - from.z);
      let t = 0;
      while (t < 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        t = Math.min(1, (performance.now() - start) / Math.max(1, duration));
        const spot = resolveCollisions(from.x + (point.x - from.x) * t, from.z + (point.z - from.z) * t, PLAYER_R,
          [STATIC_OBSTACLES, buildingObstacles(getGame().buildings), worldPropObstacles()], currentGates());
        p.x = spot.x;
        p.z = spot.z;
      }
    }
    p.yaw = bed.rot + Math.PI;
  } finally {
    tentSleep.walking = false;
  }
}

/** Lie down and recover; story days show a card, free days wake straight into the next morning. */
export async function sleepTonight(bed: PlacedBuilding | null) {
  setGame({ mode: "busy", focus: null, needsPulse: false });
  rt.beacons = { ids: [], until: 0 };
  const day = getGame().quest.day;
  const p = rt.player;
  const tent = bed?.type === "shelter" && bed.built ? bed : null;
  if (tent) await walkToTent(tent);
  else if (bed) p.yaw = Math.atan2(bed.x - p.x, bed.z - p.z);
  audio.play("sleep");
  await changePose(1, tent ? () => {
    // Only this relocation bypasses the tent's collision, fully under black.
    const inside = tentBed(tent);
    p.x = inside.x;
    p.z = inside.z;
    p.yaw = tent.rot;
    tentSleep.bed = tent;
  } : undefined);
  await wait(650);
  await fadeToBlack();
  setGame({ sleeping: true });
  await wait(2500);
  rt.stats = afterSleep(rt.stats);
  syncStats();
  setGame((g) => ({ sleptDay: isFinaleDay(day) ? day : Math.max(g.sleptDay, day) }));
  refreshQuest();
  if (!isStoryDay(day)) {
    await nextDay();
    return;
  }
  setGame({ screen: "dayEnd", mode: "busy", sleeping: false, fade: 0, focus: null, hint: getGame().hint === "micBlocked" ? "micBlocked" : null });
  save();
}

// -------------------------------------------------------------- morning

let advancing = false;

/** The next morning, or the requested morning of a developer start. */
export async function nextDay(day = nextDayNumber(getGame().quest.day)) {
  if (advancing) return;
  advancing = true;
  try {
    setGame({ mode: "busy", focus: null });
    await fadeToBlack();
    const previousDay = getGame().quest.day;
    if (previousDay === FINALE_ESCAPE_DAY) {
      rt.rescueT0 = -1;
      audio.stopRotor();
      rt.stats = afterSleep(rt.stats);
      syncStats();
      setGame({ kaiStage: "camp", sleptDay: LAST_STORY_DAY });
    }
    const q = advanceDay(getGame().quest, facts(), day);
    // The rain day dawns with the open campfire out.
    if (q.day === RAIN_DAY) rainDawn();
    rt.clock = dayStartT(q.day);
    rt.light = rt.lightTarget = lightAt(rt.clock);
    rt.eveningDay = 0;
    rt.stepIdleSeconds = 0;
    rt.lastAutomaticHintAt = rt.simTime;
    rt.beacons = { ids: [], until: 0 };
    setGame({
      quest: q,
      t: rt.clock,
      daySaid: [],
      dayNew: [],
      screen: "game",
      mode: "busy",
      focus: null,
      prompt: null,
      line: null,
      craftOpen: false,
      placing: null,
      pipe: null,
      sleeping: false,
      dayTitle: null,
      fade: 1
    });
    wakeAtCamp();
    setMood("day", true);
    save();
    await wait(500);
    audio.play("morning");
    setGame({ fade: 0, dayTitle: q.day });
    await wait(2600);
    setGame({ dayTitle: null });
    await changePose(0);
    if (isStoryDay(previousDay) || dayDef(day).steps.length) await morningTalk(q.day);
    faceOutOfTent();
    setGame({ mode: "explore" });
    refreshQuest();
    updateHint();
    save();
  } finally {
    advancing = false;
  }
}

/** An interrupted story morning replays at camp with its title. */
export async function resumeMorning(day: number) {
  setGame({ mode: "busy", focus: null, daySaid: [], dayNew: [] });
  await fadeToBlack();
  wakeAtCamp();
  setGame({ dayTitle: day });
  await fadeFromBlack();
  audio.play("morning");
  await wait(2600);
  setGame({ dayTitle: null });
  await changePose(0);
  await morningTalk(day);
  faceOutOfTent();
  setGame({ mode: "explore" });
  refreshQuest();
}

function faceOutOfTent() {
  const bed = sleepPlace();
  if (bed?.type === "shelter" && bed.built) rt.player.yaw = bed.rot;
}

/** Tent sleepers wake standing outside its rotated entrance; fire sleep stays as before. */
function wakeAtCamp() {
  const bed = sleepPlace();
  const p = rt.player;
  const base = bed ?? { x: p.x, z: p.z };
  const tent = bed?.type === "shelter" && bed.built ? bed : null;
  const outside = tent ? tentEntrance(tent) : { x: base.x + 1.2, z: base.z + 2.2 };
  const spot = resolveCollisions(outside.x, outside.z, PLAYER_R, [STATIC_OBSTACLES, buildingObstacles(getGame().buildings)], currentGates());
  p.x = spot.x;
  p.z = spot.z;
  p.vx = p.vz = p.speed = 0;
  p.action = null;
  p.lying = p.lyingTarget = tent ? 0 : 1;
  tentSleep.bed = null;
  tentSleep.walking = false;
  placeKaiAtCamp();
  p.yaw = tent ? tent.rot : Math.atan2(rt.kai.x - p.x, rt.kai.z - p.z);
  rt.camera.mode = "follow";
  rt.camera.shot = null;
  rt.camera.yaw = 0.35;
  rt.camera.pitch = 0.5;
  rt.camera.snap = true;
}
