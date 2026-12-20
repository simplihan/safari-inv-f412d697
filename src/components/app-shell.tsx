import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import {
  LayoutDashboard,
  Activity,
  UserCheck,
  Users,
  FileBarChart,
  Settings,
  LogOut,
  History,
  Menu,
  Globe,
  MessageCircle,
  MessagesSquare,
  Building2,
  PartyPopper,
  ShieldCheck,
  CalendarRange,
  Megaphone,
  Trash2,
  CreditCard,
  Wallet,
  ChevronDown,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useEffect, useState, ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationsBell } from "@/components/notifications-bell";
import { RemindersBell } from "@/components/reminders-bell";
import { NotificationsProvider } from "@/hooks/use-notifications";
import { isUnlimitedRecord } from "@/lib/unlimited";
import { BirthdayPrompt } from "@/components/birthday-prompt";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, roles, signOut, canManage, isStaff, isAdmin, isSuperAdmin, isManager, user, hasPermission } = useAuth();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [clockNow, setClockNow] = useState(Date.now());
  const expiryQuery = useQuery({
    queryKey: ["subscription-expiry-banner", user?.id, profile?.company_id],
    enabled: !!user && !isAdmin,
    queryFn: async () => {
      const [subscription, trial, profileResult] = await Promise.all([
        supabase.from("user_subscriptions").select("*").eq("user_id", user!.id).maybeSingle(),
        supabase.from("subscription_trials").select("expires_at").eq("user_id", user!.id).maybeSingle(),
        supabase.from("profiles").select("*").eq("id", user!.id).maybeSingle(),
      ]);
      if (subscription.error || trial.error || profileResult.error) throw new Error("Unable to load subscription expiry.");
      const profileRow = profileResult.data as (Record<string, unknown> & { company_id?: string | null }) | null;
      const companyResult = profileRow?.company_id
        ? await supabase.from("companies").select("*").eq("id", profileRow.company_id).maybeSingle()
        : { data: null, error: null };
      if (companyResult.error) throw new Error("Unable to load subscription expiry.");
      return { subscription: subscription.data, trial: trial.data, profile: profileRow, company: companyResult.data };
    },
    refetchInterval: 60_000,
  });
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const subscription = expiryQuery.data?.subscription;
  const unlimitedEntitlement =
    isUnlimitedRecord(subscription) ||
    isUnlimitedRecord(expiryQuery.data?.profile) ||
    isUnlimitedRecord(expiryQuery.data?.company);
  const trialExpiry = expiryQuery.data?.trial?.expires_at;
  const onTrial = !unlimitedEntitlement && (subscription?.plan_id === "trial" || (!!trialExpiry && Date.parse(trialExpiry) > clockNow));
  const planExpiry = unlimitedEntitlement ? null : onTrial ? trialExpiry ?? subscription?.expires_at : subscription?.expires_at;
  const remainingMs = planExpiry ? Date.parse(planExpiry) - clockNow : null;
  const showExpiryBanner = !unlimitedEntitlement && (onTrial || subscription?.status === "active") && remainingMs !== null && remainingMs > 0 && remainingMs <= 72 * 60 * 60 * 1000;
  const countdown = remainingMs === null ? "" : `${String(Math.floor(remainingMs / 86_400_000)).padStart(2, "0")}d ${String(Math.floor((remainingMs % 86_400_000) / 3_600_000)).padStart(2, "0")}h ${String(Math.floor((remainingMs % 3_600_000) / 60_000)).padStart(2, "0")}m ${String(Math.floor((remainingMs % 60_000) / 1000)).padStart(2, "0")}s`;

  // App-wide presence heartbeat: keep last_seen_at fresh for any signed-in user
  useEffect(() => {
    if (!user?.id) return;
    const ping = () => { supabase.rpc("touch_last_seen"); };
    ping();
    const iv = setInterval(ping, 30_000);
    const onFocus = () => ping();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(iv);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [user?.id]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!profile?.department) { setChatEnabled(true); return; }
      const { data } = await supabase
        .from("dept_chat_settings")
        .select("enabled")
        .eq("department", profile.department)
        .maybeSingle();
      if (!cancelled) setChatEnabled(data?.enabled ?? true);
    };
    load();
    const ch = supabase
      .channel("dept-chat-settings")
      .on("postgres_changes", { event: "*", schema: "public", table: "dept_chat_settings" }, load)
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, [profile?.department]);

  // Live unread message badge for the Chat nav item
  useEffect(() => {
    if (!user?.id) return;
    const load = async () => {
      const { count } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", user.id)
        .is("read_at", null);
      setUnreadTotal(count ?? 0);
    };
    load();
    const ch = supabase
      .channel("nav-unread")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id]);

  // Admin/manager always see chat (to administrate); others only when enabled in their dept
  const showChat = canManage || chatEnabled;

  const items = [
    { to: "/app/dashboard", label: "Dashboard", icon: LayoutDashboard, show: true },
    { to: "/app/common", label: "Common Dashboard", icon: Globe, show: true },
    { to: "/app/chat", label: "Chat", icon: MessageCircle, show: showChat, badge: unreadTotal },
    { to: "/app/chat-settings", label: "Chat Settings", icon: MessagesSquare, show: isAdmin || isManager },
    { to: "/app/departments", label: "Departments", icon: Building2, show: isAdmin },
    { to: "/app/festivals", label: "Festivals", icon: PartyPopper, show: isAdmin },
    { to: "/app/monitoring", label: "Live Monitoring", icon: Activity, show: canManage || hasPermission("view_monitoring") },
    { to: "/app/timeline", label: "My Activity", icon: History, show: isStaff },
    { to: "/app/pending", label: "Pending Requests", icon: UserCheck, show: canManage || hasPermission("view_pending") },
    { to: "/app/staff", label: "Staff Management", icon: Users, show: canManage || hasPermission("manage_staff") },
    { to: "/app/reports", label: "Reports", icon: FileBarChart, show: canManage || hasPermission("view_reports") },
    { to: "/app/monthly", label: "Monthly Reports", icon: CalendarRange, show: canManage || hasPermission("view_monthly") },
    { to: "/app/notifications", label: "Notifications", icon: Megaphone, show: isAdmin || isManager || hasPermission("send_notifications") },
    { to: "/app/audit", label: "Audit Log", icon: ShieldCheck, show: isAdmin || hasPermission("view_audit") },
    { to: "/subscriptions", label: "Subscription", icon: CreditCard, show: !isAdmin },
    { to: "/payments-admin", label: "Subscriptions & Payments", icon: Wallet, show: isAdmin },
  ].filter((i) => i.show);

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  const [clearing, setClearing] = useState(false);
  const handleClearCache = async () => {
    setClearing(true);
    try {
      // Drop cached app data but keep the signed-in session intact
      const keep = Object.keys(localStorage).filter(
        (k) => k.startsWith("sb-") || k === "loginAt" || k === "theme",
      );
      const preserved = keep.map((k) => [k, localStorage.getItem(k)] as const);
      localStorage.clear();
      sessionStorage.clear();
      for (const [k, v] of preserved) if (v !== null) localStorage.setItem(k, v);

      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      window.location.reload();
    } catch {
      setClearing(false);
    }
  };

  const Sidebar = (
    <aside className="w-64 shrink-0 glass-strong h-dvh sticky top-0 flex flex-col overflow-hidden p-3 border-r border-border">
      <Link to="/app/dashboard" className="mb-1 flex shrink-0 items-center gap-2 border-b border-border px-2 pb-3 pt-2">
        <div className="h-9 w-9 rounded-xl gradient-primary grid place-items-center">
          <Activity className="h-5 w-5 text-primary-foreground" />
        </div>
        <span className="font-semibold tracking-tight">Break Pulse</span>
      </Link>
      <nav aria-label="Main navigation" className="min-h-0 flex-1 flex flex-col gap-1 overflow-y-auto overscroll-contain pt-3 scrollbar-none">
        {items.map((item) => {
          const active = path === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              className={cn(
                "flex min-h-8 items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-medium transition-all",
                active
                  ? "gradient-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent/40"
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">{item.label}</span>
              {"badge" in item && (item as any).badge > 0 && (
                <Badge className="gradient-primary text-primary-foreground border-0 h-5 min-w-5 px-1.5 text-[10px]">
                  {(item as any).badge}
                </Badge>
              )}
            </Link>
          );
        })}
        {isSuperAdmin && (
          <Link
            to="/app/company"
            onClick={() => setOpen(false)}
            className={cn(
              "flex min-h-8 items-center gap-2 rounded-xl px-3 py-1.5 text-[13px] font-medium transition-all",
              path === "/app/company"
                ? "gradient-primary text-primary-foreground shadow-md"
                : "text-muted-foreground hover:text-foreground hover:bg-accent/40"
            )}
          >
            <Building2 className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">Company Team Portal</span>
          </Link>
        )}
      </nav>
      <div className="mt-2 shrink-0 rounded-xl border border-border/60 bg-background/50 p-2.5 flex items-center gap-2">
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarImage src={profile?.profile_image ?? undefined} />
          <AvatarFallback className="gradient-primary text-primary-foreground text-xs">
            {profile?.full_name?.split(" ").map((n) => n[0]).slice(0, 2).join("") ?? "U"}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="min-w-0 truncate text-xs font-semibold">{profile?.full_name}</p>
            {isSuperAdmin && (
              <Badge className="shrink-0 rounded-full gradient-primary border-0 px-1.5 py-0 text-[9px] text-primary-foreground">
                <ShieldCheck className="mr-0.5 h-2.5 w-2.5" />Super Admin
              </Badge>
            )}
          </div>
          <p className="truncate text-[10px] text-muted-foreground">
            {isSuperAdmin ? "Global Platform Owner" : profile?.department || roles[0] || "Staff"}
          </p>
        </div>
      </div>
      <footer className="mt-1 flex shrink-0 items-center justify-center gap-2 border-t border-border px-1 pt-2 text-center text-[10px] leading-tight text-muted-foreground">
        <span>Copyright © 2026 by Hsn</span><span aria-hidden="true">|</span><span>v1.0.0</span>
      </footer>
    </aside>
  );

  return (
    <NotificationsProvider>
    <div className="flex min-h-dvh w-full flex-1">
      <BirthdayPrompt />
      <div className="hidden md:block">{Sidebar}</div>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-black/40 z-40 md:hidden"
            />
            <motion.div
              initial={{ x: -260 }} animate={{ x: 0 }} exit={{ x: -260 }}
              transition={{ type: "spring", damping: 25 }}
              className="fixed top-0 left-0 z-50 md:hidden"
            >
              {Sidebar}
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <main className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 glass border-b border-border flex items-center px-4 h-14">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <span className="ml-2 font-semibold md:hidden">Break Pulse</span>
          {showExpiryBanner && <div className="ml-2 mr-auto flex min-w-0 items-center gap-2 rounded-full border border-warning/60 bg-warning/15 px-2.5 py-1 text-[10px] font-bold text-foreground sm:text-xs">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
            <span className="truncate">{onTrial ? "TRIAL" : "PLAN"} EXPIRES IN: {countdown}</span>
            <Button asChild size="sm" className="h-7 shrink-0 px-2 text-[10px] sm:text-xs"><Link to="/subscriptions">Renew</Link></Button>
          </div>}
          <div className="ml-auto flex items-center gap-1">
            <RemindersBell />
            <NotificationsBell />
            <ThemeToggle compact />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="ml-1 h-10 gap-2 px-1.5 sm:px-2" aria-label="Open account menu">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={profile?.profile_image ?? undefined} />
                    <AvatarFallback className="gradient-primary text-primary-foreground text-xs">
                      {profile?.full_name?.split(" ").map((n) => n[0]).slice(0, 2).join("") ?? "U"}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden lg:block max-w-32 truncate text-sm font-medium">{profile?.full_name}</span>
                  {isSuperAdmin && (
                    <Badge className="hidden sm:inline-flex rounded-full gradient-primary border-0 px-2 py-0.5 text-[10px] text-primary-foreground">
                      <ShieldCheck className="mr-1 h-3 w-3" />Super Admin
                    </Badge>
                  )}
                  <ChevronDown className="hidden sm:block h-4 w-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex items-center gap-2">
                    <p className="font-medium truncate">{profile?.full_name}</p>
                    {isSuperAdmin && (
                      <Badge className="shrink-0 rounded-full gradient-primary border-0 px-1.5 py-0 text-[9px] text-primary-foreground">
                        <ShieldCheck className="mr-0.5 h-2.5 w-2.5" />Super Admin
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {isSuperAdmin ? "Global Platform Owner" : profile?.email}
                  </p>
                  {!isSuperAdmin && <p className="text-xs text-muted-foreground truncate mt-0.5">{profile?.email}</p>}
                  <div className="flex flex-wrap gap-1 mt-2">
                    {roles.map((r) => <Badge key={r} variant="secondary" className="text-[10px] py-0 px-1.5 capitalize">{r}</Badge>)}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => navigate({ to: "/app/profile" })}>
                  <Settings /> Account & settings
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => navigate({ to: isAdmin ? "/payments-admin" : "/subscriptions" })}>
                  <CreditCard /> Plans & billing
                </DropdownMenuItem>
                {isAdmin && <DropdownMenuItem disabled={clearing} onSelect={(event) => { event.preventDefault(); void handleClearCache(); }}>
                  <Trash2 /> {clearing ? "Clearing cache…" : "Clear cache"}
                </DropdownMenuItem>}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onSelect={() => { void handleSignOut(); }}>
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <div className="p-6 md:p-10 max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
    </NotificationsProvider>
  );
}
