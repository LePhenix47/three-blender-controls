import { describe, expect, test } from "bun:test";

import { DEFAULT_BINDINGS, isBlenderAction } from "../src/KeyBindings";

describe("isBlenderAction", () => {
  test("accepts every default action", () => {
    for (const action of Object.keys(DEFAULT_BINDINGS)) {
      expect(isBlenderAction(action)).toBe(true);
    }
  });

  test("rejects unknown keys, inherited ones included", () => {
    expect(isBlenderAction("notAnAction")).toBe(false);
    expect(isBlenderAction("toString")).toBe(false);
  });
});
