import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function requireAdminOrManager(supabase: any, userId: string) {
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "manager"]);
  if (data && data.length > 0) return;
  // Individual edit-level grant on live monitoring confers the same ability.
  const { data: canEdit } = await supabase.rpc("has_edit_permission", {
    _user_id: userId,
    _perm: "view_monitoring",
  });
  if (canEdit === true) return;
  throw new Error("Forbidden: admin or manager role required");
}

// Target must be someone the caller is allowed to see (own dept, or admin/global scope).
async function requireTargetVisible(supabase: any, targetUserId: string) {
  const { data } = await supabase.rpc("list_visible_user_ids");
  const ok = ((data ?? []) as { user_id: string }[]).some((r) => r.user_id === targetUserId);
  if (!ok) throw new Error("Forbidden: this user is outside your department");
}

async function requireActivityInScope(supabase: any, activityId: string) {
  const { data: row } = await supabaseAdmin.from("break_logs").select("user_id").eq("id", activityId).maybeSingle();
  if (!row) throw new Error("Activity not found.");
  await requireTargetVisible(supabase, row.user_id);
}


export const adminStartActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        user_id: z.string().uuid(),
        reason: z.string().min(1).max(40),
        remarks: z.string().max(500).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await requireAdminOrManager(supabase, userId);
    await requireTargetVisible(supabase, data.user_id);

    const { data: open } = await supabaseAdmin
      .from("break_logs")
      .select("id")
      .eq("user_id", data.user_id)
      .eq("status", "out")
      .maybeSingle();
    if (open) throw new Error("User already has an open activity.");

    const { error } = await supabaseAdmin.from("break_logs").insert({
      user_id: data.user_id,
      reason: data.reason as any,
      remarks: data.remarks ?? null,
      out_time: new Date().toISOString(),
      status: "out",
    });
    if (error) {
      if (error.message?.includes("staff members are already out")) {
        throw new Error("8 staff members from your department are already out. Please wait for them to return before stepping out.");
      }
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const adminStopActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ activity_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await requireAdminOrManager(supabase, userId);
    await requireActivityInScope(supabase, data.activity_id);

    const { data: row } = await supabaseAdmin
      .from("break_logs")
      .select("id, out_time, remarks, status")
      .eq("id", data.activity_id)
      .maybeSingle();
    if (!row) throw new Error("Activity not found.");
    if (row.status !== "out") throw new Error("Activity is not open.");

    const inTime = new Date();
    const dur = Math.max(1, Math.round((inTime.getTime() - new Date(row.out_time).getTime()) / 60000));

    const { error } = await supabaseAdmin
      .from("break_logs")
      .update({
        in_time: inTime.toISOString(),
        duration_minutes: dur,
        status: "in",
      })
      .eq("id", data.activity_id);
    if (error) throw new Error(error.message);
    return { ok: true, duration_minutes: dur };
  });

async function requireAdmin(supabase: any, userId: string) {
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (!data) throw new Error("Forbidden: admin role required");
}

export const adminUpdateActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        activity_id: z.string().uuid(),
        reason: z.enum(["Tea Break", "Lunch", "Prayer", "Shopping", "Meeting", "Other"]).optional(),
        remarks: z.string().max(500).optional().nullable(),
        out_time: z.string().datetime().optional(),
        in_time: z.string().datetime().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdminOrManager(context.supabase, context.userId);
    await requireActivityInScope(context.supabase, data.activity_id);
    const { data: row } = await supabaseAdmin
      .from("break_logs")
      .select("out_time, in_time, status")
      .eq("id", data.activity_id)
      .maybeSingle();
    if (!row) throw new Error("Activity not found.");

    const patch: any = {};
    if (data.reason !== undefined) patch.reason = data.reason;
    if (data.remarks !== undefined) patch.remarks = data.remarks;
    if (data.out_time !== undefined) patch.out_time = data.out_time;
    if (data.in_time !== undefined) patch.in_time = data.in_time;

    const newOut = patch.out_time ?? row.out_time;
    const newIn = patch.in_time !== undefined ? patch.in_time : row.in_time;
    if (newIn) {
      patch.status = "in";
      patch.duration_minutes = Math.max(
        1,
        Math.round((new Date(newIn).getTime() - new Date(newOut).getTime()) / 60000),
      );
    } else {
      patch.status = "out";
      patch.duration_minutes = null;
    }

    const { error } = await supabaseAdmin.from("break_logs").update(patch).eq("id", data.activity_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminUpdateBreakLog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        break_id: z.string().uuid(),
        out_time: z.string().datetime(),
        in_time: z.string().datetime().nullable(),
        reason: z.enum(["Break", "Lunch", "Prayer", "Shopping", "Meeting", "Other"]),
        remarks: z.string().max(500).nullable(),
      })
      .refine(
        ({ out_time, in_time }) => in_time === null || new Date(in_time) >= new Date(out_time),
        { message: "In time must be at or after out time.", path: ["in_time"] },
      )
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { data: updated, error } = await (context.supabase.rpc as any)("admin_update_break_log", {
      _break_id: data.break_id,
      _out_time: data.out_time,
      _in_time: data.in_time,
      _reason: data.reason,
      _remarks: data.remarks,
    });
    if (error) throw new Error(error.message);
    return updated;
  });

export const adminDeleteActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ activity_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdminOrManager(context.supabase, context.userId);
    await requireActivityInScope(context.supabase, data.activity_id);
    const { error } = await supabaseAdmin.from("break_logs").delete().eq("id", data.activity_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
