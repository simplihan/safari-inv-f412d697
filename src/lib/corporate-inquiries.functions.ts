import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import type { Database } from "@/integrations/supabase/types";

const inquirySchema = z.object({
  company_name: z.string().trim().min(1).max(200),
  contact_name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(254),
  whatsapp: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use an international number such as +97412345678."),
  expected_users: z.string().trim().min(1).max(100),
  message: z.string().trim().min(1).max(5000),
});

const RATE_WINDOW_MS = 15 * 60_000;
const RATE_LIMIT = 5;
const submissionWindows = new Map<string, { count: number; expiresAt: number }>();

function allowSubmission(): boolean {
  const request = getRequest();
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = request.headers.get("x-real-ip") || forwardedFor || "unknown";
  const now = Date.now();
  const current = submissionWindows.get(address);
  if (!current || current.expiresAt <= now) {
    submissionWindows.set(address, { count: 1, expiresAt: now + RATE_WINDOW_MS });
    if (submissionWindows.size > 2_000) {
      for (const [key, value] of submissionWindows) if (value.expiresAt <= now) submissionWindows.delete(key);
    }
    return true;
  }
  if (current.count >= RATE_LIMIT) return false;
  current.count += 1;
  return true;
}

export const submitCorporateInquiry = createServerFn({ method: "POST" })
  .inputValidator((value) => inquirySchema.parse(value))
  .handler(async ({ data }) => {
    if (!allowSubmission()) throw new Error("Too many inquiries from this connection. Please try again later.");

    const url = process.env.SUPABASE_URL;
    const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !publicKey) throw new Error("Contact form is temporarily unavailable.");

    const publicClient = createClient<Database>(url, publicKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await publicClient.from("corporate_inquiries").insert(data);
    if (error) throw new Error("Unable to save your inquiry. Please try again.");

    let emailNotified = false;
    try {
      const result = await sendTemplateEmail("corporate-inquiry", "", {
        templateData: data,
        idempotencyKey: crypto.randomUUID(),
        replyTo: data.email,
      });
      emailNotified = result.sent;
    } catch (error) {
      console.error("Corporate inquiry notification email failed", error instanceof Error ? error.message : "unknown error");
    }

    return { ok: true as const, emailNotified };
  });
