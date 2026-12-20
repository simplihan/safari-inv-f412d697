import { friendlyError } from "@/lib/friendly-error";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Component, type ReactNode, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Search, Pencil, UserPlus, KeyRound, Power, ShieldCheck, Trash2, Infinity as InfinityIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { adminCreateUser, adminResetPassword, adminSetRoles, adminSetActive, adminUpdateEmail, adminSetDepartments, adminDeleteUser } from "@/lib/users.functions";
import { useDepartments } from "@/hooks/use-departments";
import { ConfirmationCard } from "@/components/confirmation-card";
import { useQuery } from "@tanstack/react-query";
import { staffPlanStatus } from "@/lib/staff-plan";
import { RegistrationSwitch } from "@/components/registration-switch";

export const Route = createFileRoute("/app/staff")({
  component: Staff,
  head: () => ({ meta: [
    { title: "Staff Management | Break Pulse" },
    { name: "description", content: "Manage Break Pulse staff accounts, permissions and current subscription plans." },
    { property: "og:title", content: "Staff Management | Break Pulse" },
    { property: "og:description", content: "Manage Break Pulse staff accounts, permissions and current subscription plans." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

function Staff() {
  const { user, profile, canManage, isAdmin, isSuperAdmin, isManager, isCompanyAdmin, hasPermission, hasEditPermission, hasGlobalPermission } = useAuth();
  const allowed = canManage || hasPermission("manage_staff");
  const canEdit = isAdmin || isManager || isCompanyAdmin || hasEditPermission("manage_staff");
  const setActive = useServerFn(adminSetActive);
  const deleteUser = useServerFn(adminDeleteUser);
  const [rows, setRows] = useState<any[]>([]);
  const planQuery = useQuery({
    queryKey: ["staff-current-plans", user?.id],
    enabled: !!user && isAdmin,
    queryFn: async () => {
      const [subscriptions, trials, plans, snapshots] = await Promise.all([
        supabase.from("user_subscriptions").select("user_id, plan_id, status, expires_at"),
        supabase.from("subscription_trials").select("user_id, expires_at"),
        supabase.from("subscription_plans").select("id, name"),
        supabase.from("user_subscription_plan_snapshots").select("user_id, plan_id, plan_name, plan_features"),
      ]);
      if (subscriptions.error || trials.error || plans.error || snapshots.error) throw new Error("Unable to load current plans.");
      return {
        subscriptions: new Map((subscriptions.data ?? []).map((row) => [row.user_id, row])),
        trials: new Map((trials.data ?? []).map((row) => [row.user_id, row])),
        plans: plans.data ?? [],
        snapshots: new Map((snapshots.data ?? []).map((row) => [row.user_id, row])),
      };
    },
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });
  const unlimitedIds = new Set(Array.from(planQuery.data?.subscriptions.values() ?? []).filter((row) => row.plan_id === "unlimited" && row.status === "active").map((row) => row.user_id));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<any | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [permTarget, setPermTarget] = useState<any | null>(null);

  const load = async () => {
    const scopedCompanyId = !isAdmin && isCompanyAdmin ? profile?.company_id ?? null : null;
    let profilesQuery = supabase.from("profiles").select("*").order("full_name");
    if (scopedCompanyId) profilesQuery = profilesQuery.eq("company_id", scopedCompanyId);
    const { data: profiles } = await profilesQuery;
    const visibleProfiles = (profiles ?? []).filter((p: any) => {
      if (!scopedCompanyId) return true;
      if ((p.sgc_id ?? "").trim().toUpperCase() === "SGC02931") return false;
      return p.company_id === scopedCompanyId;
    });
    const visibleIds = visibleProfiles.map((p: any) => p.id);
    let rolesQuery = supabase.from("user_roles").select("user_id, role");
    if (scopedCompanyId) {
      if (visibleIds.length === 0) {
        setRows([]);
        return;
      }
      rolesQuery = rolesQuery.in("user_id", visibleIds);
    }
    const { data: roles } = await rolesQuery;
    const roleMap = new Map<string, string[]>();
    (roles ?? []).forEach((r: any) => {
      const arr = roleMap.get(r.user_id) ?? [];
      arr.push(r.role); roleMap.set(r.user_id, arr);
    });
    setRows(visibleProfiles.map((p: any) => ({ ...p, roles: roleMap.get(p.id) ?? [] })));
  };

  useEffect(() => { load(); }, [isAdmin, isCompanyAdmin, profile?.company_id]);
  if (!allowed) return <Navigate to="/app/dashboard" />;

  const filtered = rows.filter((r) =>
    !q || r.full_name?.toLowerCase().includes(q.toLowerCase()) || r.email?.toLowerCase().includes(q.toLowerCase())
  );

  const toggleActive = async (r: any) => {
    const active = r.status !== "approved";
    try {
      await setActive({ data: { user_id: r.id, active } });
      toast.success(active ? "User activated" : "User deactivated");
      load();
    } catch (e: any) {
      toast.error(friendlyError(e));
    }
  };

  const toggleUnlimited = async (r: any) => {
    const enabled = !unlimitedIds.has(r.id);
    setBusyId(r.id);
    const { error } = await supabase.rpc("set_unlimited_subscription", { _user_id: r.id, _enabled: enabled });
    if (error) toast.error(friendlyError(error));
    else {
      toast.success(enabled ? "Unlimited access granted" : "Unlimited access removed");
      await Promise.all([load(), planQuery.refetch()]);
    }
    setBusyId(null);
  };

  const removeUser = async (r: any) => {
    setBusyId(r.id);
    try {
      await deleteUser({ data: { user_id: r.id } });
      toast.success("User permanently deleted");
      setDeleteTarget(null);
      await load();
    } catch (e: any) {
      toast.error(friendlyError(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold">Staff management</h1>
          <p className="text-muted-foreground mt-1">{rows.length} total members</p>
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 xl:w-96">
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search..." className="pl-9" />
          </div>
          {canEdit && (
            <Button onClick={() => setCreating(true)} className="shrink-0 gradient-primary text-primary-foreground border-0">
              <UserPlus className="h-4 w-4 mr-2" /> Add user
            </Button>
          )}
        </div>
      </div>
      <RegistrationSwitch />
      <div className="grid gap-3">
        {filtered.map((r) => {
          const currentSubscription = planQuery.data?.subscriptions.get(r.id) ?? null;
          const currentPlan = staffPlanStatus(currentSubscription, planQuery.data?.trials.get(r.id) ?? null, planQuery.data?.plans ?? []);
          const savedPlan = planQuery.data?.snapshots.get(r.id);
          const preservedPlanName = savedPlan && savedPlan.plan_id === currentSubscription?.plan_id && currentSubscription.status === "active" && currentSubscription.expires_at && Date.parse(currentSubscription.expires_at) > Date.now()
            ? savedPlan.plan_name
            : currentPlan.name;
          return (
          <Card key={r.id} className="glass">
            <CardContent className="p-4 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
              <Avatar className="h-11 w-11 shrink-0">
                <AvatarImage src={r.profile_image ?? undefined} />
                <AvatarFallback className="gradient-primary text-primary-foreground">
                  {r.full_name?.split(" ").map((n: string) => n[0]).slice(0, 2).join("")}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 break-words font-semibold">{r.full_name}</p>
                  <Badge variant="outline">Employee Number: {r.sgc_id}</Badge>
                  {r.roles.map((rl: string) => <Badge key={rl} variant="secondary" className="capitalize">{rl}</Badge>)}
                  <Badge className={
                    r.status === "approved" ? "bg-success/20 text-foreground border-success/40" :
                    r.status === "pending" ? "bg-warning/20 text-foreground border-warning/40" :
                    "bg-destructive/20 text-foreground border-destructive/40"
                  }>{r.status}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1 break-words">
                  {r.email} · {r.department ?? "—"} · 🎂 {r.birth_date
                    ? new Date(r.birth_date + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
                    : "not set"}
                </p>
                {isAdmin && <div className="flex flex-wrap items-center gap-2 mt-2" aria-label="Current plan">
                  {r.roles.includes("admin") ? <Badge variant="outline" className="border-success/40 text-success">Admin · Unrestricted</Badge>
                    : planQuery.isPending ? <span className="text-xs text-muted-foreground">Loading plan…</span>
                    : planQuery.isError ? <Button size="sm" variant="outline" onClick={() => planQuery.refetch()}>Retry plans</Button>
                    : <>
                      <Badge variant="outline" className={currentPlan.kind === "trial" ? "border-warning/40 text-foreground" : currentPlan.kind === "paid" || currentPlan.kind === "unlimited" ? "border-success/40 text-success" : "text-muted-foreground"}>
                        {currentPlan.kind === "unlimited" && <InfinityIcon className="h-3 w-3 mr-1" />}{preservedPlanName}
                      </Badge>
                      {currentPlan.expiresAt && <span className="text-xs text-muted-foreground">Valid until {new Date(currentPlan.expiresAt).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>}
                    </>}
                </div>}
              </div>
              <div aria-label={`Actions for ${r.full_name}`} className="col-span-2 flex min-w-0 flex-wrap items-center gap-2 sm:col-span-1 sm:col-start-2 [&>button]:shrink-0">
              {canEdit && (
                <Button size="sm" variant="outline" onClick={() => setEditing(r)}>
                  <Pencil className="h-4 w-4 mr-1" /> Edit
                </Button>
              )}
              {isAdmin && (
                <Button size="sm" variant="outline" onClick={() => setPermTarget(r)}>
                  <ShieldCheck className="h-4 w-4 mr-1" /> Permissions
                </Button>
              )}
              {canEdit && (
                <Button
                  size="sm"
                  variant={r.status === "approved" ? "outline" : "default"}
                  onClick={() => toggleActive(r)}
                  className={r.status === "approved" ? "" : "gradient-primary text-primary-foreground border-0"}
                >
                  <Power className="h-4 w-4 mr-1" />
                  {r.status === "approved" ? "Deactivate" : "Activate"}
                </Button>
              )}
              {isAdmin && !r.roles.includes("admin") && (
                <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => toggleUnlimited(r)}>
                  <InfinityIcon className="h-4 w-4 mr-1" />
                  {unlimitedIds.has(r.id) ? "Remove unlimited" : "Make unlimited"}
                </Button>
              )}
              {isAdmin && r.id !== user?.id && !r.roles.includes("admin") && (
                <Button size="sm" variant="destructive" disabled={busyId === r.id} onClick={() => setDeleteTarget(r)}>
                  <Trash2 className="h-4 w-4 mr-1" /> Delete
                </Button>
              )}
              </div>
            </CardContent>
          </Card>
        ); })}
      </div>
      <EditDialog user={editing} onClose={() => setEditing(null)} onSaved={load} isAdmin={isAdmin} isSuperAdmin={isSuperAdmin} canEditEmail={isAdmin || isManager} />
      {creating && <AddUserErrorBoundary onClose={() => setCreating(false)}><CreateDialog
        isAdmin={isAdmin}
        canAssignAnyDepartment={isAdmin || isCompanyAdmin || (!isManager && (hasGlobalPermission("manage_staff") || hasGlobalPermission("cross_department")))}
        userId={user?.id ?? ""}
        primaryDepartment={profile?.department ?? null}
        defaultCompanyId={(profile as any)?.company_id ?? null}
        onClose={() => setCreating(false)}
        onCreated={load}
      /></AddUserErrorBoundary>}
      {permTarget && <PermissionsDialog user={permTarget} onClose={() => setPermTarget(null)} />}
      <ConfirmationCard open={!!deleteTarget} title={`Permanently delete ${deleteTarget?.full_name ?? "user"}?`} description="Their account, activity, chats and login history will be removed. This cannot be undone." label="Delete permanently" destructive onCancel={() => setDeleteTarget(null)} onConfirm={async () => { if (deleteTarget) await removeUser(deleteTarget); }} />
    </div>
  );
}

function EditDialog({ user, onClose, onSaved, isAdmin, isSuperAdmin, canEditEmail }: any) {
  const [form, setForm] = useState<any>(null);
  const [roles, setRoles] = useState<string[]>(["staff"]);
  const [newPwd, setNewPwd] = useState("");
  const [extraDepts, setExtraDepts] = useState<string[]>([]);
  const [origEmail, setOrigEmail] = useState<string>("");
  const [origDepts, setOrigDepts] = useState<string[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const safeCompanies = Array.isArray(companies) ? companies : [];
  const resetPwd = useServerFn(adminResetPassword);
  const setRolesFn = useServerFn(adminSetRoles);
  const updateEmailFn = useServerFn(adminUpdateEmail);
  const setDeptsFn = useServerFn(adminSetDepartments);
  const { names: deptNames } = useDepartments();
  const safeDeptNames = Array.isArray(deptNames) ? deptNames : [];
  useEffect(() => {
    if (!isSuperAdmin) return;
    let cancelled = false;
    supabase.from("companies").select("id, name").order("name").then(({ data, error }) => {
      if (cancelled) return;
      setCompanies(error ? [] : ((data ?? []) as { id: string; name: string }[]));
    });
    return () => { cancelled = true; };
  }, [isSuperAdmin]);
  useEffect(() => {
    if (user) {
      setForm({
        full_name: user.full_name,
        sgc_id: user.sgc_id,
        department: user.department,
        mobile: user.mobile,
        status: user.status,
        email: user.email,
        birth_date: user.birth_date,
        gender: user.gender ?? "",
        company_id: user.company_id ?? null,
      });
      setRoles(user.roles?.length ? user.roles : ["staff"]);
      setNewPwd("");
      setOrigEmail(user.email ?? "");
      // Load multi-department assignments
      supabase
        .from("user_departments")
        .select("department")
        .eq("user_id", user.id)
        .then(({ data }) => {
          const list = (data ?? []).map((r: any) => r.department);
          // Make sure primary department is included
          if (user.department && !list.includes(user.department)) list.push(user.department);
          setExtraDepts(list);
          setOrigDepts([...list].sort());
        });
    }
  }, [user]);
  if (!user || !form) return null;
  const toggleRole = (r: string) => {
    setRoles((prev) => prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]);
  };
  const toggleDept = (d: string) => {
    setExtraDepts((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]);
  };
  const save = async () => {
    const { email: newEmail, ...rawPatch } = form;
    const patch: {
      full_name?: string;
      sgc_id?: string | null;
      department?: string | null;
      mobile?: string | null;
      status?: "approved" | "pending" | "rejected";
      birth_date?: string | null;
      gender?: string | null;
      company_id?: string | null;
    } = {};
    if (rawPatch.full_name !== undefined) patch.full_name = rawPatch.full_name;
    if (rawPatch.sgc_id !== undefined) patch.sgc_id = rawPatch.sgc_id;
    if (rawPatch.department !== undefined) patch.department = rawPatch.department;
    if (rawPatch.mobile !== undefined) patch.mobile = rawPatch.mobile;
    if (rawPatch.status !== undefined) patch.status = rawPatch.status;
    if (rawPatch.birth_date !== undefined) patch.birth_date = rawPatch.birth_date;
    if (rawPatch.gender !== undefined) patch.gender = rawPatch.gender;
    if (isSuperAdmin && rawPatch.company_id !== undefined) patch.company_id = rawPatch.company_id || null;
    const { data: updatedRows, error } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", user.id)
      .select("id");
    if (error) return toast.error(error.message || friendlyError(error));
    if (!updatedRows || updatedRows.length === 0) {
      return toast.error("Update failed: no profile row was updated (blocked by permissions or RLS).");
    }
    // Email change (admin or manager)
    if (canEditEmail && newEmail && newEmail !== origEmail) {
      try {
        await updateEmailFn({ data: { user_id: user.id, email: newEmail } });
      } catch (e: any) {
        return toast.error(e?.message ?? friendlyError(e));
      }
    }
    if (isAdmin) {
      const sorted = [...roles].sort().join(",");
      const current = [...(user.roles ?? [])].sort().join(",");
      if (sorted !== current) {
        if (roles.length === 0) return toast.error("Assign at least one role");
        const { error: deleteRolesError } = await supabase.from("user_roles").delete().eq("user_id", user.id);
        if (deleteRolesError) return toast.error(deleteRolesError.message || "Unable to update roles.");
        const { error: insertRolesError } = await supabase
          .from("user_roles")
          .insert(roles.map((role) => ({ user_id: user.id, role: role as any })));
        if (insertRolesError) return toast.error(insertRolesError.message || "Unable to sync user_roles.");
      }
      // Department assignments
      const deptSorted = [...extraDepts].sort().join(",");
      const deptOrig = origDepts.join(",");
      if (deptSorted !== deptOrig) {
        if (extraDepts.length === 0) {
          if (!isAdmin) return toast.error("Assign at least one department");
        } else {
          try {
            await setDeptsFn({ data: { user_id: user.id, departments: extraDepts } });
          } catch (e: any) {
            return toast.error(e?.message ?? friendlyError(e));
          }
        }
      }
    }
    toast.success("Saved");
    await onSaved?.();
    onClose();
  };
  const doResetPwd = async () => {
    if (newPwd.length < 8) return toast.error("Password must be at least 8 chars");
    try {
      await resetPwd({ data: { user_id: user.id, password: newPwd } });
      toast.success("Password reset");
      setNewPwd("");
    } catch (e: any) {
      toast.error(friendlyError(e));
    }
  };
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="glass-strong w-[95vw] sm:max-w-3xl lg:max-w-4xl max-h-[90vh] overflow-hidden grid-rows-[auto_minmax(0,1fr)_auto] p-4 sm:p-5 gap-3">
        <DialogHeader><DialogTitle>Edit {user.full_name}</DialogTitle></DialogHeader>
        <div className="min-h-0 overflow-y-auto scrollbar-none grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div><Label>Full name</Label><Input value={form.full_name ?? ""} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
          <div>
            <Label>Email {canEditEmail ? "" : "(read-only)"}</Label>
            <Input
              type="email"
              value={form.email ?? ""}
              disabled={!canEditEmail}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div><Label>Employee Number</Label><Input value={form.sgc_id ?? ""} onChange={(e) => setForm({ ...form, sgc_id: e.target.value })} /></div>
          <div>
            <Label>Gender</Label>
            <Select value={form.gender || "none"} onValueChange={(gender) => setForm({ ...form, gender: gender === "none" ? null : gender })}>
              <SelectTrigger><SelectValue placeholder="Not specified" /></SelectTrigger>
              <SelectContent><SelectItem value="none">Not specified</SelectItem><SelectItem value="Male">Male</SelectItem><SelectItem value="Female">Female</SelectItem><SelectItem value="Other">Other</SelectItem></SelectContent>
            </Select>
          </div>
          {isSuperAdmin && (
            <div>
              <Label>Company</Label>
              <Select
                value={form.company_id || "unassigned"}
                onValueChange={(value) => setForm({ ...form, company_id: value === "unassigned" ? null : value })}
              >
                <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {safeCompanies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div>
            <Label>Department</Label>
            <Select value={form.department ?? "__none__"} onValueChange={(v) => setForm({ ...form, department: v === "__none__" ? null : v })}>
              <SelectTrigger><SelectValue placeholder="None / Platform Super Admin" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">None / Platform Super Admin</SelectItem>
                {safeDeptNames.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div><Label>Mobile</Label><Input value={form.mobile ?? ""} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></div>
          <div>
            <Label>Birthday</Label>
            <Input
              type="date"
              value={form.birth_date ?? ""}
              onChange={(e) => setForm({ ...form, birth_date: e.target.value || null })}
            />
          </div>
          <div>
            <Label>Status</Label>
            <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {isAdmin && (
            <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
              <Label>Roles</Label>
              <div className="grid grid-cols-2 gap-1.5 mt-1">
                {(["admin", "manager", "supervisor", "staff"] as const).map((r) => (
                  <label key={r} className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 cursor-pointer hover:bg-muted/40">
                    <Checkbox checked={roles.includes(r)} onCheckedChange={() => toggleRole(r)} />
                    <span className="capitalize text-sm">{r}</span>
                  </label>
                ))}
              </div>
              </div>
              <div>
              <Label>Departments (multi-select)</Label>
              <div className="grid grid-cols-2 gap-1.5 mt-1">
                {safeDeptNames.map((d) => (
                  <label key={d} className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5 cursor-pointer hover:bg-muted/40">
                    <Checkbox checked={extraDepts.includes(d)} onCheckedChange={() => toggleDept(d)} />
                    <span className="text-sm truncate">{d}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-1">The first selected department is used as the primary.</p>
              </div>
            </div>
          )}
          {isAdmin && (
            <div className="sm:col-span-2 lg:col-span-3 border-t border-border pt-2 mt-0">
              <Label className="flex items-center gap-2"><KeyRound className="h-3.5 w-3.5" /> Reset password</Label>
              <div className="flex gap-2 mt-1">
                <Input type="password" placeholder="New password (min 8 chars)" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} />
                <Button variant="outline" onClick={doResetPwd} disabled={newPwd.length < 8}>Reset</Button>
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} className="gradient-primary text-primary-foreground border-0">Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({ isAdmin, canAssignAnyDepartment, userId, primaryDepartment, defaultCompanyId, onClose, onCreated }: {
  isAdmin: boolean; canAssignAnyDepartment: boolean; userId: string; primaryDepartment: string | null;
  defaultCompanyId?: string | null;
  onClose: () => void; onCreated: () => void;
}) {
  const createFn = useServerFn(adminCreateUser);
  const { names: deptNames, loading: departmentsLoading } = useDepartments();
  const safeDeptNames = Array.isArray(deptNames) ? deptNames : [];
  const allDepartmentNames = [...new Set(safeDeptNames.filter((name): name is string => typeof name === "string" && name.trim().length > 0))];
  const [companies, setCompanies] = useState<{ id: string; name: string; status: string }[]>([]);
  const safeCompanies = Array.isArray(companies) ? companies : [];
  const [assignedDepartments, setAssignedDepartments] = useState<string[]>(primaryDepartment ? [primaryDepartment] : []);
  const [departmentScopeLoading, setDepartmentScopeLoading] = useState(!canAssignAnyDepartment);
  const [form, setForm] = useState({
    full_name: "", email: "", password: "", sgc_id: "", mobile: "", gender: "none",
    department: "none",
    company_id: "",
    role: "staff" as "admin" | "manager" | "supervisor" | "staff",
    status: "approved" as "approved" | "pending" | "rejected",
  });
  useEffect(() => {
    let cancelled = false;
    supabase.from("companies").select("id, name, status").order("name").then(({ data, error }) => {
      if (cancelled) return;
      setCompanies(error ? [] : ((data ?? []) as { id: string; name: string; status: string }[]));
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (form.company_id) return;
    const fallback =
      safeCompanies.find((company) => company.name?.trim().toLowerCase() === "safari hypermart") ??
      safeCompanies.find((company) => company.status === "active") ??
      safeCompanies[0];
    const nextId = defaultCompanyId || fallback?.id || "";
    if (nextId) setForm((current) => (current.company_id ? current : { ...current, company_id: nextId }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companies, defaultCompanyId]);
  useEffect(() => {
    let cancelled = false;
    if (canAssignAnyDepartment || !userId) {
      setDepartmentScopeLoading(false);
      return;
    }
    setDepartmentScopeLoading(true);
    void supabase.from("user_departments").select("department").eq("user_id", userId).then(({ data }) => {
      if (cancelled) return;
      setAssignedDepartments([...new Set([primaryDepartment, ...(data ?? []).map((row) => row.department)].filter((value): value is string => !!value && value.trim().length > 0))]);
      setDepartmentScopeLoading(false);
    });
    return () => { cancelled = true; };
  }, [canAssignAnyDepartment, userId, primaryDepartment]);
  const allowedDepartmentNames = canAssignAnyDepartment ? null : new Set(assignedDepartments);
  const departmentOptions = allDepartmentNames.filter((name) => !allowedDepartmentNames || allowedDepartmentNames.has(name));
  const safeDepartmentOptions = Array.isArray(departmentOptions) ? departmentOptions : [];
  const departmentOptionsKey = safeDepartmentOptions.join("\u0000");
  const departmentLoading = departmentsLoading || departmentScopeLoading;
  useEffect(() => {
    setForm((current) => {
      if (current.role === "admin") return current;
      return safeDepartmentOptions.includes(current.department)
        ? current
        : { ...current, department: safeDepartmentOptions[0] ?? "none" };
    });
  }, [departmentOptionsKey]);
  const roleOptions: { value: "admin" | "manager" | "supervisor" | "staff"; label: string }[] = isAdmin
    ? [
      { value: "admin", label: "Admin" },
      { value: "manager", label: "Manager" },
      { value: "supervisor", label: "Supervisor" },
      { value: "staff", label: "Staff" },
    ]
    : [{ value: "staff", label: "Staff" }];
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!form.email || form.password.length < 8 || !form.full_name || !form.sgc_id) {
      return toast.error("Fill name, employee number, email and 8+ char password");
    }
    const selectedDepartment = form.department && form.department !== "none" ? form.department : null;
    if (form.role !== "admin" && form.department !== "none") {
      if (!safeDepartmentOptions.length) return toast.error("No departments are available. Add a department before creating a user.");
      if (!selectedDepartment || !safeDepartmentOptions.includes(selectedDepartment)) return toast.error("Choose a valid department.");
    }
    setBusy(true);
    try {
      await createFn({
        data: {
          full_name: form.full_name,
          email: form.email,
          password: form.password,
          sgc_id: form.sgc_id,
          mobile: form.mobile || null,
          gender: form.gender === "none" || !form.gender ? null : (form.gender as "Male" | "Female" | "Other"),
          department: selectedDepartment,
          company_id: form.company_id || null,
          role: form.role,
          status: form.status,
        },
      });
      toast.success("User created");
      await onCreated();
      onClose();
    } catch (e: any) {
      toast.error(e?.message || friendlyError(e) || "Unable to create user.");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="glass-strong w-[95vw] sm:max-w-3xl lg:max-w-4xl max-h-[90vh] overflow-hidden grid-rows-[auto_minmax(0,1fr)_auto] p-4 sm:p-5 gap-3">
        <DialogHeader><DialogTitle>Add new user</DialogTitle></DialogHeader>
        <div className="min-h-0 overflow-y-auto scrollbar-none grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div><Label>Full name</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
          <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div><Label>Employee Number</Label><Input value={form.sgc_id} onChange={(e) => setForm({ ...form, sgc_id: e.target.value })} /></div>
          <div>
            <Label>Gender</Label>
            <Select value={form.gender || "none"} onValueChange={(gender) => setForm((current) => ({ ...current, gender: gender || "none" }))}>
              <SelectTrigger><SelectValue placeholder="Not specified" /></SelectTrigger>
              <SelectContent><SelectItem value="none">Not specified</SelectItem><SelectItem value="Male">Male</SelectItem><SelectItem value="Female">Female</SelectItem><SelectItem value="Other">Other</SelectItem></SelectContent>
            </Select>
          </div>
          <div><Label>Mobile</Label><Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></div>
          <div><Label>Initial password</Label><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="8+ characters" /></div>
          <div>
            <Label>Company</Label>
            <Select value={form.company_id || "none"} onValueChange={(company_id) => setForm((current) => ({ ...current, company_id: company_id === "none" ? "" : company_id }))}>
              <SelectTrigger><SelectValue placeholder="No company" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No company</SelectItem>
                {safeCompanies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Department</Label>
            <Select
              value={form.department || "none"}
              onValueChange={(department) => setForm((current) => ({ ...current, department: department || "none" }))}
              disabled={departmentLoading || (!isAdmin && !safeDepartmentOptions.length)}
            >
              <SelectTrigger><SelectValue placeholder="None / Platform Super Admin" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None / Platform Super Admin</SelectItem>
                {safeDepartmentOptions.map((department) => <SelectItem key={department} value={department}>{department}</SelectItem>)}
              </SelectContent>
            </Select>
            {departmentLoading && <p className="mt-1 text-xs text-muted-foreground">Loading your department access…</p>}
            {!departmentLoading && !safeDepartmentOptions.length && !isAdmin && <p className="mt-1 text-xs text-muted-foreground">No departments are available in your scope.</p>}
          </div>
          <div>
            <Label>Role</Label>
            <Select
              value={form.role}
              onValueChange={(role: "admin" | "manager" | "supervisor" | "staff") =>
                setForm((current) => ({
                  ...current,
                  role,
                  department: role === "admin" ? "none" : current.department || safeDepartmentOptions[0] || "none",
                }))
              }
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {roleOptions.map((role) => <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Status</Label>
            <Select value={form.status} onValueChange={(v: any) => setForm({ ...form, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || departmentLoading || (!isAdmin && !safeDepartmentOptions.length)} className="gradient-primary text-primary-foreground border-0">
            {busy ? "Creating…" : "Create user"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

class AddUserErrorBoundary extends Component<{ children: ReactNode; onClose: () => void }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("Add user dialog failed", error);
  }
  render() {
    if (this.state.error) {
      return (
        <Dialog open onOpenChange={this.props.onClose}>
          <DialogContent>
            <DialogHeader><DialogTitle>Unable to open Add user</DialogTitle></DialogHeader>
            <p className="text-sm text-destructive break-words">{this.state.error.message || "Unexpected error while rendering the form."}</p>
            <DialogFooter>
              <Button variant="outline" onClick={this.props.onClose}>Close</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      );
    }
    return this.props.children;
  }
}
const PERMISSION_LABELS: { key: string; label: string; desc: string }[] = [
  { key: "view_reports", label: "View Reports", desc: "Access the Reports & Analytics page." },
  { key: "view_monthly", label: "View Monthly Reports", desc: "Access the Monthly Reports page." },
  { key: "view_monitoring", label: "View Live Monitoring", desc: "See the live activity board." },
  { key: "view_pending", label: "View Pending Requests", desc: "See and approve new user requests." },
  { key: "manage_staff", label: "Manage Staff", desc: "Open and edit the Staff Management page." },
  { key: "view_audit", label: "View Audit Log", desc: "Read the audit log." },
  { key: "send_notifications", label: "Send Notifications", desc: "Create global or department notifications." },
  { key: "manage_chat_settings", label: "Manage Chat Settings", desc: "Toggle department chat availability." },
  { key: "cross_department", label: "Cross-Department Access", desc: "See users from any department (global scope only)." },
];

function PermissionsDialog({ user, onClose }: { user: any; onClose: () => void }) {
  const [rows, setRows] = useState<{ permission: string; scope: "department" | "global"; access_level: "view" | "edit" }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("user_permissions")
        .select("permission, scope, access_level")
        .eq("user_id", user.id);
      setRows(((data as any) ?? []).map((r: any) => ({
        permission: r.permission,
        scope: r.scope,
        access_level: (r.access_level ?? "view") as "view" | "edit",
      })));
      setLoading(false);
    })();
  }, [user.id]);

  const has = (k: string) => rows.find((r) => r.permission === k);
  const toggle = (k: string) => {
    setRows((prev) =>
      prev.some((r) => r.permission === k)
        ? prev.filter((r) => r.permission !== k)
        : [...prev, { permission: k, scope: "global", access_level: "view" }]
    );
  };
  const setScope = (k: string, scope: "department" | "global") => {
    setRows((prev) => prev.map((r) => (r.permission === k ? { ...r, scope } : r)));
  };
  const setLevel = (k: string, access_level: "view" | "edit") => {
    setRows((prev) => prev.map((r) => (r.permission === k ? { ...r, access_level } : r)));
  };

  const save = async () => {
    setSaving(true);
    try {
      const { error: delErr } = await supabase.from("user_permissions").delete().eq("user_id", user.id);
      if (delErr) throw delErr;
      // Auto-grant cross_department (global) whenever any other permission is granted,
      // so "view" means view all users and "edit" means edit all users regardless of department.
      const effective = [...rows];
      const hasNonCross = effective.some((r) => r.permission !== "cross_department");
      if (hasNonCross && !effective.some((r) => r.permission === "cross_department")) {
        effective.push({ permission: "cross_department", scope: "global", access_level: "view" });
      }
      if (effective.length) {
        const payload = effective.map((r) => ({
          user_id: user.id,
          permission: r.permission as any,
          scope: r.scope as any,
          access_level: r.access_level as any,
        }));
        const { error } = await supabase.from("user_permissions").insert(payload);
        if (error) throw error;
      }
      toast.success("Permissions updated");
      onClose();
    } catch (e: any) {
      toast.error(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Individual permissions — {user.full_name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground -mt-2">
          Extra capabilities granted on top of the user's role. Role permissions remain unchanged.
        </p>
        {loading ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Loading…</p>
        ) : (
          <div className="space-y-2">
            {PERMISSION_LABELS.map((p) => {
              const active = has(p.key);
              return (
                <div key={p.key} className="rounded-md border border-border p-3 flex items-start gap-3">
                  <Checkbox
                    checked={!!active}
                    onCheckedChange={() => toggle(p.key)}
                    className="mt-1"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{p.label}</p>
                    <p className="text-xs text-muted-foreground">{p.desc}</p>
                  </div>
                  {active && p.key !== "cross_department" && (
                    <div className="flex gap-2">
                      <Select
                        value={active.access_level}
                        onValueChange={(v: "view" | "edit") => setLevel(p.key, v)}
                      >
                        <SelectTrigger className="w-24 h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="view">View</SelectItem>
                          <SelectItem value="edit">Edit</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select
                        value={active.scope}
                        onValueChange={(v: "department" | "global") => setScope(p.key, v)}
                      >
                        <SelectTrigger className="w-32 h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="department">Department</SelectItem>
                          <SelectItem value="global">Global</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || loading} className="gradient-primary text-primary-foreground border-0">
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
