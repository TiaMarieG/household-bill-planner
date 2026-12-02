import { describe, expect, it } from "vitest";
import { validatePasswordChange } from "./AccountCard.jsx";

describe("validatePasswordChange", () => {
  it("accepts a long new password typed the same twice", () => {
    const next = "a brand new passphrase";
    expect(validatePasswordChange({ current: "old password!", next, confirm: next })).toEqual({});
  });

  it("rejects reusing the current password", () => {
    const same = "the same old passphrase";
    expect(validatePasswordChange({ current: same, next: same, confirm: same })).toEqual({
      next: "Choose a password different from the current one.",
    });
  });

  it("counts exactly 12 characters as long enough", () => {
    expect(validatePasswordChange({ current: "x", next: "123456789012", confirm: "123456789012" })).toEqual({});
    expect(validatePasswordChange({ current: "x", next: "12345678901", confirm: "12345678901" }).next).toBe(
      "Use at least 12 characters."
    );
  });
});
