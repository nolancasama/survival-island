import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { boot, hook, state, tap, waitFor, type SiState } from "./helpers";
import { CLOSED_GATES, PLAYER_R, STATIC_OBSTACLES, isWalkable, overlaps, type WorldGates } from "../../src/game/world/collision";
import { buildingObstacles, type PlacedBuilding } from "../../src/game/world/placement";
import { CHAPTER_TWO_NODES, GROVE_GATE } from "../../src/game/world/chapter2";
import { groundY } from "../../src/game/world/island";

type Point = { x: number; z: number };
const idle = (s: SiState) => s.mode === "explore" && !s.line && !s.prompt;

/** Find a walking lane through the authored collision data, then exercise it with real keys. */
function route(start: Point, end: Point, s: SiState): Point[] {
  const gates: WorldGates = { ...CLOSED_GATES, pathCleared: s.pathCleared, bridgeBuilt: s.bridgeBuilt,
    coveOpen: s.chapterTwo.coveOpen, groveOpen: s.chapterTwo.groveOpen };
  const obstacles = [STATIC_OBSTACLES, buildingObstacles(s.buildings as PlacedBuilding[]),
    { circles: [{ ...s.kaiAt, r: 0.5 }], rects: [] }];
  const free = (p: Point) => isWalkable(p.x, p.z, gates, PLAYER_R + 0.12) && !overlaps(p.x, p.z, PLAYER_R + 0.12, obstacles);
  const clear = (a: Point, b: Point) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1));
    for (let i = 1; i <= n; i++) if (!free({ x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n })) return false;
    return true;
  };
  const key = (p: Point) => `${p.x},${p.z}`;
  const first = { x: Math.round(start.x * 2) / 2, z: Math.round(start.z * 2) / 2 };
  const frontier = [{ p: first, g: 0, f: Math.hypot(first.x - end.x, first.z - end.z) }];
  const cost = new Map([[key(first), 0]]);
  const previous = new Map<string, Point>();
  let last: Point | undefined;
  while (frontier.length) {
    let best = 0;
    for (let i = 1; i < frontier.length; i++) if (frontier[i].f < frontier[best].f) best = i;
    const { p, g } = frontier.splice(best, 1)[0];
    if (g !== cost.get(key(p))) continue;
    if (Math.hypot(p.x - end.x, p.z - end.z) < 0.8 && clear(p, end)) { last = p; break; }
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5]]) {
      const next = { x: p.x + dx, z: p.z + dz };
      if (next.x < -29 || next.x > 50 || next.z < -41 || next.z > 17 || !clear(p, next)) continue;
      const nextCost = g + Math.hypot(dx, dz);
      if (nextCost >= (cost.get(key(next)) ?? Infinity)) continue;
      cost.set(key(next), nextCost);
      previous.set(key(next), p);
      frontier.push({ p: next, g: nextCost, f: nextCost + Math.hypot(next.x - end.x, next.z - end.z) });
    }
  }
  if (!last) throw new Error(`No walking route to ${end.x},${end.z}`);
  const points = [end, last];
  while (previous.has(key(points[points.length - 1]))) points.push(previous.get(key(points[points.length - 1]))!);
  points.push(start);
  points.reverse();
  const shortened: Point[] = [];
  for (let i = 0; i < points.length - 1;) {
    let next = points.length - 1;
    while (next > i + 1 && !clear(points[i], points[next])) next--;
    shortened.push(points[next]);
    i = next;
  }
  return shortened;
}

async function walk(page: Page, destination: Point) {
  const s = await state(page);
  for (const point of route(s.player, destination, s)) {
    const from = (await state(page)).player;
    const length = Math.hypot(point.x - from.x, point.z - from.z);
    if (length < 0.16) continue;
    const dx = (point.x - from.x) / length;
    const dz = (point.z - from.z) / length;
    await hook(page, "setCameraFollow", Math.atan2(-dx, -dz));
    await waitFor(page, idle);
    // A key held through a busy moment is discarded by design (stale input);
    // like a player, press again until walking actually starts.
    for (let attempt = 0; attempt < 4; attempt++) {
      await page.keyboard.down("KeyW");
      try {
        await waitFor(page, (now) => now.player.speed > 0.3, 1500);
        break;
      } catch {
        await page.keyboard.up("KeyW");
      }
    }
    try {
      await waitFor(page, (now, target) => (target.x - now.player.x) * target.dx + (target.z - now.player.z) * target.dz < 0.12,
        20_000, { ...point, dx, dz });
    } finally { await page.keyboard.up("KeyW"); }
    await waitFor(page, (now) => now.player.speed < 0.05);
    // Walking coasts a little after the key is released (observed 0.46 m on a
    // GPU run); the waypoint check only guards against being pushed off the lane.
    expect(Math.hypot((await state(page)).player.x - point.x, (await state(page)).player.z - point.z)).toBeLessThan(0.8);
  }
}

export function registerBambooWalkingTest() {
  test("Day 5 bamboo: walk from camp through the thicket and harvest every marked clump", async ({ page }) => {
    const errors = await boot(page);
    await hook(page, "setMic", false);
    await hook(page, "startDay", 5, false);
    await waitFor(page, (s) => s.day === 5 && s.step === "grove" && s.mode === "explore" && !s.line && !s.prompt);
    // No goto/teleport: even the forest approach is reached with keyboard movement.
    await walk(page, { x: GROVE_GATE.x - 2.3, z: GROVE_GATE.z });
    await waitFor(page, (s) => s.focus?.id === "groveGate");
    await page.keyboard.press("KeyE");
    await waitFor(page, (s) => Boolean(s.prompt?.buttons && s.prompt.choices.includes("cutBamboo")));
    await tap(page, "cutBamboo");
    await waitFor(page, (s) => s.chapterTwo.groveOpen && s.mode === "explore" && !s.line && !s.prompt);

    await mkdir(".tmp/shots/playtest", { recursive: true });
    const y = groundY(40.2, -24.2);
    await hook(page, "setCameraShot", { x: 29, y: y + 7, z: -13 }, { x: 40.2, y: y + 2, z: -24.2 });
    await page.screenshot({ path: ".tmp/shots/playtest/bamboo-grove-marked.png" });

    const nodes = CHAPTER_TWO_NODES.filter((n) => n.kind === "bamboo");
    for (const node of nodes) {
      await walk(page, node);
      await waitFor(page, (s, id) => s.focus?.id === id, 20_000, node.id);
      const before = (await state(page)).bag.pole ?? 0;
      await page.keyboard.press("KeyE");
      await waitFor(page, (s, a) => s.taken.includes(a.id) && (s.bag.pole ?? 0) > a.before, 20_000, { id: node.id, before });
      await waitFor(page, idle);
    }
    expect((await state(page)).bag.pole).toBe(20); // two thicket poles + six three-pole clumps
    await hook(page, "setCameraShot", { x: 29, y: y + 7, z: -13 }, { x: 40.2, y: y + 2, z: -24.2 });
    await page.screenshot({ path: ".tmp/shots/playtest/bamboo-grove-harvested.png" });
    expect(errors).toEqual([]);
  });
}
