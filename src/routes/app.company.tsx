import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { adminCreateUser } from "@/lib/users.functions";
import { companySetUserRole } from "@/lib/users.functions";
import { companySetUserActive } from "@/lib/users.functions";
import { useDepartments } from "@/hooks/use-departments";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/app/company")({ component: CompanyPortal });

function CompanyPortal() {
  const { isCompanyAdmin, isAdmin, profile, refresh } = useAuth();
  if (!isCompanyAdmin && !isAdmin) return <Navigate to="/app/dashboard" replace />;
  const qc = useQueryClient();

  const createFn = useServerFn(adminCreateUser);
  const setRoleFn = useServerFn(companySetUserRole);
  const setActiveFn = useServerFn(companySetUserActive);

  const [deletingDept, setDeletingDept] = useState<{ id: string; name: string } | null>(null);
  const [editName, setEditName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [newDept, setNewDept] = useState("");
  const [editingDept, setEditingDept] = useState<{ id: string; name: string } | null>(null);
  const [deptBusy, setDeptBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [form, setForm] = useState({
    full_name: "", email: "", password: "", sgc_id: "", mobile: "", department: "",
  });

  const { departments, reload: reloadDepartments } = useDepartments();
  const companyId = profile?.company_id ?? "";

  const companyQuery = useQuery({
    queryKey: ["company-portal", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("companies")
        .select("id, name, contact_email, whatsapp_no, seat_limit, status, expires_at")
        .eq("id", companyId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const usageQuery = useQuery({
    queryKey: ["company-seat-usage", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data } = await supabase.rpc("company_seat_usage" as any, { _company_id: companyId });
      return Number(data ?? 0);
    },
  });

  const deptsQuery = useQuery({
    queryKey: ["company-departments", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_departments")
        .select("*")
        .eq("company_id", companyId)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const employeesQuery = useQuery({
    queryKey: ["company-employees", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, sgc_id, mobile, department, status, gender")
        .eq("company_id", companyId)
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const rolesQuery = useQuery({
    queryKey: ["company-roles", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data } = await supabase.from("user_roles").select("user_id, role");
      const map = new Map<string, string[]>();
      (data ?? []).forEach((r) => {
        const list = map.get(r.user_id) ?? [];
        if (!list.includes(r.role)) list.push(r.role);
        map.set(r.user_id, list);
      });
      return map;
    },
  });

  const company = companyQuery.data;
  if (!profile?.company_id) {
    return (
      <div className="space-y-6 max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight">Company Team Portal</h1>
        <p className="text-muted-foreground">Your account is not linked to a company. A global admin must assign you as a company admin first.</p>
      </div>
    );
  }
  if (companyQuery.isPending || usageQuery.isPending || deptsQuery.isPending || employeesQuery.isPending) {
    return <p className="p-6 text-muted-foreground">Loading company portal…</p>;
  }
  if (companyQuery.isError) return <div className="p-6 text-destructive">Unable to load your company.</div>;
  if (!company) return <div className="p-6 text-destructive">Unable to load your company.</div>;

  const used = usageQuery.data ?? 0;
  const limit = company.seat_limit ?? 0;

  const saveCompanyName = async () => {
    const name = editName.trim();
    if (!name || name === company.name || savingName) return;
    setSavingName(true);
    const { error } = await supabase.from("companies").update({ name }).eq("id", company.id);
    setSavingName(false);
    if (error) return toast.error("Unable to update company name.");
    toast.success("Company name updated");
    setEditName(company.name);
    await qc.invalidateQueries({ queryKey: ["company-portal"] });
  };

  const createDept = async () => {
    const name = newDept.trim();
    if (!name || deptBusy) return;
    setDeptBusy(true);
    const { error } = await supabase.from("company_departments").insert({ company_id: company.id, name });
    setDeptBusy(false);
    if (error) return toast.error("Unable to create department.");
    toast.success(`Created "${name}"`);
    setNewDept("");
    await refetchDepartments();
  };

  const saveDept = async () => {
    if (!editingDept) return;
    const name = editingDept.name.trim();
    if (!name || deptBusy) return;
    setDeptBusy(true);
    const { error } = await supabase.from("company_departments").update({ name }).eq("id", editingDept.id);
    setDeptBusy(false);
    if (error) return toast.error("Unable to rename department.");
    toast.success("Department renamed");
    setEditingDept(null);
    await refetchDepartments();
  };

  const refetchDepartments = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ["company-departments"] });
    reloadDepartments();
  }, [qc, reloadDepartments]);

  const doDeleteDept = async () => {
    if (!deletingDept) return;
    setDeptBusy(true);
    const { error } = await supabase.from("company_departments").delete().eq("id", deletingDept.id);
    setDeptBusy(false);
    setDeletingDept(null);
    if (error) return toast.error("Unable to delete department.");
    toast.success(`Deleted "${deletingDept.name}"`);
    await refetchDepartments();
  };

  const createEmployee = useCallback(async () => {
    setAddBusy(true);
    try {
      await createFn({
        data: {
          email: form.email,
          password: form.password,
          full_name: form.full_name,
          sgc_id: form.sgc_id,
          mobile: form.mobile || null,
          department: form.department,
          role: "staff",
          status: "approved",
        },
      });
      toast.success(`Added ${form.full_name}`);
      setAddOpen(false);
      setForm({ full_name: "", email: "", password: "", sgc_id: "", mobile: "", department: "" });
      await qc.invalidateQueries({ queryKey: ["company-employees"] });
      await qc.invalidateQueries({ queryKey: ["company-seat-usage"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to add employee.");
    } finally {
      setAddBusy(false);
    }
  }, [createFn, qc, form]);

  const setRole = async (userId: string, role: "staff" | "manager") => {
    try {
      await setRoleFn({ data: { user_id: userId, role } });
      toast.success("Role updated");
      await qc.invalidateQueries({ queryKey: ["company-roles"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update role.");
    }
  };

  const setActive = async (userId: string, active: boolean) => {
    try {
      await setActiveFn({ data: { user_id: userId, active } });
      toast.success(active ? "Employee approved" : "Employee deactivated");
      await qc.invalidateQueries({ queryKey: ["company-employees"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update status.");
    }
  };

  const employeeRoles = (id: string) => (rolesQuery.data as Map<string, string[]> ?? new Map()).get(id) ?? ["staff"];
  const isManager = (id: string) => employeeRoles(id).includes("manager");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Company Team Portal</h1>
          <p className="text-muted-foreground mt-1">
            Manage {company.name} — pooled seats {used} / {limit}, departments and employees.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={used >= limit ? "destructive" : "secondary"} className="rounded-full px-3 py-1.5">
            {used >= limit ? "Seat limit reached" : `${limit - used} seats available`}
          </Badge>
          {company.status !== "active" && <Badge variant="destructive" className="rounded-full px-3 py-1.5">{company.status}</Badge>}
        </div>
      </div>

      <Card className="glass rounded-xl p-4 sm:p-5">
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="font-medium text-sm">Company name</Label>
              <div className="flex gap-2">
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} disabled={savingName || editName !== company.name} className="flex-1" />
                <Button disabled={savingName || editName.trim() === "" || editName === company.name} onClick={saveCompanyName} className="gradient-primary border-0 text-primary-foreground">
                  {savingName ? "Saving…" : "Save name"}
                </Button>
              </div>
              {company.contact_email && <p className="text-xs text-muted-foreground">Contact: {company.contact_email}</p>}
              {company.whatsapp_no && <p className="text-xs text-muted-foreground">WhatsApp: {company.whatsapp_no}</p>}
            </div>
            <div className="space-y-2">
              <Label className="font-medium text-sm">Pooled seats</Label>
              <div className="text-2xl font-bold tabular-nums">{used} / {limit}</div>
              <p className="text-xs text-muted-foreground">Approved employees in this company, excluding the company admin account.</p>
            </div>
          </div>
          <div className="border-t border-border pt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">Plan status: {company.status}{company.expires_at ? ` · expires ${new Date(company.expires_at).toLocaleDateString()}` : ""}</span>
            {isCompanyAdmin && <Button variant="outline" size="sm" onClick={() => void refresh()}>Refresh</Button>}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="glass rounded-xl p-4 sm:p-5">
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold tracking-tight">Company departments</h2>
              <Badge variant="secondary">{(deptsQuery.data ?? []).length}</Badge>
            </div>
            <div className="flex gap-2">
              <Input value={newDept} onChange={(e) => setNewDept(e.target.value)} placeholder="New department name" className="flex-1" />
              <Button onClick={createDept} disabled={deptBusy || !newDept.trim()} className="gradient-primary border-0 text-primary-foreground">
                {deptBusy ? "Adding…" : <><Plus className="h-4 w-4 mr-2" />Add</>}
              </Button>
            </div>
            <div className="space-y-2">
              {(deptsQuery.data ?? []).map((d) => {
                const isEditing = editingDept?.id === d.id;
                return (
                  <div key={d.id} className="flex items-center justify-between gap-2 px-2 py-2 rounded-lg border border-transparent hover:bg-accent/40">
                    {isEditing && editingDept ? (
                      <Input value={editingDept.name} onChange={(e) => setEditingDept({ id: editingDept.id, name: e.target.value })} className="flex-1 text-sm" onBlur={saveDept} />
                    ) : (
                      <span className="flex-1 truncate">{d.name}</span>
                    )}
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" onClick={() => setEditingDept(isEditing ? null : { id: d.id, name: d.name })}>
                        <span className="sr-only">{isEditing ? "Cancel" : "Rename"}</span>
                        {isEditing ? <ArrowLeft className="h-4 w-4" /> : <span className="h-4 w-4">✎</span>}
                      </Button>
                      <Button size="icon" variant="outline" onClick={() => setDeletingDept({ id: d.id, name: d.name })} className="text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
              {(deptsQuery.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">No company departments yet.</p>}
            </div>
          </CardContent>
        </Card>

        <Card className="glass rounded-xl p-4 sm:p-5">
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold tracking-tight">Employees</h2>
              <Button size="sm" onClick={() => setAddOpen(true)} disabled={addBusy} className="gradient-primary border-0 text-primary-foreground hidden sm:flex">
                <Plus className="h-4 w-4 mr-2" />Add employee
              </Button>
              <Button size="sm" onClick={() => setAddOpen(true)} disabled={addBusy} className="lg:hidden gradient-primary border-0 text-primary-foreground"><Plus className="h-4 w-4 mr-2" /></Button>
            </div>
            <p className="text-sm text-muted-foreground">Used {used} of {limit} pooled seats.</p>
            <div className="overflow-x-auto border border-border rounded-lg">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr><th className="px-4 py-3 align-top">Employee</th><th className="px-4 py-3 align-top">Department</th><th className="px-4 py-3 align-top">Role</th><th className="px-4 py-3 align-top">Status</th></tr>
                </thead>
                <tbody>
                  {(employeesQuery.data ?? []).map((e) => {
                    const roles = employeeRoles(e.id);
                    return (
                      <tr key={e.id} className="border-t border-border">
                        <td className="px-4 py-3 align-top"><p className="font-medium break-words">{e.full_name}</p><p className="text-xs text-muted-foreground break-all">{e.email}</p></td>
                        <td className="px-4 py-3 align-top break-words whitespace-normal max-w-[260px]">{e.department ?? "—"}</td>
                        <td className="px-4 py-3 align-top break-words whitespace-normal max-w-[260px]">
                          <div className="w-[140px]"><Select value={isManager(e.id) ? "manager" : "staff"} onValueChange={(role) => void setRole(e.id, role as "staff" | "manager")}>
                            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="staff">Staff</SelectItem><SelectItem value="manager">Manager</SelectItem></SelectContent>
                          </Select></div>
                        </td>
                        <td className="px-4 py-3 align-top break-words whitespace-normal max-w-[260px]">
                          <Badge variant={e.status === "approved" ? "default" : "secondary"} className="rounded-full capitalize">{e.status}</Badge>
                          <Button size="sm" onClick={() => void setActive(e.id, e.status !== "approved")} className="ml-2">
                            {e.status === "approved" ? "Deactivate" : "Approve"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {(employeesQuery.data ?? []).length === 0 && (
                    <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">No employees yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add employee</DialogTitle>
            <DialogDescription>Creates a staff account in {company.name} within your remaining pooled seats.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createEmployee(); }} className="space-y-3 mt-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Full name</Label>
                <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required className="mt-1" />
              </div>
              <div>
                <Label>Email</Label>
                <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} type="email" required className="mt-1" />
              </div>
              <div className="col-span-2">
                <Label>SGC / Employee number</Label>
                <Input value={form.sgc_id} onChange={(e) => setForm({ ...form, sgc_id: e.target.value })} required className="mt-1" />
              </div>
              <div className="col-span-2">
                <Label>Mobile</Label>
                <Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} type="tel" className="mt-1" />
              </div>
              <div>
                <Label>Department</Label>
                <Select value={form.department} onValueChange={(v) => setForm({ ...form, department: v ?? "" })} required>
                  <SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Select department" /></SelectTrigger>
                  <SelectContent>{departments.map((d) => <SelectItem key={d.name} value={d.name}>{d.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)} disabled={addBusy}>Cancel</Button>
              <Button type="submit" disabled={addBusy || !form.department} className="gradient-primary border-0 text-primary-foreground">
                {addBusy ? "Adding…" : "Add employee"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
