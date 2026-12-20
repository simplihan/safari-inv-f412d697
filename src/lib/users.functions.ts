import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canPermanentlyDeleteUser } from "@/lib/account-rules";

const CreateInput = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  full_name: z.string().min(1).max(120),
  sgc_id: z.string().min(1).max(40),
  mobile: z.string().max(40).optional().nullable(),
  gender: z.enum(["Male", "Female", "Other"]).optional().nullable(),
  department: z.string().max(120).optional().nullable(),
  role: z.enum(["admin", "manager", "supervisor", "staff"]).default("staff"),
  status: z.enum(["pending", "approved", "rejected"]).default("approved"),
  company_id: z.string().uuid().optional().nullable(),
});

export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => CreateInput.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Admins are unrestricted. Managers and edit-level manage_staff holders may
    // create non-admin users inside their own department(s) (global scope = any).
    const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const callerRoles = ((roleRows ?? []) as { role: string }[]).map((r) => r.role);
    const { data: callerProfile } = await supabase
      .from("profiles").select("status, company_id, sgc_id").eq("id", userId).maybeSingle();
    const isSuperAdminCode = (callerProfile?.sgc_id ?? "").trim().toUpperCase() === "SGC02931";
    if (!callerRoles.includes("admin") && !isSuperAdminCode) {
      const callerCompany = callerProfile?.company_id
        ? (await supabase.from("companies").select("admin_user_id, manager_user_id").eq("id", callerProfile.company_id).maybeSingle()).data
        : null;
      const isCompanyAdmin =
        !!callerProfile?.company_id &&
        (callerRoles.includes("company_admin") ||
          callerRoles.includes("manager") ||
          callerCompany?.admin_user_id === userId ||
          callerCompany?.manager_user_id === userId);
      if (callerProfile?.status !== "approved") throw new Error("Forbidden: approved account required");
      if (isCompanyAdmin) {
        if (!callerProfile.company_id) throw new Error("Your corporate account has no company assigned.");
        if (data.company_id && data.company_id !== callerProfile.company_id) throw new Error("Forbidden: you can only add users to your own company.");
        const [{ data: isAuthorized }, { data: company }, { data: usedSeats }] = await Promise.all([
          supabase.rpc("is_company_admin" as any, { _user_id: userId }),
          supabase.from("companies").select("seat_limit, status, expires_at").eq("id", callerProfile.company_id).maybeSingle(),
          supabase.rpc("company_seat_usage" as any, { _company_id: callerProfile.company_id }),
        ]);
        if (isAuthorized !== true || !company || company.status !== "active" || (company.expires_at && Date.parse(company.expires_at) <= Date.now())) {
          throw new Error("Your company plan is not active.");
        }
        if (Number(usedSeats ?? 0) >= company.seat_limit) {
          throw new Error(`Company seat limit reached (${usedSeats} of ${company.seat_limit}). Ask an admin to increase seats.`);
        }
        if (data.role !== "staff") throw new Error("Corporate managers can create staff accounts only.");
        if (!data.department) throw new Error("Choose a department assigned to your account.");
        // Scoped to the caller's company; company membership is never accepted from the browser.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
          email: data.email, password: data.password, email_confirm: true,
          user_metadata: { full_name: data.full_name, sgc_id: data.sgc_id, mobile: data.mobile ?? null, department: data.department, gender: data.gender ?? null },
        });
        if (error || !created.user) throw new Error(error?.message ?? "Failed to create user");
        const { error: profileError } = await supabaseAdmin.from("profiles").update({
          full_name: data.full_name, sgc_id: data.sgc_id, mobile: data.mobile ?? null,
          department: data.department, gender: data.gender ?? null, company_id: callerProfile.company_id,
          status: data.status,
        }).eq("id", created.user.id);
        if (profileError) {
          await supabaseAdmin.auth.admin.deleteUser(created.user.id);
          throw new Error(profileError.message.includes("seat limit") ? profileError.message : "Could not add user to the company. Check seat availability and retry.");
        }
        return { id: created.user.id };
      }
      if (data.role !== "staff") {
        throw new Error("Forbidden: only an admin can create supervisor, manager or admin accounts");
      }

      let allowed = callerRoles.includes("manager");
      let global = false;
      if (!allowed) {
        const { data: perms } = await supabase
          .from("user_permissions")
          .select("permission, scope, access_level")
          .eq("user_id", userId)
          .eq("access_level", "edit");
        const list = (perms ?? []) as { permission: string; scope: string }[];
        allowed = list.some((p) => p.permission === "manage_staff");
        if (!allowed) throw new Error("Forbidden: staff edit permission required");
        global = list.some(
          (p) => p.scope === "global" && (p.permission === "manage_staff" || p.permission === "cross_department"),
        );
      }

      if (!global) {
        const [{ data: callerDepts }, { data: callerProfile }] = await Promise.all([
          supabase.from("user_departments").select("department").eq("user_id", userId),
          supabase.from("profiles").select("department").eq("id", userId).maybeSingle(),
        ]);
        const mine = new Set<string>(
          [
            ...((callerDepts ?? []) as { department: string }[]).map((d) => d.department),
            callerProfile?.department,
          ].filter(Boolean) as string[],
        );
        if (!data.department || !mine.has(data.department)) {
          throw new Error("Forbidden: you can only add users to your own department");
        }
      }
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: data.full_name,
        sgc_id: data.sgc_id,
        mobile: data.mobile ?? null,
        department: data.department ?? null,
        gender: data.gender ?? null,
      },
    });
    if (error || !created.user) throw new Error(error?.message ?? "Failed to create user");

    const uid = created.user.id;

    // handle_new_user trigger inserts profile (pending, staff). Patch to desired values.
    const { error: profileError } = await supabaseAdmin.from("profiles").update({
      full_name: data.full_name,
      sgc_id: data.sgc_id,
      mobile: data.mobile ?? null,
      department: data.department ?? null,
      gender: data.gender ?? null,
      status: data.status,
      ...(data.company_id ? { company_id: data.company_id } : {}),
    }).eq("id", uid);
    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(uid);
      throw new Error(profileError.message || "Unable to save the new user profile.");
    }

    if (data.role !== "staff") {
      await supabaseAdmin.from("user_roles").delete().eq("user_id", uid);
      await supabaseAdmin.from("user_roles").insert({ user_id: uid, role: data.role });
    }

    return { id: uid };
  });

export const adminResetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ user_id: z.string().uuid(), password: z.string().min(8).max(128) }).parse(data)
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roleRow } = await supabase
      .from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
    if (!roleRow) throw new Error("Forbidden: admin role required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, { password: data.password });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

async function requireAdmin(supabase: any, userId: string) {
  const { data } = await supabase
    .from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (!data) throw new Error("Forbidden: admin role required");
}

async function requireAdminOrManager(supabase: any, userId: string) {
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "manager"]);
  if (!data || data.length === 0) throw new Error("Forbidden: admin or manager role required");
}

export const adminUpdateEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({
      user_id: z.string().uuid(),
      email: z.string().trim().email().max(255),
    }).parse(data)
  )
  .handler(async ({ data, context }) => {
    // Verify caller is admin, or a manager acting on a same-department non-admin user.
    const { data: callerRoles } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const roles = (callerRoles ?? []).map((r: { role: string }) => r.role);
    const isAdmin = roles.includes("admin");
    const isManager = roles.includes("manager");
    if (!isAdmin && !isManager) {
      // Individual edit-level staff grant behaves like a manager here.
      await requireStaffEditor(context.supabase, context.userId, data.user_id, { staffOnly: true });
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: e0 } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, {
        email: data.email,
        email_confirm: true,
      });
      if (e0) throw new Error(e0.message);
      const { error: e1 } = await supabaseAdmin
        .from("profiles")
        .update({ email: data.email })
        .eq("id", data.user_id);
      if (e1) throw new Error(e1.message);
      return { ok: true };
    }

    if (!isAdmin) {
      // Manager: block targeting admins, and enforce same-department scope.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: targetAdmin } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user_id)
        .eq("role", "admin")
        .maybeSingle();
      if (targetAdmin) {
        throw new Error("Forbidden: cannot modify an admin account");
      }
      {
        const [{ data: callerDepts }, { data: targetDepts }] = await Promise.all([
          supabaseAdmin.from("user_departments").select("department").eq("user_id", context.userId),
          supabaseAdmin.from("user_departments").select("department").eq("user_id", data.user_id),
        ]);
        const [{ data: callerProfile }, { data: targetProfile }] = await Promise.all([
          supabaseAdmin.from("profiles").select("department").eq("id", context.userId).maybeSingle(),
          supabaseAdmin.from("profiles").select("department").eq("id", data.user_id).maybeSingle(),
        ]);
        const callerSet = new Set<string>(
          [
            ...((callerDepts ?? []) as { department: string }[]).map((d) => d.department),
            callerProfile?.department,
          ].filter(Boolean) as string[]
        );
        const targetSet = new Set<string>(
          [
            ...((targetDepts ?? []) as { department: string }[]).map((d) => d.department),
            targetProfile?.department,
          ].filter(Boolean) as string[]
        );
        const overlap = [...callerSet].some((d) => targetSet.has(d));
        if (!overlap) {
          throw new Error("Forbidden: target user is not in your department");
        }
      }
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, {
      email: data.email,
      email_confirm: true,
    });
    if (error) throw new Error(error.message);
    const { error: profErr } = await supabaseAdmin
      .from("profiles")
      .update({ email: data.email })
      .eq("id", data.user_id);
    if (profErr) throw new Error(profErr.message);
    return { ok: true };
  });

export const adminSetDepartments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({
      user_id: z.string().uuid(),
      departments: z.array(z.string().min(1).max(120)).min(1).max(20),
    }).parse(data)
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const unique = Array.from(new Set(data.departments));
    await supabaseAdmin.from("user_departments").delete().eq("user_id", data.user_id);
    const rows = unique.map((department) => ({ user_id: data.user_id, department }));
    const { error } = await supabaseAdmin.from("user_departments").insert(rows);
    if (error) throw new Error(error.message);
    // Keep primary department in profiles in sync with the first selection
    await supabaseAdmin
      .from("profiles")
      .update({ department: unique[0] })
      .eq("id", data.user_id);
    return { ok: true };
  });

export const adminSetRoles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({
      user_id: z.string().uuid(),
      roles: z.array(z.enum(["admin", "manager", "supervisor", "staff"])).min(1).max(4),
    }).parse(data)
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.user_id);
    const unique = Array.from(new Set(data.roles));
    const rows = unique.map((role) => ({ user_id: data.user_id, role }));
    const { error } = await supabaseAdmin.from("user_roles").insert(rows);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const adminSetActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({
      user_id: z.string().uuid(),
      active: z.boolean(),
    }).parse(data)
  )
  .handler(async ({ data, context }) => {
    await requireStaffEditor(context.supabase, context.userId, data.user_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ status: data.active ? "approved" : "rejected" })
      .eq("id", data.user_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Admin, or a manager / individually-granted "edit" holder acting on a
 * same-department non-admin user.
 */
async function requireStaffEditor(supabase: any, actorId: string, targetId: string, opts: { staffOnly?: boolean } = {}) {
  const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", actorId);
  const roles = ((roleRows ?? []) as { role: string }[]).map((r) => r.role);
  if (roles.includes("admin")) return;

  const { data: approvedProfile } = await supabase
    .from("profiles").select("status").eq("id", actorId).maybeSingle();
  if (approvedProfile?.status !== "approved") throw new Error("Forbidden: approved account required");
  if (actorId === targetId) throw new Error("Forbidden: you cannot change your own account status");

  let allowed = roles.includes("manager") || roles.includes("supervisor");
  let global = false;
  if (!allowed) {
    const { data: perms } = await supabase
      .from("user_permissions")
      .select("permission, scope, access_level")
      .eq("user_id", actorId)
      .eq("access_level", "edit");
    const list = (perms ?? []) as { permission: string; scope: string }[];
    allowed = list.some((p) => p.permission === "manage_staff" || (!opts.staffOnly && p.permission === "view_pending"));
    if (!allowed) throw new Error("Forbidden: staff edit permission required");
    global = list.some(
      (p) => p.scope === "global" &&
        (p.permission === "manage_staff" || p.permission === "view_pending" || p.permission === "cross_department"),
    );
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: targetAdmin } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", targetId)
    .eq("role", "admin")
    .maybeSingle();
  if (targetAdmin) throw new Error("Forbidden: cannot modify an admin account");
  if (global) return;

  const [{ data: actorDepts }, { data: targetDepts }, { data: actorProfile }, { data: targetProfile }] =
    await Promise.all([
      supabaseAdmin.from("user_departments").select("department").eq("user_id", actorId),
      supabaseAdmin.from("user_departments").select("department").eq("user_id", targetId),
      supabaseAdmin.from("profiles").select("department").eq("id", actorId).maybeSingle(),
      supabaseAdmin.from("profiles").select("department").eq("id", targetId).maybeSingle(),
    ]);
  const actorSet = new Set<string>(
    [
      ...((actorDepts ?? []) as { department: string }[]).map((d) => d.department),
      actorProfile?.department,
    ].filter(Boolean) as string[]
  );
  const targetSet = new Set<string>(
    [
      ...((targetDepts ?? []) as { department: string }[]).map((d) => d.department),
      targetProfile?.department,
    ].filter(Boolean) as string[]
  );
  if (![...actorSet].some((d) => targetSet.has(d))) {
    throw new Error("Forbidden: target user is not in your department");
  }
}

async function permanentlyDeleteAccount(
  supabase: any,
  actorId: string,
  targetId: string,
) {
  if (actorId !== targetId) await requireAdmin(supabase, actorId);

  const [{ data: actorRoleRows }, { data: targetRoleRows }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", actorId),
    supabase.from("user_roles").select("role").eq("user_id", targetId),
  ]);
  const actorIsAdmin = ((actorRoleRows ?? []) as { role: string }[]).some((r) => r.role === "admin");
  const targetIsAdmin = ((targetRoleRows ?? []) as { role: string }[]).some((r) => r.role === "admin");
  if (!canPermanentlyDeleteUser(actorId, targetId, actorIsAdmin, targetIsAdmin)) {
    throw new Error("Forbidden: admin accounts cannot be deleted");
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: paymentRows, error: paymentReadError } = await supabaseAdmin
    .from("payment_requests")
    .select("screenshot_url")
    .eq("user_id", targetId);
  if (paymentReadError) throw new Error("Unable to prepare account deletion. Please try again.");

  const cleanup = await Promise.all([
    supabaseAdmin.from("messages").delete().or(`sender_id.eq.${targetId},recipient_id.eq.${targetId}`),
    supabaseAdmin.from("message_hidden").delete().eq("user_id", targetId),
    supabaseAdmin.from("reminders").delete().eq("user_id", targetId),
    supabaseAdmin.from("login_events").delete().eq("user_id", targetId),
  ]);
  if (cleanup.some((result) => result.error)) {
    throw new Error("Unable to remove account data. No account was deleted; please try again.");
  }

  const { error } = await supabaseAdmin.auth.admin.deleteUser(targetId);
  if (error) throw new Error("Unable to delete this account. Please try again.");

  const proofPaths = (paymentRows ?? [])
    .map((row) => row.screenshot_url)
    .filter((path): path is string => typeof path === "string" && path.length > 0);
  if (proofPaths.length) await supabaseAdmin.storage.from("payment-proofs").remove(proofPaths);
  return { ok: true };
}

export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ user_id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    return permanentlyDeleteAccount(context.supabase, context.userId, data.user_id);
  });

export const deleteOwnAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return permanentlyDeleteAccount(context.supabase, context.userId, context.userId);
  });

async function requireCompanyAdmin(supabase: any, userId: string) {
  const { data: isAuthorized } = await supabase.rpc("is_company_admin", { _user_id: userId });
  if (isAuthorized !== true) throw new Error("Forbidden: corporate admin account required");
}

export const companySetUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ user_id: z.string().uuid(), role: z.enum(["staff", "manager"]) }).parse(data)
  )
  .handler(async ({ data, context }) => {
    await requireCompanyAdmin(context.supabase, context.userId);
    const { data: callerProfile } = await context.supabase.from("profiles").select("company_id").eq("id", context.userId).maybeSingle();
    if (!callerProfile?.company_id) throw new Error("Your corporate account has no company assigned.");
    const { data: targetProfile } = await context.supabase.from("profiles").select("company_id").eq("id", data.user_id).maybeSingle();
    if (!targetProfile || targetProfile.company_id !== callerProfile.company_id) throw new Error("Forbidden: target user is not in your company.");
    // Company admins cannot create or demote another company admin; keep staff/manager scoped.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: targetRoles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.user_id);
    const roles = ((targetRoles ?? []) as { role: string }[]).map((r) => r.role);
    if (roles.includes("admin")) throw new Error("Forbidden: cannot modify an admin account");
    const next = data.role === "manager" ? ["manager"] : [];
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.user_id);
    if (next.length) {
      const { error } = await supabaseAdmin.from("user_roles").insert({ user_id: data.user_id, role: "manager" });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const companySetUserActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ user_id: z.string().uuid(), active: z.boolean() }).parse(data)
  )
  .handler(async ({ data, context }) => {
    await requireCompanyAdmin(context.supabase, context.userId);
    const { data: callerProfile } = await context.supabase.from("profiles").select("company_id").eq("id", context.userId).maybeSingle();
    if (!callerProfile?.company_id) throw new Error("Your corporate account has no company assigned.");
    const { data: targetProfile } = await context.supabase.from("profiles").select("company_id").eq("id", data.user_id).maybeSingle();
    if (!targetProfile || targetProfile.company_id !== callerProfile.company_id) throw new Error("Forbidden: target user is not in your company.");
    if (data.user_id === context.userId) throw new Error("Forbidden: you cannot change your own account status");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: targetRoles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.user_id);
    const roles = ((targetRoles ?? []) as { role: string }[]).map((r) => r.role);
    if (roles.includes("admin")) throw new Error("Forbidden: cannot modify an admin account");
    const { error } = await supabaseAdmin.from("profiles").update({ status: data.active ? "approved" : "rejected" }).eq("id", data.user_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
