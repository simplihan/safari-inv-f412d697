import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Building2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { adminCreateUser } from "@/lib/users.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/app/company")({ component: CompanyPortal });

type CompanyForm = {
  name: string;
  company_code: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  status: string;
  plan_id: string;
  seat_limit: number;
  default_duty_start: string;
  default_duty_end: string;
  default_auto_lunch: boolean;
  default_lunch_minutes: number;
  default_max_daily_break_minutes: number;
  default_max_concurrent_out: number;
};

type NewCompanyForm = {
  name: string;
  company_code: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  status: string;
  plan_id: string;
  seat_limit: number;
};

type Employee = {
  id: string;
  company_id: string | null;
  full_name: string;
  email: string;
  sgc_id: string | null;
  mobile: string | null;
  department: string | null;
  status: string;
  gender: string | null;
};

type RuleForm = {
  duty_start: string;
  duty_end: string;
  auto_lunch_enabled: boolean;
  max_daily_break_minutes: number;
  max_concurrent_out: number;
};

type LeaveForm = {
  user_id: string;
  request_type: string;
  start_at: string;
  end_at: string;
  reason: string;
};

const DEFAULT_COMPANY_FORM: CompanyForm = {
  name: "",
  company_code: "",
  contact_email: "",
  contact_phone: "",
  address: "",
  status: "active",
  plan_id: "",
  seat_limit: 10,
  default_duty_start: "09:00",
  default_duty_end: "17:00",
  default_auto_lunch: true,
  default_lunch_minutes: 60,
  default_max_daily_break_minutes: 60,
  default_max_concurrent_out: 1,
};

const DEFAULT_NEW_COMPANY: NewCompanyForm = {
  name: "",
  company_code: "",
  contact_email: "",
  contact_phone: "",
  address: "",
  status: "active",
  plan_id: "",
  seat_limit: 10,
};

const DEFAULT_LEAVE_FORM: LeaveForm = {
  user_id: "",
  request_type: "leave",
  start_at: "",
  end_at: "",
  reason: "",
};

function timeValue(value: string | null | undefined, fallback: string) {
  return (value ?? fallback).slice(0, 5);
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString();
}

function roleLabel(role: string) {
  if (role === "company_admin") return "Corporate Admin";
  if (role === "supervisor") return "Department Supervisor";
  if (role === "admin") return "Global Admin";
  return "Staff";
}

function employeeCodeForUser(user: any): string {
  const direct = user?.employee_code ?? user?.employee_id ?? user?.emp_id ?? user?.sgc_id;
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  const email = typeof user?.email === "string" ? user.email.trim() : "";
  const at = email.indexOf("@");
  if (at > 0) return email.slice(0, at).toUpperCase();
  return "";
}

function formatUserWithEmployeeId(user: any): string {
  const name = typeof user?.full_name === "string" ? user.full_name.trim() : "";
  const code = employeeCodeForUser(user);
  return code ? `${name} - ${code}` : name;
}

function buildCompanyCodePrefix(companyName: string): string {
  const normalized = companyName.trim().toLowerCase().replace(/\s+/g, " ");
  if (normalized === "safari hypermart") return "SHM";
  const words = companyName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "CMP";
  if (words.length === 1) {
    const letters = words[0].replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    return letters.slice(0, 3) || "CMP";
  }
  const initials = words
    .slice(0, 3)
    .map((word) => word.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase())
    .filter(Boolean)
    .join("");
  return initials || "CMP";
}

function slugifyCompanyName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "company";
}

const LEAVE_TYPE_OPTIONS = [
  { value: "medical_off", label: "Medical Off" },
  { value: "halfday_off", label: "Halfday Off" },
  { value: "fullday_off", label: "Fullday Off" },
  { value: "short_permission", label: "Short Permission (1–2 hours)" },
  { value: "sick_leave", label: "Sick Leave" },
  { value: "annual_leave", label: "Annual Leave" },
  { value: "leave", label: "Leave" },
] as const;

function leaveTypeLabel(type: string) {
  return LEAVE_TYPE_OPTIONS.find((option) => option.value === type)?.label ??
    (type === "short_permission" ? "Short Permission" : "Leave");
}

function minutesBetweenTimes(start: string | null | undefined, end: string | null | undefined) {
  const parse = (value: string | null | undefined, fallback: string) => {
    const [h, m] = (value ?? fallback).slice(0, 5).split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
  };
  const diff = parse(end, "17:00") - parse(start, "09:00");
  return diff > 0 ? diff : 480;
}

function computeAdjustedDutyMinutes(
  request: { request_type: string; start_at: string; end_at: string },
  shiftMinutes: number,
) {
  if (request.request_type === "medical_off" || request.request_type === "fullday_off") {
    return shiftMinutes;
  }
  if (
    request.request_type === "halfday_off" ||
    request.request_type === "half_day_first" ||
    request.request_type === "half_day_second"
  ) {
    return Math.round(shiftMinutes / 2);
  }
  const start = new Date(request.start_at).getTime();
  const end = new Date(request.end_at).getTime();
  const windowMinutes = Number.isFinite(start) && Number.isFinite(end) && end > start
    ? Math.round((end - start) / 60000)
    : 0;
  if (request.request_type === "short_permission") {
    return Math.min(120, Math.max(1, windowMinutes || 60));
  }
  return Math.min(shiftMinutes, windowMinutes || shiftMinutes);
}

function normalizeAdminUserId(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "none" || trimmed === "null" || trimmed === "undefined") return null;
  return trimmed;
}

function CompanyPortal() {
  const { user, profile, isSuperAdmin } = useAuth();
  if (!isSuperAdmin) return <Navigate to="/app" replace />;
  const qc = useQueryClient();
  const createFn = useServerFn(adminCreateUser);

  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [companyForm, setCompanyForm] = useState<CompanyForm>(DEFAULT_COMPANY_FORM);
  const [savingCompany, setSavingCompany] = useState(false);
  const [newCompany, setNewCompany] = useState<NewCompanyForm>(DEFAULT_NEW_COMPANY);
  const [createOpen, setCreateOpen] = useState(false);
  const [creatingCompany, setCreatingCompany] = useState(false);

  const [newDept, setNewDept] = useState("");
  const [editingDept, setEditingDept] = useState<{ id: string; name: string } | null>(null);
  const [deptBusy, setDeptBusy] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addBusy, setAddBusy] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [assignExistingId, setAssignExistingId] = useState("");
  const [employeeForm, setEmployeeForm] = useState({
    full_name: "",
    email: "",
    password: "",
    sgc_id: "",
    mobile: "",
    department: "",
  });

  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [ruleTarget, setRuleTarget] = useState<Employee | null>(null);
  const [ruleForm, setRuleForm] = useState<RuleForm>({
    duty_start: "09:00",
    duty_end: "17:00",
    auto_lunch_enabled: true,
    max_daily_break_minutes: 60,
    max_concurrent_out: 1,
  });
  const [ruleBusy, setRuleBusy] = useState(false);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveForm, setLeaveForm] = useState<LeaveForm>(DEFAULT_LEAVE_FORM);

  const isAllView = selectedCompanyId === "all";
  const companyId = selectedCompanyId && selectedCompanyId !== "all" ? selectedCompanyId : "";

  const companiesQuery = useQuery({
    queryKey: ["super-admin-companies"],
    queryFn: async () => {
      const { data, error } = await supabase.from("companies").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (selectedCompanyId) return;
    const list = companiesQuery.data ?? [];
    if (!list.length) return;
    const preferred =
      list.find((company) => company.name?.trim().toLowerCase() === "safari hypermart") ??
      list.find((company) => company.status === "active") ??
      list[0];
    setSelectedCompanyId(preferred.id);
  }, [companiesQuery.data, selectedCompanyId]);

  const allUsageQuery = useQuery({
    queryKey: ["all-company-usage", companiesQuery.data?.length ?? 0],
    enabled: isAllView && !!companiesQuery.data?.length,
    queryFn: async () => {
      const list = companiesQuery.data ?? [];
      const entries = await Promise.all(
        list.map(async (company) => {
          const { data } = await supabase.rpc("company_seat_usage" as any, { _company_id: company.id });
          return [company.id, Number(data ?? 0)] as const;
        }),
      );
      return Object.fromEntries(entries) as Record<string, number>;
    },
  });

  const companyQuery = useQuery({
    queryKey: ["company-portal", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("companies").select("*").eq("id", companyId).maybeSingle();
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
        .select("id, company_id, full_name, email, sgc_id, mobile, department, status, gender")
        .eq("company_id", companyId)
        .order("full_name");
      if (error) throw error;
      return (data ?? []) as Employee[];
    },
  });

  const assignableUsersQuery = useQuery({
    queryKey: ["company-assignable-users"],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .neq("status", "rejected")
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
      (data ?? []).forEach((row) => {
        const list = map.get(row.user_id) ?? [];
        if (!list.includes(row.role)) list.push(row.role);
        map.set(row.user_id, list);
      });
      return map;
    },
  });

  const rulesQuery = useQuery({
    queryKey: ["company-user-rules", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_user_rules")
        .select("*")
        .eq("company_id", companyId);
      if (error) throw error;
      return data ?? [];
    },
  });

  const leaveQuery = useQuery({
    queryKey: ["company-leave-requests", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leave_requests")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const unlinkedUsersQuery = useQuery({
    queryKey: ["unlinked-users"],
    enabled: linkOpen,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, department, status")
        .is("company_id", null)
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    const company = companyQuery.data;
    if (!company) return;
    setCompanyForm({
      name: company.name ?? "",
      company_code: company.company_code ?? "",
      contact_email: company.contact_email ?? "",
      contact_phone: company.contact_phone ?? "",
      address: company.address ?? "",
      status: company.status ?? "active",
      plan_id: company.plan_id ?? "",
      seat_limit: company.seat_limit ?? 1,
      default_duty_start: timeValue(company.default_duty_start, "09:00"),
      default_duty_end: timeValue(company.default_duty_end, "17:00"),
      default_auto_lunch: company.default_auto_lunch ?? true,
      default_lunch_minutes: company.default_lunch_minutes ?? 60,
      default_max_daily_break_minutes: company.default_max_daily_break_minutes ?? 60,
      default_max_concurrent_out: company.default_max_concurrent_out ?? 1,
    });
  }, [companyQuery.data]);

  const employees = employeesQuery.data ?? [];
  const assignableUsers = assignableUsersQuery.data ?? [];
  const departments = deptsQuery.data ?? [];
  const roleMap = rolesQuery.data;
  const userRules = rulesQuery.data ?? [];
  const leaveRequests = leaveQuery.data ?? [];
  const used = usageQuery.data ?? 0;
  const seatLimit = Math.max(1, Number(companyForm.seat_limit) || 1);
  const seatPercent = Math.min(100, Math.round((used / seatLimit) * 100));

  const updateCompanyForm = (patch: Partial<CompanyForm>) => setCompanyForm((form) => ({ ...form, ...patch }));
  const updateNewCompany = (patch: Partial<NewCompanyForm>) => setNewCompany((form) => ({ ...form, ...patch }));
  const updateEmployeeForm = (patch: Partial<typeof employeeForm>) => setEmployeeForm((form) => ({ ...form, ...patch }));

  const invalidateCompany = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["company-portal", companyId] }),
      qc.invalidateQueries({ queryKey: ["company-seat-usage", companyId] }),
      qc.invalidateQueries({ queryKey: ["company-employees", companyId] }),
      qc.invalidateQueries({ queryKey: ["company-roles", companyId] }),
      qc.invalidateQueries({ queryKey: ["company-assignable-users"] }),
      qc.invalidateQueries({ queryKey: ["super-admin-companies"] }),
      qc.invalidateQueries({ queryKey: ["all-company-usage"] }),
    ]);
  };

  const createCompany = async () => {
    const name = newCompany.name.trim();
    if (!name) return toast.error("Company name is required.");
    if (creatingCompany) return;
    setCreatingCompany(true);
    try {
      const { data, error } = await supabase
        .from("companies")
        .insert({
          name,
          slug: generatedCompanySlug || null,
          company_code: generatedCompanyCode || newCompany.company_code.trim() || null,
          contact_email: newCompany.contact_email.trim() || null,
          contact_phone: newCompany.contact_phone.trim() || null,
          address: newCompany.address.trim() || null,
          status: newCompany.status,
          plan_id: newCompany.plan_id.trim() || null,
          seat_limit: Math.max(1, Math.floor(Number(newCompany.seat_limit) || 1)),
        })
        .select("id")
        .single();
      if (error) throw error;
      toast.success(`Created "${name}"`);
      setCreateOpen(false);
      setNewCompany(DEFAULT_NEW_COMPANY);
      await qc.invalidateQueries({ queryKey: ["super-admin-companies"] });
      if (data?.id) {
        setSelectedCompanyId(data.id);
        setActiveTab("overview");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create company.");
    } finally {
      setCreatingCompany(false);
    }
  };

  const saveCompany = async () => {
    const name = companyForm.name.trim();
    if (!companyId) return;
    if (!name) return toast.error("Company name is required.");
    if (savingCompany) return;
    setSavingCompany(true);
    const parseNumber = (value: unknown, fallback: number, min = 0) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.max(min, Math.floor(parsed)) : fallback;
    };
    const cleanText = (value: unknown) => {
      if (typeof value !== "string") return null;
      const trimmed = value.trim();
      if (!trimmed || trimmed === "none" || trimmed === "null" || trimmed === "undefined") return null;
      return trimmed;
    };
    const payload = {
      name,
      company_code: cleanText(companyForm.company_code),
      contact_email: cleanText(companyForm.contact_email),
      contact_phone: cleanText(companyForm.contact_phone),
      address: cleanText(companyForm.address),
      status: companyForm.status || "active",
      plan_id: cleanText(companyForm.plan_id),
      seat_limit: parseNumber(companyForm.seat_limit, 1, 1),
      default_duty_start: companyForm.default_duty_start || "09:00",
      default_duty_end: companyForm.default_duty_end || "17:00",
      default_auto_lunch: Boolean(companyForm.default_auto_lunch),
      default_lunch_minutes: parseNumber(companyForm.default_lunch_minutes, 0),
      default_max_daily_break_minutes: parseNumber(companyForm.default_max_daily_break_minutes, 0),
      default_max_concurrent_out: parseNumber(companyForm.default_max_concurrent_out, 0),
    };
    try {
      const targetCompanyId = companyQuery.data?.id ?? companyId;
      const { data, error } = await supabase
        .from("companies")
        .update(payload)
        .eq("id", targetCompanyId)
        .select("id");
      if (error) {
        console.error("Company details save failed:", error);
        toast.error(`Unable to save company details: ${error.message || "No rows updated (check RLS or company ID)"}`);
        return;
      }
      if (!data || data.length === 0) {
        const reason = "No rows updated (check RLS or company ID)";
        console.error("Company details save failed:", reason);
        toast.error(`Unable to save company details: ${reason}`);
        return;
      }
      toast.success("Company details saved");
      await invalidateCompany();
    } catch (error) {
      console.error("Company details save failed:", error);
      const message = error instanceof Error ? error.message : error ? String(error) : "";
      toast.error(`Unable to save company details: ${message || "No rows updated (check RLS or company ID)"}`);
    } finally {
      setSavingCompany(false);
    }
  };

  const applyUserRole = async (userId: string, role: "company_admin" | "supervisor" | "staff") => {
    const { data: currentRoles, error: readError } = await supabase
      .from("user_roles")
      .select("id, role")
      .eq("user_id", userId);
    if (readError) throw readError;
    const rows = currentRoles ?? [];
    if (rows.some((row) => row.role === "admin")) throw new Error("Cannot change the role of a global admin.");
    if (rows.some((row) => row.role === role)) return;
    const changeable = new Set(["company_admin", "supervisor", "manager", "staff"]);
    const existingRow = rows.find((row) => changeable.has(row.role));
    if (existingRow) {
      const { error: updateError } = await supabase
        .from("user_roles")
        .update({ role })
        .eq("id", existingRow.id)
        .eq("user_id", userId);
      if (updateError) throw updateError;
    } else {
      const { error: insertError } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role });
      if (insertError) throw insertError;
    }
  };

  const changeCorporateAdmin = async (rawEmployeeId: string | null | undefined) => {
    if (!companyId || !companyQuery.data) return;
    const selectedAdminId = normalizeAdminUserId(rawEmployeeId);
    const previous = normalizeAdminUserId(companyQuery.data.admin_user_id ?? companyQuery.data.manager_user_id);

    if (selectedAdminId) {
      if (!assignableUsers.some((profile) => profile.id === selectedAdminId)) {
        throw new Error("Choose a valid user account.");
      }
      const [{ error: profileError }, { data: targetProfile, error: targetProfileError }, { data: targetRoles, error: targetRolesError }] = await Promise.all([
        supabase.from("profiles").update({ company_id: companyId }).eq("id", selectedAdminId),
        supabase.from("profiles").select("sgc_id").eq("id", selectedAdminId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", selectedAdminId),
      ]);
      if (profileError) throw new Error(profileError.message);
      if (targetProfileError) throw new Error(targetProfileError.message);
      if (targetRolesError) throw new Error(targetRolesError.message);

      const roleNames = (targetRoles ?? []).map((row) => row.role as string);
      const isProtectedSuperAdmin =
        (targetProfile?.sgc_id ?? "").trim().toUpperCase() === "SGC02931" || roleNames.includes("admin");
      if (!isProtectedSuperAdmin) {
        const { error: roleError } = await supabase
          .from("user_roles")
          .upsert({ user_id: selectedAdminId, role: "company_admin" }, { onConflict: "user_id,role" });
        if (roleError) throw new Error(roleError.message);
      }
    }

    const { error: companyError } = await supabase
      .from("companies")
      .update({ admin_user_id: selectedAdminId, manager_user_id: selectedAdminId })
      .eq("id", companyId)
      .select("id");
    if (companyError) throw new Error(companyError.message);

    if (previous && previous !== selectedAdminId) {
      const [{ data: previousRoles, error: previousError }, { data: previousProfile }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", previous),
        supabase.from("profiles").select("sgc_id").eq("id", previous).maybeSingle(),
      ]);
      if (previousError) throw new Error(previousError.message);
      const roles = (previousRoles ?? []).map((row) => row.role as string);
      const previousIsProtected =
        (previousProfile?.sgc_id ?? "").trim().toUpperCase() === "SGC02931" || roles.includes("admin");
      if (!previousIsProtected && roles.includes("company_admin")) {
        await applyUserRole(previous, "staff");
      }
    }
  };

  const assignCorporateAdmin = async (rawEmployeeId: string | null | undefined) => {
    if (roleBusyId) return;
    const selectedAdminId = normalizeAdminUserId(rawEmployeeId);
    setRoleBusyId(selectedAdminId ?? "none");
    try {
      await changeCorporateAdmin(selectedAdminId);
      toast.success(selectedAdminId ? "Corporate Admin updated" : "Corporate Admin cleared");
      await invalidateCompany();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(`Unable to update Corporate Admin: ${message}`);
    } finally {
      setRoleBusyId(null);
    }
  };

  const setEmployeeRole = async (employee: Employee, role: "company_admin" | "supervisor" | "staff") => {
    if (!companyId || roleBusyId) return;
    setRoleBusyId(employee.id);
    try {
      if (role === "company_admin") {
        await changeCorporateAdmin(employee.id);
      } else {
        await applyUserRole(employee.id, role);
        if (companyQuery.data?.manager_user_id === employee.id || companyQuery.data?.admin_user_id === employee.id) {
          const { error } = await supabase
            .from("companies")
            .update({ admin_user_id: null, manager_user_id: null })
            .eq("id", companyId);
          if (error) throw new Error(error.message);
        }
      }
      toast.success("Role updated");
      await invalidateCompany();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update role.");
    } finally {
      setRoleBusyId(null);
    }
  };

  const createDept = async () => {
    const name = newDept.trim();
    if (!name || deptBusy) return;
    const targetCompanyId =
      companyId ||
      profile?.company_id ||
      (companiesQuery.data ?? []).find((company) => company.name?.trim().toLowerCase() === "safari hypermart")?.id ||
      null;
    if (!targetCompanyId) {
      const error = { message: "No active company selected or linked to this account" };
      console.error("Create department failed:", error);
      return toast.error(`Unable to create department: ${error.message}`);
    }
    const parseOptionalNumber = (value: unknown) => {
      if (value === "" || value === null || value === undefined) return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };
    const payload = {
      company_id: targetCompanyId,
      name,
      max_concurrent_out: parseOptionalNumber(companyForm.default_max_concurrent_out) ?? 2,
      lunch_minutes: parseOptionalNumber(companyForm.default_lunch_minutes),
      max_daily_break_minutes: parseOptionalNumber(companyForm.default_max_daily_break_minutes),
    };
    setDeptBusy(true);
    const { error } = await supabase.from("company_departments").insert(payload);
    setDeptBusy(false);
    if (error) {
      console.error("Create department failed:", error);
      return toast.error(`Unable to create department: ${error?.message || "Unknown error"}`);
    }
    toast.success(`Created "${name}"`);
    setNewDept("");
    await qc.invalidateQueries({ queryKey: ["company-departments", targetCompanyId] });
  };

  const saveDept = async () => {
    if (!companyId || !editingDept || deptBusy) return;
    const name = editingDept.name.trim();
    if (!name) return;
    setDeptBusy(true);
    const { error } = await supabase.from("company_departments").update({ name }).eq("id", editingDept.id);
    setDeptBusy(false);
    if (error) return toast.error("Unable to rename department.");
    toast.success("Department renamed");
    setEditingDept(null);
    await qc.invalidateQueries({ queryKey: ["company-departments", companyId] });
  };

  const deleteDept = async (dept: { id: string; name: string }) => {
    if (!companyId || deptBusy) return;
    setDeptBusy(true);
    const { error } = await supabase.from("company_departments").delete().eq("id", dept.id);
    setDeptBusy(false);
    if (error) return toast.error("Unable to delete department.");
    toast.success(`Deleted "${dept.name}"`);
    await qc.invalidateQueries({ queryKey: ["company-departments", companyId] });
  };

  const createEmployee = async () => {
    if (!companyId || addBusy) return;
    setAddBusy(true);
    try {
      await createFn({
        data: {
          email: employeeForm.email,
          password: employeeForm.password,
          full_name: employeeForm.full_name,
          sgc_id: employeeForm.sgc_id,
          mobile: employeeForm.mobile || null,
          department: employeeForm.department || null,
          role: "staff",
          status: "approved",
          company_id: companyId,
        },
      });
      toast.success(`Added ${employeeForm.full_name}`);
      setAddOpen(false);
      setEmployeeForm({ full_name: "", email: "", password: "", sgc_id: "", mobile: "", department: "" });
      await invalidateCompany();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to add employee.");
    } finally {
      setAddBusy(false);
    }
  };

  const linkExistingUser = async (userId: string) => {
    if (!companyId || linkBusy) return;
    setLinkBusy(true);
    const { data, error } = await supabase
      .from("profiles")
      .update({ company_id: companyId })
      .eq("id", userId)
      .is("company_id", null)
      .select("id");
    setLinkBusy(false);
    if (error) return toast.error(error.message || "Unable to link user to this company.");
    if (!data?.length) return toast.error("This user is already linked to a company.");
    toast.success("Existing user linked to this company");
    await Promise.all([
      invalidateCompany(),
      qc.invalidateQueries({ queryKey: ["unlinked-users"] }),
    ]);
  };

  const assignExistingStaff = async (userId: string) => {
    if (!companyId || linkBusy || !userId) return;
    setLinkBusy(true);
    const { data, error } = await supabase
      .from("profiles")
      .update({ company_id: companyId })
      .eq("id", userId)
      .select("id");
    setLinkBusy(false);
    if (error) return toast.error(`Unable to assign staff: ${error.message}`);
    if (!data?.length) return toast.error("Unable to assign staff: no profile row was updated.");
    toast.success("Existing staff assigned to this company");
    setAssignExistingId("");
    await Promise.all([
      invalidateCompany(),
      qc.invalidateQueries({ queryKey: ["unlinked-users"] }),
    ]);
  };

  const updateEmployeeDepartment = async (employee: Employee, department: string) => {
    if (!companyId) return;
    const nextDepartment = department === "unassigned" ? null : department;
    const { error } = await supabase
      .from("profiles")
      .update({ department: nextDepartment })
      .eq("id", employee.id)
      .eq("company_id", companyId);
    if (error) return toast.error("Unable to move employee.");
    toast.success("Department updated");
    await qc.invalidateQueries({ queryKey: ["company-employees", companyId] });
  };

  const toggleEmployeeActive = async (employee: Employee) => {
    if (!companyId) return;
    const nextStatus = employee.status === "approved" ? "rejected" : "approved";
    const { error } = await supabase
      .from("profiles")
      .update({ status: nextStatus })
      .eq("id", employee.id)
      .eq("company_id", companyId);
    if (error) return toast.error(error.message || "Unable to update employee status.");
    toast.success(nextStatus === "approved" ? "Employee approved" : "Employee deactivated");
    await invalidateCompany();
  };

  const openRules = (employee: Employee) => {
    const existing = userRules.find((rule) => rule.user_id === employee.id);
    setRuleForm(
      existing
        ? {
            duty_start: timeValue(existing.duty_start, "09:00"),
            duty_end: timeValue(existing.duty_end, "17:00"),
            auto_lunch_enabled: existing.auto_lunch_enabled,
            max_daily_break_minutes: existing.max_daily_break_minutes,
            max_concurrent_out: existing.max_concurrent_out,
          }
        : {
            duty_start: companyForm.default_duty_start || "09:00",
            duty_end: companyForm.default_duty_end || "17:00",
            auto_lunch_enabled: companyForm.default_auto_lunch,
            max_daily_break_minutes: companyForm.default_max_daily_break_minutes,
            max_concurrent_out: companyForm.default_max_concurrent_out,
          },
    );
    setRuleTarget(employee);
  };

  const saveRule = async () => {
    if (!companyId || !ruleTarget || ruleBusy) return;
    setRuleBusy(true);
    const nextRule = {
      duty_start: ruleForm.duty_start || "09:00",
      duty_end: ruleForm.duty_end || "17:00",
      auto_lunch_enabled: ruleForm.auto_lunch_enabled,
      max_daily_break_minutes: Math.max(0, Math.floor(Number(ruleForm.max_daily_break_minutes) || 0)),
      max_concurrent_out: Math.max(0, Math.floor(Number(ruleForm.max_concurrent_out) || 0)),
    };
    const existing = userRules.find((rule) => rule.user_id === ruleTarget.id);
    let error = null;
    if (existing) {
      const patch: {
        duty_start?: string;
        duty_end?: string;
        auto_lunch_enabled?: boolean;
        max_daily_break_minutes?: number;
        max_concurrent_out?: number;
        updated_at?: string;
      } = {};
      if (timeValue(existing.duty_start, "09:00") !== nextRule.duty_start) patch.duty_start = nextRule.duty_start;
      if (timeValue(existing.duty_end, "17:00") !== nextRule.duty_end) patch.duty_end = nextRule.duty_end;
      if (existing.auto_lunch_enabled !== nextRule.auto_lunch_enabled) patch.auto_lunch_enabled = nextRule.auto_lunch_enabled;
      if (existing.max_daily_break_minutes !== nextRule.max_daily_break_minutes) patch.max_daily_break_minutes = nextRule.max_daily_break_minutes;
      if (existing.max_concurrent_out !== nextRule.max_concurrent_out) patch.max_concurrent_out = nextRule.max_concurrent_out;
      if (Object.keys(patch).length === 0) {
        setRuleBusy(false);
        setRuleTarget(null);
        return;
      }
      patch.updated_at = new Date().toISOString();
      const result = await supabase
        .from("company_user_rules")
        .update(patch)
        .eq("id", existing.id)
        .eq("company_id", companyId)
        .eq("user_id", ruleTarget.id);
      error = result.error;
    } else {
      const result = await supabase.from("company_user_rules").insert({
        company_id: companyId,
        user_id: ruleTarget.id,
        ...nextRule,
      });
      error = result.error;
    }
    setRuleBusy(false);
    if (error) return toast.error(error.message || "Unable to save user rules.");
    toast.success(`Rules saved for ${ruleTarget.full_name}`);
    setRuleTarget(null);
    await qc.invalidateQueries({ queryKey: ["company-user-rules", companyId] });
  };

  const clearRule = async () => {
    if (!companyId || !ruleTarget || ruleBusy) return;
    setRuleBusy(true);
    const { error } = await supabase
      .from("company_user_rules")
      .delete()
      .eq("company_id", companyId)
      .eq("user_id", ruleTarget.id);
    setRuleBusy(false);
    if (error) return toast.error(error.message || "Unable to clear user rules.");
    toast.success(`Cleared rules for ${ruleTarget.full_name}`);
    setRuleTarget(null);
    await qc.invalidateQueries({ queryKey: ["company-user-rules", companyId] });
  };

  const reviewLeave = async (requestId: string, decision: "approved" | "rejected") => {
    if (!companyId) return;
    const request = leaveRequests.find((item) => item.id === requestId);
    const shiftMinutes = minutesBetweenTimes(
      companyQuery.data?.default_duty_start,
      companyQuery.data?.default_duty_end,
    );
    const adjustedDutyMinutes =
      decision === "approved" && request ? computeAdjustedDutyMinutes(request, shiftMinutes) : 0;
    const { error } = await supabase
      .from("leave_requests")
      .update({
        status: decision,
        reviewed_by: user?.id ?? null,
        reviewed_at: new Date().toISOString(),
        adjusted_duty_minutes: adjustedDutyMinutes,
      })
      .eq("id", requestId)
      .eq("company_id", companyId);
    if (error) return toast.error(`Unable to update request: ${error.message}`);
    toast.success(decision === "approved" ? `Request approved · ${adjustedDutyMinutes} duty minutes excused` : "Request rejected");
    await qc.invalidateQueries({ queryKey: ["company-leave-requests", companyId] });
  };

  const createLeaveRequest = async () => {
    if (!companyId || leaveBusy) return;
    if (!leaveForm.user_id) return toast.error("Choose an employee.");
    if (!leaveForm.start_at || !leaveForm.end_at) return toast.error("Enter a start and end time.");
    const start = new Date(leaveForm.start_at);
    const end = new Date(leaveForm.end_at);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      return toast.error("End time must be after start time.");
    }
    setLeaveBusy(true);
    const { error } = await supabase.from("leave_requests").insert({
      company_id: companyId,
      user_id: leaveForm.user_id,
      request_type: leaveForm.request_type,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      reason: leaveForm.reason.trim() || null,
      status: "pending",
    });
    setLeaveBusy(false);
    if (error) return toast.error("Unable to create request.");
    toast.success("Request added");
    setLeaveOpen(false);
    setLeaveForm(DEFAULT_LEAVE_FORM);
    await qc.invalidateQueries({ queryKey: ["company-leave-requests", companyId] });
  };

  const selectedCompany = companyQuery.data;
  const statusOptions = Array.from(new Set(["active", "trial", "suspended", companyForm.status].filter(Boolean)));
  const employeeNameById = new Map(employees.map((employee) => [employee.id, employee.full_name]));
  const unassignedStaff = assignableUsers.filter((profile) => !employees.some((employee) => employee.id === profile.id));
  const maxCompanyCodeSuffix = (companiesQuery.data ?? []).reduce((max, company) => {
    const match = (company.company_code ?? "").match(/(\d+)\s*$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const nextCompanySequence = Math.max(1002, maxCompanyCodeSuffix + 1);
  const generatedCompanyCode = newCompany.name.trim()
    ? `${buildCompanyCodePrefix(newCompany.name)}-${nextCompanySequence}`
    : "";
  const existingCompanySlugs = new Set(
    (companiesQuery.data ?? []).map((company) => (company as any).slug ?? slugifyCompanyName(company.name ?? "")),
  );
  const baseCompanySlug = slugifyCompanyName(newCompany.name || "company");
  let generatedCompanySlug = baseCompanySlug;
  let slugSuffix = 2;
  while (existingCompanySlugs.has(generatedCompanySlug)) {
    generatedCompanySlug = `${baseCompanySlug}-${slugSuffix}`;
    slugSuffix += 1;
  }
  if (!newCompany.name.trim()) generatedCompanySlug = "";
  const assignedAdminUser = assignableUsers.find(
    (profile) => profile.id === normalizeAdminUserId(selectedCompany?.admin_user_id ?? selectedCompany?.manager_user_id),
  );

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Company Portal</h1>
        <p className="text-muted-foreground mt-1">
          Super Admin · manage companies, seats, departments, team access, duty rules, and leave requests.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={selectedCompanyId || undefined}
          onValueChange={(value) => {
            setSelectedCompanyId(value);
            setActiveTab("overview");
          }}
        >
          <SelectTrigger className="w-[260px]" aria-label="Select Company">
            <SelectValue placeholder="Select Company" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Companies</SelectItem>
            {(companiesQuery.data ?? []).map((company) => (
              <SelectItem key={company.id} value={company.id}>
                {company.name}
                {company.company_code ? ` (${company.company_code})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          onClick={() => setCreateOpen(true)}
          className="gradient-primary border-0 text-primary-foreground"
        >
          <Plus className="h-4 w-4 mr-2" />
          Create New Company
        </Button>
      </div>
    </div>
  );

  const dialog = (
    <>
      <Dialog open={createOpen} onOpenChange={(open) => { if (!creatingCompany) setCreateOpen(open); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New Company</DialogTitle>
            <DialogDescription>Add a new company record. No existing data is changed.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Company Name</Label>
              <Input className="mt-1" value={newCompany.name} onChange={(e) => updateNewCompany({ name: e.target.value })} placeholder="Safari Hypermart" />
            </div>
            <div>
              <Label>Company Code (auto-generated)</Label>
              <Input className="mt-1 font-mono" readOnly value={generatedCompanyCode} placeholder="Enter company name" />
            </div>
            <div>
              <Label>Company Slug (auto-generated)</Label>
              <Input className="mt-1 font-mono" readOnly value={generatedCompanySlug} placeholder="company-slug" />
            </div>
            <div>
              <Label>Subscription Status</Label>
              <Select value={newCompany.status} onValueChange={(value) => updateNewCompany({ status: value })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="trial">Trial</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Contact Email</Label>
              <Input type="email" className="mt-1" value={newCompany.contact_email} onChange={(e) => updateNewCompany({ contact_email: e.target.value })} />
            </div>
            <div>
              <Label>Contact Phone</Label>
              <Input type="tel" className="mt-1" value={newCompany.contact_phone} onChange={(e) => updateNewCompany({ contact_phone: e.target.value })} />
            </div>
            <div>
              <Label>Plan / Tier</Label>
              <Input className="mt-1" value={newCompany.plan_id} onChange={(e) => updateNewCompany({ plan_id: e.target.value })} placeholder="corporate-monthly" />
            </div>
            <div>
              <Label>Purchased Seat Limit (Max Seats)</Label>
              <Input type="number" min={1} className="mt-1" value={newCompany.seat_limit} onChange={(e) => updateNewCompany({ seat_limit: Number(e.target.value) || 1 })} />
            </div>
            <div className="sm:col-span-2">
              <Label>Address / Location</Label>
              <Textarea className="mt-1" rows={2} value={newCompany.address} onChange={(e) => updateNewCompany({ address: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" disabled={creatingCompany} onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button disabled={creatingCompany || !newCompany.name.trim()} onClick={() => void createCompany()} className="gradient-primary border-0 text-primary-foreground">
              {creatingCompany ? "Creating…" : "Create Company"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={addOpen} onOpenChange={(open) => { if (!addBusy) setAddOpen(open); }}>
        <DialogContent className="max-w-sm max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add employee</DialogTitle>
            <DialogDescription>Creates a staff account in {selectedCompany?.name ?? "this company"} within its purchased seats.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Full name</Label>
              <Input className="mt-1" value={employeeForm.full_name} onChange={(e) => updateEmployeeForm({ full_name: e.target.value })} />
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" className="mt-1" value={employeeForm.email} onChange={(e) => updateEmployeeForm({ email: e.target.value })} />
            </div>
            <div className="col-span-2">
              <Label>SGC / Employee number</Label>
              <Input className="mt-1" value={employeeForm.sgc_id} onChange={(e) => updateEmployeeForm({ sgc_id: e.target.value })} />
            </div>
            <div className="col-span-2">
              <Label>Mobile</Label>
              <Input type="tel" className="mt-1" value={employeeForm.mobile} onChange={(e) => updateEmployeeForm({ mobile: e.target.value })} />
            </div>
            <div>
              <Label>Department</Label>
              <Select value={employeeForm.department || "__none__"} onValueChange={(value) => updateEmployeeForm({ department: value === "__none__" ? "" : value })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select department" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None / Platform Super Admin</SelectItem>
                  {departments.map((dept) => <SelectItem key={dept.id} value={dept.name}>{dept.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Password</Label>
              <Input type="password" className="mt-1" minLength={8} value={employeeForm.password} onChange={(e) => updateEmployeeForm({ password: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" disabled={addBusy} onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button
              disabled={addBusy || !employeeForm.full_name.trim() || !employeeForm.email.trim() || employeeForm.password.length < 8 || !employeeForm.sgc_id.trim()}
              onClick={() => void createEmployee()}
              className="gradient-primary border-0 text-primary-foreground"
            >
              {addBusy ? "Adding…" : "Add employee"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={linkOpen} onOpenChange={(open) => { if (!linkBusy) setLinkOpen(open); }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Link existing user</DialogTitle>
            <DialogDescription>Links an existing user profile to {selectedCompany?.name ?? "this company"} without changing name, employee number, department, role, status, or subscription.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {unlinkedUsersQuery.isPending && <p className="text-sm text-muted-foreground">Loading existing users…</p>}
            {unlinkedUsersQuery.isError && <p className="text-sm text-destructive">Unable to load existing users.</p>}
            {(unlinkedUsersQuery.data ?? []).map((profile) => (
              <div key={profile.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/40 px-3 py-2">
                <div className="min-w-0">
                  <p className="font-medium break-words">{profile.full_name}</p>
                  <p className="text-xs text-muted-foreground break-all">{profile.email}{profile.department ? ` · ${profile.department}` : ""}</p>
                </div>
                <Button size="sm" disabled={linkBusy} onClick={() => void linkExistingUser(profile.id)}>Link to company</Button>
              </div>
            ))}
            {!unlinkedUsersQuery.isPending && !unlinkedUsersQuery.isError && (unlinkedUsersQuery.data ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">No existing users without a company were found.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!ruleTarget} onOpenChange={(open) => { if (!open && !ruleBusy) setRuleTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Duty & auto-lunch override</DialogTitle>
            <DialogDescription>{ruleTarget?.full_name} · overrides company and department defaults for this user.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Duty Start</Label>
              <Input type="time" className="mt-1" value={ruleForm.duty_start} onChange={(e) => setRuleForm((f) => ({ ...f, duty_start: e.target.value }))} />
            </div>
            <div>
              <Label>Duty End</Label>
              <Input type="time" className="mt-1" value={ruleForm.duty_end} onChange={(e) => setRuleForm((f) => ({ ...f, duty_end: e.target.value }))} />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 px-3 py-2 sm:col-span-2">
              <Label htmlFor="rule-auto-lunch">Auto-Lunch Break</Label>
              <Switch id="rule-auto-lunch" checked={ruleForm.auto_lunch_enabled} onCheckedChange={(checked) => setRuleForm((f) => ({ ...f, auto_lunch_enabled: checked }))} />
            </div>
            <div>
              <Label>Max Daily Break Minutes</Label>
              <Input type="number" min={0} className="mt-1" value={ruleForm.max_daily_break_minutes} onChange={(e) => setRuleForm((f) => ({ ...f, max_daily_break_minutes: Number(e.target.value) || 0 }))} />
            </div>
            <div>
              <Label>Max Concurrent Out</Label>
              <Input type="number" min={0} className="mt-1" value={ruleForm.max_concurrent_out} onChange={(e) => setRuleForm((f) => ({ ...f, max_concurrent_out: Number(e.target.value) || 0 }))} />
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="outline" disabled={ruleBusy} onClick={() => setRuleTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={ruleBusy} onClick={() => void clearRule()}>Clear Override</Button>
            <Button disabled={ruleBusy} onClick={() => void saveRule()} className="gradient-primary border-0 text-primary-foreground">
              {ruleBusy ? "Saving…" : "Save Override"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={leaveOpen} onOpenChange={(open) => { if (!leaveBusy) setLeaveOpen(open); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add leave / short-permission request</DialogTitle>
            <DialogDescription>Creates a pending request for an employee in {selectedCompany?.name ?? "this company"}.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Employee</Label>
              <Select value={leaveForm.user_id || undefined} onValueChange={(value) => setLeaveForm((f) => ({ ...f, user_id: value }))}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select employee" /></SelectTrigger>
                <SelectContent>
                  {employees.map((employee) => <SelectItem key={employee.id} value={employee.id}>{employee.full_name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Type</Label>
              <Select value={leaveForm.request_type} onValueChange={(value) => setLeaveForm((f) => ({ ...f, request_type: value }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LEAVE_TYPE_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Start</Label>
              <Input type="datetime-local" className="mt-1" value={leaveForm.start_at} onChange={(e) => setLeaveForm((f) => ({ ...f, start_at: e.target.value }))} />
            </div>
            <div>
              <Label>End</Label>
              <Input type="datetime-local" className="mt-1" value={leaveForm.end_at} onChange={(e) => setLeaveForm((f) => ({ ...f, end_at: e.target.value }))} />
            </div>
            <div className="sm:col-span-2">
              <Label>Reason</Label>
              <Textarea className="mt-1" rows={2} value={leaveForm.reason} onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" disabled={leaveBusy} onClick={() => setLeaveOpen(false)}>Cancel</Button>
            <Button disabled={leaveBusy || !leaveForm.user_id || !leaveForm.start_at || !leaveForm.end_at} onClick={() => void createLeaveRequest()} className="gradient-primary border-0 text-primary-foreground">
              {leaveBusy ? "Adding…" : "Add Request"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );

  return (
    <div className="space-y-5">
      {header}
      {dialog}

      {companiesQuery.isError && <p className="text-destructive">Unable to load companies.</p>}

      {isAllView ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(companiesQuery.data ?? []).map((company) => {
            const companyUsed = allUsageQuery.data?.[company.id] ?? 0;
            const companyLimit = Math.max(1, company.seat_limit ?? 1);
            return (
              <Card key={company.id} className="glass rounded-xl border-border/60">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="text-base break-words">{company.name}</CardTitle>
                      <p className="text-xs text-muted-foreground break-all">{company.company_code || "No company code"}</p>
                    </div>
                    <Badge variant={company.status === "active" ? "secondary" : "outline"} className="capitalize shrink-0">{company.status}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p className="text-muted-foreground">Seats used: <span className="font-medium text-foreground">{companyUsed} / {companyLimit}</span></p>
                  <p className="text-xs text-muted-foreground break-all">{company.contact_email || "No contact email"}{company.contact_phone ? ` · ${company.contact_phone}` : ""}</p>
                  <Button size="sm" variant="outline" onClick={() => { setSelectedCompanyId(company.id); setActiveTab("overview"); }}>
                    <Building2 className="h-4 w-4 mr-1.5" />Manage company
                  </Button>
                </CardContent>
              </Card>
            );
          })}
          {!companiesQuery.isPending && !(companiesQuery.data ?? []).length && (
            <Card className="glass rounded-xl sm:col-span-2 xl:col-span-3">
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                No companies yet. Use “Create New Company” to add the first one.
              </CardContent>
            </Card>
          )}
        </div>
      ) : !selectedCompanyId || companyQuery.isPending ? (
        <p className="p-4 text-muted-foreground">Loading company portal…</p>
      ) : !selectedCompany ? (
        <Card className="glass rounded-xl"><CardContent className="p-6 text-destructive">Unable to load the selected company.</CardContent></Card>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="glass h-auto w-full flex-wrap justify-start gap-1 rounded-xl p-1 sm:w-fit">
            <TabsTrigger value="overview">Overview & Details</TabsTrigger>
            <TabsTrigger value="departments">Departments</TabsTrigger>
            <TabsTrigger value="team">Team & Access</TabsTrigger>
            <TabsTrigger value="leave">Leave & Permissions</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-0">
            <Card className="glass rounded-xl border-border/60">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg">{selectedCompany.name} · Overview & Details</CardTitle>
                  <Badge variant={selectedCompany.status === "active" ? "secondary" : "outline"} className="capitalize">{selectedCompany.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <Label>Company Name</Label>
                    <Input className="mt-1" value={companyForm.name} onChange={(e) => updateCompanyForm({ name: e.target.value })} />
                  </div>
                  <div>
                    <Label>Company ID</Label>
                    <div className="mt-1 flex h-10 items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3">
                      <Badge variant="secondary" className="font-mono text-sm">{selectedCompany.company_code || "—"}</Badge>
                      <span className="truncate text-xs text-muted-foreground">Active Company Code</span>
                    </div>
                  </div>
                  <div>
                    <Label>Subscription Status</Label>
                    <Select value={companyForm.status} onValueChange={(value) => updateCompanyForm({ status: value })}>
                      <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {statusOptions.map((status) => <SelectItem key={status} value={status} className="capitalize">{status}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Contact Email</Label>
                    <Input type="email" className="mt-1" value={companyForm.contact_email} onChange={(e) => updateCompanyForm({ contact_email: e.target.value })} />
                  </div>
                  <div>
                    <Label>Contact Phone</Label>
                    <Input type="tel" className="mt-1" value={companyForm.contact_phone} onChange={(e) => updateCompanyForm({ contact_phone: e.target.value })} />
                  </div>
                  <div>
                    <Label>Plan / Tier</Label>
                    <Input className="mt-1" value={companyForm.plan_id} onChange={(e) => updateCompanyForm({ plan_id: e.target.value })} placeholder="corporate-monthly" />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Label>Address / Location</Label>
                    <Textarea className="mt-1" rows={2} value={companyForm.address} onChange={(e) => updateCompanyForm({ address: e.target.value })} />
                  </div>
                </div>

                <div className="rounded-xl border border-border/60 bg-background/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">Plan / Seat Limit</p>
                      <p className="text-xs text-muted-foreground">Used {used} / {seatLimit} Seats · {Math.max(0, seatLimit - used)} available</p>
                    </div>
                    <Badge variant={used >= seatLimit ? "destructive" : "secondary"}>{used >= seatLimit ? "Seat limit reached" : "Seats available"}</Badge>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div className="h-full rounded-full gradient-primary" style={{ width: `${seatPercent}%` }} />
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-44">
                      <Label>Purchased Seat Limit (Max Seats)</Label>
                      <Input type="number" min={1} className="mt-1" value={companyForm.seat_limit} onChange={(e) => updateCompanyForm({ seat_limit: Number(e.target.value) || 1 })} />
                    </div>
                    <div className="min-w-[220px] flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label>Assigned Corporate Admin</Label>
                        {assignedAdminUser && (
                          <Badge variant="secondary" className="max-w-full truncate text-xs">
                            {formatUserWithEmployeeId(assignedAdminUser)}
                          </Badge>
                        )}
                      </div>
                      <Select
                        value={normalizeAdminUserId(selectedCompany.admin_user_id ?? selectedCompany.manager_user_id) ?? "none"}
                        onValueChange={(value) => void assignCorporateAdmin(normalizeAdminUserId(value))}
                        disabled={roleBusyId !== null || assignableUsers.length === 0}
                      >
                        <SelectTrigger className="mt-1"><SelectValue placeholder="Select user" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {assignableUsers.map((profile) => (
                            <SelectItem key={profile.id} value={profile.id}>
                              {formatUserWithEmployeeId(profile)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {assignableUsers.length === 0 && <p className="mt-1 text-xs text-muted-foreground">No user accounts available to assign.</p>}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-border/60 bg-background/40 p-3 space-y-3">
                  <p className="text-sm font-medium">Company-Wide Defaults</p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <Label>Default Duty Start</Label>
                      <Input type="time" className="mt-1" value={companyForm.default_duty_start} onChange={(e) => updateCompanyForm({ default_duty_start: e.target.value })} />
                    </div>
                    <div>
                      <Label>Default Duty End</Label>
                      <Input type="time" className="mt-1" value={companyForm.default_duty_end} onChange={(e) => updateCompanyForm({ default_duty_end: e.target.value })} />
                    </div>
                    <div>
                      <Label>Lunch Minutes</Label>
                      <Input type="number" min={0} className="mt-1" value={companyForm.default_lunch_minutes} onChange={(e) => updateCompanyForm({ default_lunch_minutes: Number(e.target.value) || 0 })} />
                    </div>
                    <div>
                      <Label>Max Daily Break Minutes</Label>
                      <Input type="number" min={0} className="mt-1" value={companyForm.default_max_daily_break_minutes} onChange={(e) => updateCompanyForm({ default_max_daily_break_minutes: Number(e.target.value) || 0 })} />
                    </div>
                    <div>
                      <Label>Max Concurrent Out</Label>
                      <Input type="number" min={0} className="mt-1" value={companyForm.default_max_concurrent_out} onChange={(e) => updateCompanyForm({ default_max_concurrent_out: Number(e.target.value) || 0 })} />
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 sm:col-span-2 lg:col-span-3">
                      <div>
                        <Label htmlFor="company-default-auto-lunch">Auto-Lunch Break</Label>
                        <p className="text-xs text-muted-foreground">{companyForm.default_auto_lunch ? "ON" : "OFF"}</p>
                      </div>
                      <Switch id="company-default-auto-lunch" checked={companyForm.default_auto_lunch} onCheckedChange={(checked) => updateCompanyForm({ default_auto_lunch: checked })} />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button onClick={() => void saveCompany()} disabled={savingCompany} className="gradient-primary border-0 text-primary-foreground">
                    {savingCompany ? "Saving…" : "Save Company Details"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="departments" className="mt-0">
            <Card className="glass rounded-xl border-border/60">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">Departments · {selectedCompany.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <Input value={newDept} onChange={(e) => setNewDept(e.target.value)} placeholder="New department name" className="flex-1" />
                  <Button onClick={() => void createDept()} disabled={deptBusy || !newDept.trim()} className="gradient-primary border-0 text-primary-foreground">
                    {deptBusy ? "Adding…" : <><Plus className="h-4 w-4 mr-2" />Add</>}
                  </Button>
                </div>
                <div className="space-y-2">
                  {departments.map((dept) => {
                    const isEditing = editingDept?.id === dept.id;
                    return (
                      <div key={dept.id} className="flex items-center justify-between gap-2 px-2 py-2 rounded-xl border border-transparent hover:border-border/60 hover:bg-accent/40">
                        {isEditing && editingDept ? (
                          <Input
                            value={editingDept.name}
                            onChange={(e) => setEditingDept({ id: editingDept.id, name: e.target.value })}
                            className="flex-1 text-sm"
                            onBlur={() => void saveDept()}
                          />
                        ) : (
                          <span className="flex-1 truncate">{dept.name}</span>
                        )}
                        <div className="flex gap-1">
                          <Button size="icon" variant="ghost" onClick={() => setEditingDept(isEditing ? null : { id: dept.id, name: dept.name })}>
                            <span className="sr-only">{isEditing ? "Cancel" : "Rename"}</span>
                            {isEditing ? <ArrowLeft className="h-4 w-4" /> : <span className="h-4 w-4">✎</span>}
                          </Button>
                          <Button size="icon" variant="outline" onClick={() => void deleteDept(dept)} className="text-destructive">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  {departments.length === 0 && <p className="text-sm text-muted-foreground">No company departments yet.</p>}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="team" className="mt-0">
            <Card className="glass rounded-xl border-border/60">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg">Team & Access · {selectedCompany.name}</CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => setLinkOpen(true)} disabled={linkBusy}>
                      Link existing user
                    </Button>
                    <Button size="sm" onClick={() => setAddOpen(true)} disabled={addBusy} className="gradient-primary border-0 text-primary-foreground">
                      <Plus className="h-4 w-4 mr-2" />Add employee
                    </Button>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">Used {used} of {seatLimit} seats · Manage roles, departments, status, and per-user duty overrides.</p>
              </CardHeader>
              <CardContent>
                <div className="mb-3 rounded-xl border border-border/60 bg-background/40 p-3">
                  <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Assign Existing Staff</Label>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Select value={assignExistingId || undefined} onValueChange={setAssignExistingId} disabled={linkBusy || unassignedStaff.length === 0}>
                      <SelectTrigger className="min-w-[240px] flex-1 sm:max-w-md">
                        <SelectValue placeholder={unassignedStaff.length ? "Select user not in this company" : "All users are already in this company"} />
                      </SelectTrigger>
                      <SelectContent>
                        {unassignedStaff.map((profile) => (
                          <SelectItem key={profile.id} value={profile.id}>
                            {profile.full_name}{profile.email ? ` · ${profile.email}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      disabled={linkBusy || !assignExistingId}
                      onClick={() => void assignExistingStaff(assignExistingId)}
                      className="gradient-primary border-0 text-primary-foreground"
                    >
                      Assign to company
                    </Button>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">Updates the selected user's company to {selectedCompany.name} without changing their other profile fields.</p>
                </div>
                <div className="overflow-x-auto rounded-xl border border-border/60">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Employee</th>
                        <th className="px-3 py-2 font-medium">Department</th>
                        <th className="px-3 py-2 font-medium">Role</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Rules</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employees.map((employee) => {
                        const roles = roleMap?.get(employee.id) ?? [];
                        const isGlobalAdmin = roles.includes("admin");
                        const isManager = selectedCompany.manager_user_id === employee.id || selectedCompany.admin_user_id === employee.id;
                        const selectedRole = isGlobalAdmin ? "admin" : isManager || roles.includes("company_admin") ? "company_admin" : roles.includes("supervisor") ? "supervisor" : "staff";
                        const hasRule = userRules.some((rule) => rule.user_id === employee.id);
                        const departmentValue = employee.department ?? "unassigned";
                        const departmentOptions = employee.department && !departments.some((dept) => dept.name === employee.department)
                          ? [...departments.map((dept) => dept.name), employee.department]
                          : departments.map((dept) => dept.name);
                        return (
                          <tr key={employee.id} className="border-t border-border/60 align-top">
                            <td className="px-3 py-3">
                              <p className="font-medium break-words">{employee.full_name}</p>
                              <p className="text-xs text-muted-foreground break-all">{employee.email}</p>
                            </td>
                            <td className="px-3 py-3 min-w-[170px]">
                              <Select value={departmentValue} onValueChange={(value) => void updateEmployeeDepartment(employee, value)}>
                                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="unassigned">None / Platform Super Admin</SelectItem>
                                  {departmentOptions.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-3 py-3 min-w-[190px]">
                              {isGlobalAdmin ? (
                                <Badge variant="outline">{roleLabel("admin")}</Badge>
                              ) : (
                                <Select
                                  value={selectedRole}
                                  onValueChange={(value) => void setEmployeeRole(employee, value as "company_admin" | "supervisor" | "staff")}
                                  disabled={roleBusyId !== null}
                                >
                                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="company_admin">Corporate Admin</SelectItem>
                                    <SelectItem value="supervisor">Department Supervisor</SelectItem>
                                    <SelectItem value="staff">Staff</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant={employee.status === "approved" ? "default" : "secondary"} className="capitalize">{employee.status}</Badge>
                                <Button size="sm" variant="outline" onClick={() => void toggleEmployeeActive(employee)}>
                                  {employee.status === "approved" ? "Deactivate" : "Approve"}
                                </Button>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <Button size="sm" variant="outline" onClick={() => openRules(employee)}>
                                {hasRule ? "Edit override" : "Set override"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                      {employees.length === 0 && (
                        <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No employees in this company yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="leave" className="mt-0">
            <Card className="glass rounded-xl border-border/60">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg">Leave & Permissions · {selectedCompany.name}</CardTitle>
                  <Button size="sm" onClick={() => setLeaveOpen(true)} disabled={employees.length === 0} className="gradient-primary border-0 text-primary-foreground">
                    <Plus className="h-4 w-4 mr-2" />Add request
                  </Button>
                </div>
                <p className="text-sm text-muted-foreground">View and approve or reject pending leave and short-permission requests for this company.</p>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-xl border border-border/60">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Employee</th>
                        <th className="px-3 py-2 font-medium">Type</th>
                        <th className="px-3 py-2 font-medium">Window</th>
                        <th className="px-3 py-2 font-medium">Reason</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaveRequests.map((request) => (
                        <tr key={request.id} className="border-t border-border/60 align-top">
                          <td className="px-3 py-3 font-medium break-words">{employeeNameById.get(request.user_id) ?? "Unknown employee"}</td>
                          <td className="px-3 py-3">{leaveTypeLabel(request.request_type)}</td>
                          <td className="px-3 py-3 text-xs text-muted-foreground">
                            <p>{formatDateTime(request.start_at)}</p>
                            <p>→ {formatDateTime(request.end_at)}</p>
                          </td>
                          <td className="px-3 py-3 max-w-[260px] break-words">{request.reason || "—"}</td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={request.status === "approved" ? "default" : request.status === "rejected" ? "destructive" : "secondary"} className="capitalize">{request.status}</Badge>
                              {request.status === "pending" && <>
                                <Button size="sm" onClick={() => void reviewLeave(request.id, "approved")}>Approve</Button>
                                <Button size="sm" variant="outline" onClick={() => void reviewLeave(request.id, "rejected")}>Reject</Button>
                              </>}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {leaveRequests.length === 0 && (
                        <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No leave or short-permission requests for this company.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
