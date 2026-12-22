import { it, expect } from "vitest";
import { adminRedirect } from "../lib/guards";
it("non-admin visiting /admin is redirected", () => {
  expect(adminRedirect(false)).toBe("/biblioteca");
  expect(adminRedirect(true)).toBeNull();
});
