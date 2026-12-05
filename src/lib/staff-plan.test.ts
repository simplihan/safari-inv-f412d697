import { describe, expect, test } from "bun:test";
import { staffPlanStatus } from "./staff-plan";

const now = Date.parse("2026-12-05T05:01:00Z");
const expiry = "2026-12-08T05:01:00Z";
const trial = { expires_at: expiry };
const plans = [{ id: "monthly", name: "Monthly" }, { id: "yearly", name: "Yearly" }, { id: "custom", name: "Team Plus" }];

describe("staff current plan selection", () => {
  test("unlimited overrides a running trial without needing an expiry", () => {
    expect(staffPlanStatus({ plan_id: "unlimited", status: "active", expires_at: null }, trial, plans, now).kind).toBe("unlimited");
  });
  test("each active paid plan takes priority over a running trial", () => {
    for (const plan of plans) {
      const result = staffPlanStatus({ plan_id: plan.id, status: "active", expires_at: expiry }, trial, plans, now);
      expect(result.kind).toBe("paid");
      expect(result.expiresAt).toBe(expiry);
    }
  });
  test("a user without a paid plan has their one-time running trial", () => {
    expect(staffPlanStatus(null, trial, plans, now).kind).toBe("trial");
  });
  test("legacy trial subscriptions are recognized as trials", () => {
    expect(staffPlanStatus({ plan_id: "trial", status: "active", expires_at: expiry }, null, plans, now).kind).toBe("trial");
  });
  test("existing misspelled trail subscriptions are recognized as trials", () => {
    expect(staffPlanStatus({ plan_id: "trail", status: "active", expires_at: expiry }, null, plans, now).kind).toBe("trial");
  });
  test("expired paid plans do not override a running trial", () => {
    expect(staffPlanStatus({ plan_id: "monthly", status: "active", expires_at: new Date(now).toISOString() }, trial, plans, now).kind).toBe("trial");
  });
  test("access expires exactly at the expiry time", () => {
    expect(staffPlanStatus(null, trial, plans, Date.parse(expiry)).kind).toBe("expired");
  });
  test("inactive unlimited is not unlimited access", () => {
    expect(staffPlanStatus({ plan_id: "unlimited", status: "expired", expires_at: null }, null, plans, now).kind).toBe("expired");
  });
  test("no subscription or trial means no current plan", () => {
    expect(staffPlanStatus(null, null, plans, now).kind).toBe("none");
  });
});