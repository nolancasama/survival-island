import type { Judgement } from "./speechMatch";

/** Only a final, word-bearing, nonmatching result is a spoken miss. */
export function isGenuineMiss(top: string, isFinal: boolean, judgement: Judgement): boolean {
  return isFinal && /\p{L}+/u.test(top) && judgement.kind !== "match";
}
