import { describe, expect, test } from "bun:test";

import { wrapValue } from "../src/utils";

describe("wrapValue", () => {
  test("keeps values already in range", () => {
    expect(wrapValue(3, 10)).toBe(3);
  });

  test("loops values past the max and below 0 back around", () => {
    expect(wrapValue(12, 10)).toBe(2);
    expect(wrapValue(-1, 10)).toBe(9);
  });
});
