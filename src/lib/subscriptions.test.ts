import { describe, expect, test } from "bun:test";
import { isSubscriptionActive, isUnlimitedSubscription, planSchema, type Subscription } from "./subscriptions";

const subscription = (patch: Partial<Subscription>): Subscription => ({
  user_id: "user-1",
  plan_id: "monthly",
  status: "active",
  expires_at: "2027-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  ...patch,
});

describe("unlimited subscriptions", () => {
  test("active unlimited access does not require an expiry date", () => {
    const value = subscription({ plan_id: "unlimited", expires_at: null });
    expect(isUnlimitedSubscription(value)).toBe(true);
    expect(isSubscriptionActive(value, Date.parse("2026-12-03T00:00:00.000Z"))).toBe(true);
  });

  test("expired unlimited access is not active", () => {
    const value = subscription({ plan_id: "unlimited", status: "expired", expires_at: null });
    expect(isUnlimitedSubscription(value)).toBe(false);
    expect(isSubscriptionActive(value)).toBe(false);
  });

  test("a paid plan still requires a future expiry date", () => {
    const value = subscription({ expires_at: "2026-01-01T00:00:00.000Z" });
    expect(isSubscriptionActive(value, Date.parse("2026-12-03T00:00:00.000Z"))).toBe(false);
  });
});

describe("additional admin plans", () => {
  test("custom plan pricing and duration are retained for checkout", () => {
    const plan = planSchema.parse({ name: "Verification Plan", description: "", price_qar: "12", duration_days: "14", badge_text: null, features: [], is_active: true });
    expect(plan.price_qar).toBe(12);
    expect(plan.duration_days).toBe(14);
  });
});
