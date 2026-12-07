import { groundY } from "../world/island";
import type { PlacedBuilding } from "../world/placement";

/** Render-only state for the bedtime walk and the level bed inside the tent. */
export const tentSleep = { walking: false, bed: null as PlacedBuilding | null };

/** The A-frame's open entrance is local +z, including when the player rotates it. */
export function tentPoint(bed: PlacedBuilding, x: number, z: number) {
  return { x: bed.x + x * Math.cos(bed.rot) + z * Math.sin(bed.rot), z: bed.z - x * Math.sin(bed.rot) + z * Math.cos(bed.rot) };
}

export const tentEntrance = (bed: PlacedBuilding) => tentPoint(bed, 0, 2.2);
// The lying rig extends backward from its root; this puts its head at the rear
// and its feet toward the entrance, with both inside the 3.12 m leaf roof.
export const tentBed = (bed: PlacedBuilding) => tentPoint(bed, 0, 0.8);

/** Keep the horizontal sleeping rig clear of the highest sand under its body. */
export function tentBedY(bed: PlacedBuilding): number {
  let y = -Infinity;
  for (const x of [-0.4, 0, 0.4]) {
    for (const z of [-1.15, -0.6, 0, 0.45]) {
      const p = tentPoint(bed, x, z);
      y = Math.max(y, groundY(p.x, p.z));
    }
  }
  return y + 0.02;
}
