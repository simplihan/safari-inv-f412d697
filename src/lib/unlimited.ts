export type SubscriptionEvaluationStatus = "unlimited" | "active" | "trial" | "expired" | "none";

export type SubscriptionEvaluation = {
  status: SubscriptionEvaluationStatus;
  isActive: boolean;
  isTrial: boolean;
  isExpired: boolean;
  label: string;
};

/**
 * Unlimited entitlement always wins over trial/expired checks.
 * Supports user_subscriptions rows, profile/company rows, and API payloads.
 */
export function isUnlimitedRecord(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (record.is_unlimited === true) return true;

  const statusRaw = record.subscription_status ?? record.status;
  const status = typeof statusRaw === "string" ? statusRaw.trim().toLowerCase() : "";
  if (status === "unlimited") return true;

  const planRaw = record.plan ?? record.plan_id;
  const plan = typeof planRaw === "string" ? planRaw.trim().toLowerCase() : "";
  if (plan === "unlimited" && !["expired", "cancelled", "inactive", "rejected"].includes(status)) {
    return true;
  }

  const expiryRaw = record.subscription_expires_at ?? record.expires_at;
  if (typeof expiryRaw === "string" && expiryRaw) {
    const year = new Date(expiryRaw).getUTCFullYear();
    if (Number.isFinite(year) && year >= 2090) return true;
  }
  return false;
}

export function evaluateSubscription(
  subscription: unknown,
  options: { trialEndsAt?: string | null; now?: number; user?: unknown; company?: unknown } = {},
): SubscriptionEvaluation {
  if (
    isUnlimitedRecord(subscription) ||
    isUnlimitedRecord(options.user) ||
    isUnlimitedRecord(options.company)
  ) {
    return {
      status: "unlimited",
      isActive: true,
      isTrial: false,
      isExpired: false,
      label: "Unlimited",
    };
  }

  const now = options.now ?? Date.now();
  const sub =
    subscription && typeof subscription === "object"
      ? (subscription as Record<string, unknown>)
      : null;
  const planId = typeof sub?.plan_id === "string" ? sub.plan_id.trim().toLowerCase() : "";
  const status = typeof sub?.status === "string" ? sub.status.trim().toLowerCase() : "";
  const expiresAt = typeof sub?.expires_at === "string" ? sub.expires_at : null;
  const expiryActive = !!expiresAt && Date.parse(expiresAt) > now;

  if (status === "active" && expiryActive) {
    if (planId === "trial" || planId === "trail") {
      return {
        status: "trial",
        isActive: true,
        isTrial: true,
        isExpired: false,
        label: "Trial",
      };
    }
    if (planId && planId !== "free") {
      return {
        status: "active",
        isActive: true,
        isTrial: false,
        isExpired: false,
        label: "Active",
      };
    }
  }

  const trialEnds =
    options.trialEndsAt ??
    (typeof sub?.trial_ends_at === "string" ? sub.trial_ends_at : null);
  if (trialEnds && Date.parse(trialEnds) > now) {
    return {
      status: "trial",
      isActive: true,
      isTrial: true,
      isExpired: false,
      label: "Trial",
    };
  }

  if (sub || trialEnds || options.trialEndsAt) {
    return {
      status: "expired",
      isActive: false,
      isTrial: false,
      isExpired: true,
      label: "Expired",
    };
  }

  return {
    status: "none",
    isActive: false,
    isTrial: false,
    isExpired: false,
    label: "No active plan",
  };
}
