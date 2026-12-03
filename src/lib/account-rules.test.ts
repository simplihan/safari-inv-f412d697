import { describe, expect, test } from "bun:test";
import { canPermanentlyDeleteUser } from "./account-rules";

describe("permanent account deletion", () => {
  test("an admin can delete a regular user", () => {
    expect(canPermanentlyDeleteUser("admin-1", "user-1", true, false)).toBe(true);
  });

  test("an admin cannot delete another admin", () => {
    expect(canPermanentlyDeleteUser("admin-1", "admin-2", true, true)).toBe(false);
  });

  test("an admin cannot delete their own account", () => {
    expect(canPermanentlyDeleteUser("admin-1", "admin-1", true, true)).toBe(false);
  });

  test("a regular user can delete their own account", () => {
    expect(canPermanentlyDeleteUser("user-1", "user-1", false, false)).toBe(true);
  });

  test("a regular user cannot delete another user", () => {
    expect(canPermanentlyDeleteUser("user-1", "user-2", false, false)).toBe(false);
  });
});
