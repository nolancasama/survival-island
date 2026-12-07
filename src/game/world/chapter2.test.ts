import { describe, expect, it } from "vitest";
import { CHAPTER_TWO_NODES, GROVE, GROVE_TRAIL } from "./chapter2";
import { CLOSED_GATES, PLAYER_R, STATIC_OBSTACLES, isWalkable, overlaps } from "./collision";

const gates = { ...CLOSED_GATES, pathCleared: true, groveOpen: true };
const free = (x: number, z: number) => isWalkable(x, z, gates, PLAYER_R) && !overlaps(x, z, PLAYER_R, [STATIC_OBSTACLES]);

function expectLane(a: { x: number; z: number }, b: { x: number; z: number }) {
  const steps = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 0.05);
  for (let i = 0; i <= steps; i++) {
    const x = a.x + (b.x - a.x) * i / steps;
    const z = a.z + (b.z - a.z) * i / steps;
    expect(free(x, z), `walking clearance at ${x.toFixed(2)},${z.toFixed(2)}`).toBe(true);
  }
}

describe("Bamboo Grove walking", () => {
  it("joins the forest and open trail continuously at player-radius clearance", () => {
    // The old x >= 26.8 trail cutoff left a gap after the forest ended at 26.65.
    expectLane({ x: 26.4, z: -23.6 }, GROVE_TRAIL[GROVE_TRAIL.length - 1]);
    expect(isWalkable(28.4, -23.6, { ...gates, groveOpen: false }, PLAYER_R)).toBe(false);
  });

  it("leaves a clear walking approach to every harvestable clump", () => {
    expectLane(GROVE_TRAIL[GROVE_TRAIL.length - 1], GROVE);
    const bamboo = CHAPTER_TWO_NODES.filter((node) => node.kind === "bamboo");
    expect(bamboo).toHaveLength(6);
    for (const node of bamboo) expectLane(GROVE, node);
  });
});
