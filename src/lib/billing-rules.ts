export const TRIAL_DURATION_MS = 3 * 24 * 60 * 60 * 1000;

export function discountedPrice(price: number, kind: "percentage" | "fixed", value: number) {
  const discount = Math.min(price, Math.round((kind === "percentage" ? price * value / 100 : value) * 100) / 100);
  return { original: price, discount, total: Math.round((price - discount) * 100) / 100 };
}

export function trialIsActive(expiresAt: string | null, now = Date.now()) {
  return expiresAt !== null && Date.parse(expiresAt) > now;
}

export function canUseApp(admin: boolean, paidOrUnlimited: boolean, trialExpiry: string | null, now = Date.now()) {
  return admin || paidOrUnlimited || trialIsActive(trialExpiry, now);
}

export function canOpenChatSettings(roles: readonly string[]) {
  return roles.some((role) => ["admin", "manager", "company_admin"].includes(role));
}