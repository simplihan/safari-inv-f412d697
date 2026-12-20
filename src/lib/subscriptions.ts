import { z } from "zod";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { evaluateSubscription, isUnlimitedRecord } from "@/lib/unlimited";

export { evaluateSubscription, isUnlimitedRecord };

export type Plan = Database["public"]["Tables"]["subscription_plans"]["Row"];
export type PaymentSettings = Database["public"]["Tables"]["payment_settings"]["Row"];
export type PaymentRequest = Database["public"]["Tables"]["payment_requests"]["Row"];
export type Subscription = Database["public"]["Tables"]["user_subscriptions"]["Row"];
export type PaymentMethod = Database["public"]["Tables"]["payment_methods"]["Row"];
export type Coupon = Database["public"]["Tables"]["coupons"]["Row"];
export async function editUserPlanAndDate(input: { userId: string; planId: string; planName: string; expiresAt: string | null }): Promise<{ data: Subscription | null; error: string | null }> {
  const parsed = z.object({
    userId: z.string().uuid(),
    planId: z.string().trim().min(1).max(100),
    planName: z.string().trim().min(1).max(100),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
  }).safeParse(input);
  if (!parsed.success) return { data: null, error: parsed.error.issues[0]?.message ?? "Check the plan and expiry fields." };
  if (!parsed.data.expiresAt && parsed.data.planId !== "unlimited") return { data: null, error: "Set an expiry date for this plan." };
  const { data, error } = await supabase.rpc("admin_edit_user_plan_and_date", {
    _user_id: parsed.data.userId,
    _plan_id: parsed.data.planId,
    _plan_name: parsed.data.planName,
    _expires_at: parsed.data.expiresAt,
  });
  if (error) return { data: null, error: error.message };
  return { data, error: null };
}
export type CouponQuote = { original: number; discount: number; total: number; code?: string };
export async function previewCoupon(planId: string, code: string): Promise<CouponQuote> {
  const { data, error } = await supabase.rpc("preview_coupon", { _plan_id: planId, _code: code });
  if (error) throw new Error(error.message);
  const parsed = z.object({ original: z.number(), discount: z.number(), total: z.number(), code: z.string().optional() }).parse(data);
  return parsed;
}
export async function validateCoupon(code: string, planAmount: number): Promise<CouponQuote> {
  const { data, error } = await supabase.rpc("validate_coupon_code", { _code: code, _plan_amount: planAmount });
  if (error) throw new Error(error.message);
  const parsed = z.object({ original: z.number(), discount: z.number(), total: z.number(), code: z.string().optional() }).parse(data);
  return parsed;
}
export const planSchema = z.object({
  name: z.string().trim().min(1).max(100), description: z.string().trim().max(1000),
  price_qar: z.coerce.number().positive().max(9999999999.99).multipleOf(0.01),
  duration_days: z.coerce.number().int().min(1).max(36500),
  badge_text: z.string().trim().max(100).nullable(),
  features: z.array(z.string().trim().min(1).max(300)).max(30), is_active: z.boolean(),
});
export const referenceSchema = z.string().trim().min(3, "Enter a transaction reference of at least 3 characters.").max(150);
export const qar = (amount: number) => `${new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(amount)} QAR`;
export const featuresOf = (plan: Plan): string[] => Array.isArray(plan.features) ? plan.features.filter((v): v is string => typeof v === "string") : [];
export const isUnlimitedSubscription = (subscription: unknown) => isUnlimitedRecord(subscription);
export const isSubscriptionActive = (subscription: Subscription | null, now = Date.now()) =>
  evaluateSubscription(subscription, { now }).isActive;
export const paymentReady = (settings: PaymentSettings | null) => !!(settings?.ooredoo_qr_url && settings.ooredoo_number && settings.upi_qr_url && settings.upi_id);
export function paymentError(error: unknown): string {
  const message = (error as { message?: string })?.message ?? "";
  if (message.includes("pending verification") || message.includes("payment_one_pending")) return "You already have a payment pending verification.";
  if (message.includes("transaction reference") || message.includes("payment_transaction_unique")) return "This transaction reference has already been submitted.";
  if (message.includes("price has changed")) return "The plan price has changed. Please reopen checkout before paying.";
  if (message.includes("not configured")) return "Payment accounts are not configured yet.";
  if (message.includes("already been reviewed")) return "This payment has already been reviewed. Refresh the queue.";
  if (message.includes("unavailable")) return "This plan is currently unavailable.";
  if (message.toLowerCase().includes("coupon")) return message;
  return "Unable to save this payment. Please try again.";
}
export function validatePaymentImage(file: File, allowGif = false) {
  const acceptedTypes = allowGif ? ["image/png", "image/jpeg", "image/webp", "image/gif"] : ["image/png", "image/jpeg", "image/webp"];
  if (!acceptedTypes.includes(file.type)) throw new Error(`Choose a ${allowGif ? "PNG, JPEG, WebP or GIF" : "PNG, JPEG or WebP"} image.`);
  if (file.size > 5 * 1024 * 1024) throw new Error("The image must be 5 MB or smaller.");
}
export async function uploadPaymentImage(bucket: "payment-proofs" | "payment-qr", file: File, userId: string) {
  validatePaymentImage(file, bucket === "payment-qr");
  const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : file.type === "image/gif" ? "gif" : "jpg";
  const suffix = crypto.randomUUID().slice(0, 8);
  const path = bucket === "payment-qr" ? `${userId}/payment-qr-${Date.now()}-${suffix}.${extension}` : `${userId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: bucket === "payment-qr" });
  if (error) {
    console.error("Payment image upload failed", { bucket, path, contentType: file.type, size: file.size, error });
    throw new Error(`Image upload failed: ${error.message}`);
  }
  return path;
}
export async function paymentImageUrl(bucket: "payment-proofs" | "payment-qr", path: string) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60);
  if (error) throw new Error("Unable to load the payment image.");
  return data.signedUrl;
}
export const subscriptionOptions = (userId: string) => queryOptions({
  queryKey: ["subscriptions", "overview", userId],
  queryFn: async () => {
    const [plans, settings, requests, subscription, methods, trial, planSnapshot, profile] = await Promise.all([
      supabase.from("subscription_plans").select("*").order("duration_days"),
      supabase.from("payment_settings").select("*").single(),
      supabase.from("payment_requests").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
      supabase.from("user_subscriptions").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("payment_methods").select("*").eq("active", true).order("created_at"),
      supabase.from("subscription_trials").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("user_subscription_plan_snapshots").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    ]);
    for (const result of [plans, settings, requests, subscription, methods, trial, planSnapshot, profile]) if (result.error) throw new Error("Unable to load subscription information.");
    const profileRow = profile.data as (Record<string, unknown> & { company_id?: string | null }) | null;
    const companyRow = profileRow?.company_id
      ? (await supabase.from("companies").select("*").eq("id", profileRow.company_id).maybeSingle()).data
      : null;
    const config = settings.data;
    const [ooredooImage, upiImage] = config ? await Promise.all([
      paymentImageUrl("payment-qr", config.ooredoo_qr_url), paymentImageUrl("payment-qr", config.upi_qr_url),
    ]) : ["", ""];
    const paymentMethods = await Promise.all((methods.data ?? []).map(async (method) => ({ ...method, image: await paymentImageUrl("payment-qr", method.qr_path) })));
    return { plans: plans.data ?? [], settings: config, requests: requests.data ?? [], subscription: subscription.data, ooredooImage, upiImage, paymentMethods, trial: trial.data, planSnapshot: planSnapshot.data, profile: profileRow, company: companyRow };
  }, staleTime: 5000, refetchInterval: 15000, refetchOnWindowFocus: true,
});

export const paymentAdminOptions = (status: string, page: number) => queryOptions({
  queryKey: ["subscriptions", "queue", status, page],
  queryFn: async () => {
    const [queue, pending] = await Promise.all([
      supabase.from("payment_requests").select("*", { count: "exact" }).eq("status", status).order("created_at", { ascending: false }).range(page * 20, page * 20 + 19),
      supabase.from("payment_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    if (queue.error || pending.error) throw new Error("Unable to load payment requests.");
    return { requests: queue.data ?? [], total: queue.count ?? 0, pending: pending.count ?? 0 };
  }, refetchInterval: 15000,
});
