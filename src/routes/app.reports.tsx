import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Search, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download, FileDown } from "lucide-react";
import { fmtDuration, fmtDateTime } from "@/lib/format";
import { adminUpdateBreakLog } from "@/lib/activities.functions";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useScopedDepartments } from "@/hooks/use-scoped-departments";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

export const Route = createFileRoute("/app/reports")({ component: Reports });

const COLORS = ["#6366f1", "#8b5cf6", "#06b6d4", "#10b981", "#f59e0b", "#ef4444"];

function Reports() {
  const { canManage, hasPermission, hasEditPermission, isAdmin } = useAuth();
  const allowed = canManage || hasPermission("view_reports");
  // Global grant (or admin) => all departments; department grant => own department(s) only.
  const { depts: allowedDepts } = useScopedDepartments("view_reports");
  const canExport = canManage || hasEditPermission("view_reports");
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(weekAgo);
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState<any[]>([]);
  const [profiles, setProfiles] = useState<Record<string, any>>({});
  const [deviceByUser, setDeviceByUser] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const updateBreakLog = useServerFn(adminUpdateBreakLog);
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [editOut, setEditOut] = useState("");
  const [editIn, setEditIn] = useState("");
  const [editReason, setEditReason] = useState("Break");
  const [editRemarks, setEditRemarks] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const toLocalInput = (iso: string) => {
    const date = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const openEdit = (row: any) => {
    setEditTarget(row);
    setEditOut(toLocalInput(row.out_time));
    setEditIn(row.in_time ? toLocalInput(row.in_time) : "");
    setEditReason(row.reason);
    setEditRemarks(row.remarks ?? "");
  };

  const outMs = editOut ? new Date(editOut).getTime() : NaN;
  const inMs = editIn ? new Date(editIn).getTime() : clock;
  const validEditTimes = Number.isFinite(outMs) && Number.isFinite(inMs) && inMs >= outMs;
  const previewMinutes = validEditTimes ? Math.max(0, Math.round((inMs - outMs) / 60_000)) : null;

  const saveEdit = async () => {
    if (!editTarget || !validEditTimes) return;
    setSavingEdit(true);
    try {
      await updateBreakLog({
        data: {
          break_id: editTarget.id,
          out_time: new Date(editOut).toISOString(),
          in_time: editIn ? new Date(editIn).toISOString() : null,
          reason: editReason as "Break" | "Lunch" | "Prayer" | "Shopping" | "Meeting" | "Other",
          remarks: editRemarks.trim() || null,
        },
      });
      toast.success("Break log updated");
      setEditTarget(null);
      const fromIso = new Date(from).toISOString();
      const toIso = new Date(new Date(to).getTime() + 86400_000).toISOString();
      const { data } = await supabase.from("break_logs").select("*").gte("out_time", fromIso).lt("out_time", toIso).order("out_time", { ascending: false });
      setRows(data ?? []);
    } catch (error: any) {
      toast.error(error?.message ?? "Could not update break log");
    } finally {
      setSavingEdit(false);
    }
  };

  useEffect(() => {
    if (!allowed) return;
    const fromIso = new Date(from).toISOString();
    const toIso = new Date(new Date(to).getTime() + 86400_000).toISOString();
    (async () => {
      const { data } = await supabase
        .from("break_logs")
        .select("*")
        .gte("out_time", fromIso)
        .lt("out_time", toIso)
        .order("out_time", { ascending: false });
      const { data: profs } = await supabase.from("profiles").select("id, full_name, department");
      setProfiles(Object.fromEntries((profs ?? []).map((p: any) => [p.id, p])));
      setRows(data ?? []);
      const { data: ev } = await supabase
        .from("login_events")
        .select("*")
        .gte("created_at", fromIso)
        .lt("created_at", toIso)
        .order("created_at", { ascending: false })
        .limit(200);
      const map: Record<string, string> = {};
      (ev ?? []).forEach((l: any) => {
        if (!map[l.user_id] && l.device) map[l.user_id] = l.device;
      });
      setDeviceByUser(map);
    })();
  }, [from, to, allowed]);

  const scopedRows = useMemo(() => {
    if (allowedDepts === null) return rows;
    return rows.filter((r) => {
      const d = profiles[r.user_id]?.department;
      return !!d && allowedDepts.includes(d);
    });
  }, [rows, profiles, allowedDepts]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scopedRows;
    return scopedRows.filter((r) => {
      const p = profiles[r.user_id];
      return (p?.full_name ?? "").toLowerCase().includes(q) || (p?.sgc_id ?? "").toLowerCase().includes(q);
    });
  }, [scopedRows, profiles, searchQuery]);

  const reasonAgg = useMemo(() => {
    const m: Record<string, number> = {};
    scopedRows.forEach((r) => {
      m[r.reason] = (m[r.reason] ?? 0) + (r.duration_minutes ?? 0);
    });
    return Object.entries(m).map(([name, value]) => ({ name, value }));
  }, [scopedRows]);

  const userAgg = useMemo(() => {
    const m: Record<string, number> = {};
    scopedRows.forEach((r) => {
      m[r.user_id] = (m[r.user_id] ?? 0) + (r.duration_minutes ?? 0);
    });
    return Object.entries(m)
      .map(([id, mins]) => ({ name: profiles[id]?.full_name ?? "—", mins }))
      .sort((a, b) => b.mins - a.mins)
      .slice(0, 10);
  }, [scopedRows, profiles]);

  if (!allowed) return <Navigate to="/app/dashboard" />;

  const exportCSV = () => {
    const header = ["Name", "Department", "Reason", "Remarks", "Out", "In", "Duration (min)", "Device"];
    const lines = [header.join(",")];
    scopedRows.forEach((r) => {
      const p = profiles[r.user_id];
      lines.push(
        [
          `"${p?.full_name ?? ""}"`,
          `"${p?.department ?? ""}"`,
          r.reason,
          `"${(/^[=+\-@\t\r]/.test(r.remarks ?? "") ? "'" : "") + (r.remarks ?? "").replace(/"/g, "''")}"`,
          r.out_time,
          r.in_time ?? "",
          r.duration_minutes ?? "",
          deviceByUser[r.user_id] ?? "",
        ].join(","),
      );
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `break-pulse-${from}-to-${to}.csv`;
    a.click();
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.text(`Break Pulse Report  ${from} -> ${to}`, 14, 16);
    autoTable(doc, {
      startY: 22,
      head: [["Name", "Department", "Reason", "Out", "In", "Min", "Device"]],
      body: scopedRows.map((r) => {
        const p = profiles[r.user_id];
        return [
          p?.full_name ?? "—",
          p?.department ?? "—",
          r.reason,
          fmtDateTime(r.out_time),
          fmtDateTime(r.in_time),
          r.duration_minutes ?? "—",
          deviceByUser[r.user_id] ?? "—",
        ];
      }),
    });
    doc.save(`break-pulse-${from}-to-${to}.pdf`);
  };

  const exportXLSX = () => {
    const data = scopedRows.map((r) => {
      const p = profiles[r.user_id];
      return {
        Name: p?.full_name ?? "—",
        Department: p?.department ?? "—",
        Reason: r.reason,
        Remarks: r.remarks ?? "",
        Out: r.out_time,
        In: r.in_time ?? "",
        "Duration (min)": r.duration_minutes ?? "",
        Device: deviceByUser[r.user_id] ?? "",
      };
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, "Activities");
    XLSX.writeFile(wb, `break-pulse-${from}-to-${to}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end gap-4 justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reports & analytics</h1>
          <p className="text-muted-foreground mt-1">
            {filteredRows.length} of {scopedRows.length} sessions in range
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <div>
            <Label>From</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label>To</Label>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search name"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-[200px] rounded-md border border-input bg-background pl-9 pr-3 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
        </div>
      </div>
      {canExport && (
        <div className="flex gap-2">
          <Button onClick={exportCSV} variant="outline">
            <Download className="h-4 w-4 mr-2" /> CSV
          </Button>
          <Button onClick={exportXLSX} variant="outline">
            <FileDown className="h-4 w-4 mr-2" /> Excel
          </Button>
          <Button onClick={exportPDF} className="gradient-primary text-primary-foreground border-0">
            <FileDown className="h-4 w-4 mr-2" /> PDF
          </Button>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="glass">
          <CardHeader>
            <CardTitle>Time by reason</CardTitle>
          </CardHeader>
          <CardContent style={{ height: 280 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={reasonAgg} dataKey="value" nameKey="name" outerRadius={90} label>
                  {reasonAgg.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardHeader>
            <CardTitle>Top staff (minutes out)</CardTitle>
          </CardHeader>
          <CardContent style={{ height: 280 }}>
            <ResponsiveContainer>
              <BarChart data={userAgg}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={70} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="mins" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
      <Card className="glass">
        <CardHeader>
          <CardTitle>Activity log</CardTitle>
        </CardHeader>
        <CardContent className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-2">Name</th>
                <th>Reason</th>
                <th>Out</th>
                <th>In</th>
                <th>Duration</th>
                <th>Device</th>
                {isAdmin && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="py-2">{profiles[r.user_id]?.full_name ?? "—"}</td>
                  <td>{r.reason}</td>
                  <td className="text-xs">{fmtDateTime(r.out_time)}</td>
                  <td className="text-xs">{fmtDateTime(r.in_time)}</td>
                  <td>{r.duration_minutes != null ? fmtDuration(r.duration_minutes) : "—"}</td>
                  <td>{deviceByUser[r.user_id] ?? "—"}</td>
                  {isAdmin && (
                    <td>
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(r)}>
                        <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
              {filteredRows.length === 0 && scopedRows.length > 0 && (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="py-6 text-center text-sm text-muted-foreground">
                    No sessions match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <Dialog open={!!editTarget} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="glass-strong">
          <DialogHeader><DialogTitle>Edit break log</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-break-reason">Reason</Label>
              <select id="edit-break-reason" value={editReason} onChange={(event) => setEditReason(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {["Break", "Lunch", "Prayer", "Shopping", "Meeting", "Other"].map((reason) => <option key={reason} value={reason}>{reason === "Break" ? "Tea Break" : reason}</option>)}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="edit-break-out">Out time</Label><Input id="edit-break-out" type="datetime-local" value={editOut} onChange={(event) => setEditOut(event.target.value)} className="mt-1" /></div>
              <div><Label htmlFor="edit-break-in">In time (blank means still out)</Label><Input id="edit-break-in" type="datetime-local" value={editIn} onChange={(event) => setEditIn(event.target.value)} className="mt-1" /></div>
            </div>
            <div><Label htmlFor="edit-break-remarks">Remarks</Label><Textarea id="edit-break-remarks" value={editRemarks} onChange={(event) => setEditRemarks(event.target.value)} maxLength={500} rows={3} className="mt-1" /></div>
            <div className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              Duration preview: {previewMinutes === null ? <span className="text-destructive">In time must be at or after out time.</span> : <span className="font-medium">{fmtDuration(previewMinutes)}{!editIn && " (ongoing)"}</span>}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
              <Button type="button" onClick={saveEdit} disabled={savingEdit || !validEditTimes}>{savingEdit ? "Saving?" : "Save changes"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
