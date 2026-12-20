import { isUnlimitedRecord } from "@/lib/unlimited";

type CurrentSubscription = { plan_id: string; status: string; expires_at: string | null };
type Trial = { expires_at: string };
type PlanName = { id: string; name: string };

export function staffPlanStatus(subscription: CurrentSubscription | null, trial: Trial | null, plans: readonly PlanName[], now = Date.now()) {
  if (isUnlimitedRecord(subscription)) {
    return { kind: "unlimited", name: "Unlimited", expiresAt: null } as const;
  }
  if (subscription?.status === "active" && subscription.expires_at && Date.parse(subscription.expires_at) > now) {
    const isTrial = subscription.plan_id === "trial" || subscription.plan_id === "trail";
    const name = isTrial ? "3-day trial" : plans.find((plan) => plan.id === subscription.plan_id)?.name ?? subscription.plan_id;
    return { kind: isTrial ? "trial" : "paid", name, expiresAt: subscription.expires_at } as const;
  }
  if (trial && Date.parse(trial.expires_at) > now) {
    return { kind: "trial", name: "3-day trial", expiresAt: trial.expires_at } as const;
  }
  return { kind: subscription || trial ? "expired" : "none", name: subscription || trial ? "Expired · No active plan" : "No active plan", expiresAt: null } as const;
}