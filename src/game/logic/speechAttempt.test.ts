import { describe, expect, it } from "vitest";
import { isGenuineMiss } from "./speechAttempt";

describe("spoken attempt classification", () => {
  it.each(["", "   ", "123", "...!?", "42 - '"])("ignores letter-free final %j", (top) => {
    expect(isGenuineMiss(top, true, { kind: "none", heard: top })).toBe(false);
  });
  it("requires a final result, without any duration threshold", () => {
    expect(isGenuineMiss("banana", false, { kind: "none", heard: "banana" })).toBe(false);
    expect(isGenuineMiss("banana", true, { kind: "none", heard: "banana" })).toBe(true);
  });
  it("counts unclear words but never a match rescued by an alternative", () => {
    expect(isGenuineMiss("wood water", true, { kind: "unclear", heard: "wood water" })).toBe(true);
    expect(isGenuineMiss("banana", true, { kind: "match", id: "getWood", heard: "get wood" })).toBe(false);
  });
  it("recognizes a run of letters in any language", () => {
    expect(isGenuineMiss("りんご", true, { kind: "none", heard: "りんご" })).toBe(true);
  });
});
