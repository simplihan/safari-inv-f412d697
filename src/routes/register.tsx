import { friendlyError } from "@/lib/friendly-error";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, ArrowLeft, Check, Clock3, CreditCard, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useDepartments } from "@/hooks/use-departments";
import { toast } from "sonner";
import { useRegistrationStatus } from "@/hooks/use-registration-status";
import { featuresOf, paymentImageUrl, qar, type Plan } from "@/lib/subscriptions";
import { CheckoutPaymentSelector } from "@/components/checkout-payment-selector";

export const Route = createFileRoute("/register")({ component: Register });

type Selection = { kind: "trial" } | { kind: "plan"; plan: Plan };

function Register() {
  const navigate = useNavigate();
  const registration = useRegistrationStatus();
  const { names: deptNames } = useDepartments();
  const plansQuery = useQuery({
    queryKey: ["public-active-subscription-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subscription_plans")
        .select("*")
        .eq("is_active", true)
        .order("duration_days");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });
  const [selection, setSelection] = useState<Selection | null>(null);
  const [form, setForm] = useState({ full_name: "", sgc_id: "", email: "", mobile: "", department: "", gender: "", password: "" });
  const [transactionId, setTransactionId] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState(() => paidSelection && selectedPlan ? selectedPlan.price_qar : 0);
  const [couponCode, setCouponCode] = useState("");
  const [loading, setLoading] = useState(false);
  const paidSelection = selection?.kind === "plan" && selection.plan.price_qar > 0;
  const selectedPlan = selection?.kind === "plan" ? selection.plan : null;

  useEffect(() => {
    if (paidSelection && selectedPlan) setPaymentAmount(selectedPlan.price_qar);
    else { setPaymentAmount(0); setCouponCode(""); }
  }, [paidSelection, selectedPlan]);
  const paymentMethodsQuery = useQuery({
    queryKey: ["public-registration-payment-methods"],
    enabled: !!paidSelection,
    queryFn: async () => {
      const { data, error } = await supabase.from("payment_methods").select("*").eq("active", true).order("created_at");
      if (error) throw error;
      return Promise.all((data ?? []).map(async (method) => ({
        ...method,
        image: method.qr_path ? await paymentImageUrl("payment-qr", method.qr_path).catch(() => "") : "",
      })));
    },
    staleTime: 60_000,
  });
  useEffect(() => {
    const methods = paymentMethodsQuery.data ?? [];
    setPaymentMethodId((current) => methods.some((method) => method.id === current) ? current : methods[0]?.id ?? "");
  }, [paymentMethodsQuery.data]);
  const selectedPaymentMethod = paymentMethodsQuery.data?.find((method) => method.id === paymentMethodId) ?? null;

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selection) return toast.error("Choose a plan or the free trial first.");
    if (paidSelection && transactionId.trim().length < 3) return toast.error("Enter your payment transaction number or reference.");
    if (paidSelection && !paymentMethodsQuery.data?.length) return toast.error("Payment instructions are unavailable. Contact us before submitting a paid request.");
    if (paidSelection && !selectedPaymentMethod) return toast.error("Choose an active payment method before submitting.");
    const current = await registration.refetch();
    if (current.data !== true) return toast.error("New access requests are currently paused.");
    if (!form.department) return toast.error("Select a department.");
    setLoading(true);
    const { error } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          full_name: form.full_name,
          sgc_id: form.sgc_id,
          mobile: form.mobile,
          department: form.department,
          gender: form.gender || null,
          plan_id: selection.kind === "plan" ? selection.plan.id : null,
          selected_plan_id: selection.kind === "trial" ? "trial" : selection.plan.id,
          payment_amount: selection.kind === "trial" ? 0 : paidSelection ? paymentAmount : selection.plan.price_qar,
          is_trial: selection.kind === "trial",
          payment_transaction_id: paidSelection ? transactionId.trim() : null,
          coupon_code: couponCode || null,
          payment_method_id: paidSelection ? selectedPaymentMethod?.id : null,
        },
      },
    });
    setLoading(false);
    if (error) return toast.error(friendlyError(error));
    toast.success("Request submitted. An administrator will review it.");
    navigate({ to: "/login" });
  };

  const registrationForm = (
    <motion.form onSubmit={onSubmit} className="glass-strong grid w-full grid-cols-2 gap-2.5 rounded-2xl p-3 sm:gap-3 sm:p-4">
      <div className="col-span-2"><Label>Full name</Label><Input required autoComplete="name" value={form.full_name} onChange={set("full_name")} className="mt-1 h-9" /></div>
      <div><Label>Employee Number</Label><Input required autoComplete="off" value={form.sgc_id} onChange={set("sgc_id")} className="mt-1 h-9" /></div>
      <div><Label>Department</Label><Select value={form.department} onValueChange={(department) => setForm((current) => ({ ...current, department }))}><SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent>{deptNames.map((department) => <SelectItem key={department} value={department}>{department}</SelectItem>)}</SelectContent></Select></div>
      <div><Label>Gender <span className="text-muted-foreground">(optional)</span></Label><Select value={form.gender || "none"} onValueChange={(gender) => setForm((current) => ({ ...current, gender: gender === "none" ? "" : gender }))}><SelectTrigger className="mt-1 h-9"><SelectValue placeholder="Select" /></SelectTrigger><SelectContent><SelectItem value="none">Prefer not to say</SelectItem><SelectItem value="Male">Male</SelectItem><SelectItem value="Female">Female</SelectItem><SelectItem value="Other">Other</SelectItem></SelectContent></Select></div>
      <div><Label>Mobile</Label><Input type="tel" autoComplete="tel" value={form.mobile} onChange={set("mobile")} className="mt-1 h-9" /></div>
      <div><Label>Email</Label><Input type="email" required autoComplete="email" value={form.email} onChange={set("email")} className="mt-1 h-9" /></div>
      {paidSelection && <div className="col-span-2"><Label>Payment transaction number / reference</Label><Input required minLength={3} maxLength={150} autoComplete="off" value={transactionId} onChange={(event) => setTransactionId(event.target.value)} placeholder="Enter the transaction reference" className="mt-1 h-9" /><p className="mt-1 text-xs text-muted-foreground">Enter the reference exactly as shown by your payment provider.</p></div>}
      <div className="col-span-2"><Label>Password</Label><Input type="password" required minLength={6} autoComplete="new-password" value={form.password} onChange={set("password")} className="mt-1 h-9" /></div>
      <Button type="submit" disabled={loading || registration.data !== true || (paidSelection && (paymentMethodsQuery.isPending || paymentMethodsQuery.isError || !paymentMethodsQuery.data?.length || !paymentMethodId))} className="col-span-2 gradient-primary border-0 text-primary-foreground">
        {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting request…</> : "Submit access request"}
      </Button>
      <p className="col-span-2 text-center text-xs text-muted-foreground">Company access? <Link to="/contact" className="font-medium text-primary hover:underline">Talk to our team</Link></p>
    </motion.form>
  );

  return (
    <div className="min-h-[calc(100dvh-2.5rem)] px-3 py-3 sm:px-6 sm:py-4">
      <div className="mx-auto w-full max-w-6xl">
        <Link to="/" className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <Activity className="h-5 w-5 text-primary" /> <span className="font-semibold text-foreground">Break Pulse</span>
        </Link>
        <div className="mb-3 text-center">
          <Badge variant="secondary" className="rounded-full px-3">Step {selection ? "2" : "1"} of 2</Badge>
          <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Request access</h1>
          <p className="mt-1 text-sm text-muted-foreground">{selection ? "Complete your details to send your access request." : "Choose a subscription plan or start with a 3-day free trial."}</p>
        </div>

        {registration.data === false && <p role="alert" className="mb-4 rounded-xl border border-warning/30 bg-warning/10 p-3 text-center text-sm">New access requests are paused. Please contact us if your company needs access.</p>}
        {registration.isError && <p role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-center text-sm text-destructive">Unable to check registration availability.</p>}
        {plansQuery.isError && <p role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-center text-sm text-destructive">Unable to load subscription plans. You can still choose the free trial or contact us for help.</p>}

        <AnimatePresence mode="wait">
          {!selection ? (
            <motion.div key="choose-plan" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Card className="glass border-primary/25 bg-primary/5 transition-all hover:-translate-y-0.5 hover:shadow-elevated">
                  <CardContent className="flex h-full flex-col p-5">
                    <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold tracking-tight">Free Plan</h2><p className="mt-1 text-sm text-muted-foreground">3-Day Trial</p></div><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Clock3 className="h-5 w-5" /></div></div>
                    <p className="mt-4 text-2xl font-bold">Free</p>
                    <p className="mt-2 text-sm text-muted-foreground">Expires at 12:00 AM Qatar time after three calendar days, starting after your request is approved.</p>
                    <ul className="mt-4 flex-1 space-y-2 border-t border-border pt-4"><li className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>One trial per account</span></li><li className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>No payment details needed</span></li></ul>
                    <Button className="mt-5 w-full gradient-primary border-0 text-primary-foreground" onClick={() => setSelection({ kind: "trial" })}>Choose free trial</Button>
                  </CardContent>
                </Card>
                {plansQuery.data?.map((plan) => (
                  <Card key={plan.id} className="glass transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-elevated">
                    <CardContent className="flex h-full flex-col p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div><h2 className="font-semibold tracking-tight">{plan.name}</h2><p className="mt-1 text-sm text-muted-foreground">{plan.duration_days} days</p></div>
                        {plan.badge_text && <Badge variant="secondary" className="shrink-0 rounded-full border border-primary/20 bg-primary/10 text-primary">{plan.badge_text}</Badge>}
                      </div>
                      <p className="mt-4 text-2xl font-bold">{qar(plan.price_qar)}</p>
                      {plan.description && <p className="mt-2 text-sm text-muted-foreground">{plan.description}</p>}
                      {!!featuresOf(plan).length && <ul className="mt-4 flex-1 space-y-2 border-t border-border pt-4">{featuresOf(plan).map((feature) => <li key={feature} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{feature}</span></li>)}</ul>}
                      <Button className="mt-5 w-full gradient-primary border-0 text-primary-foreground" onClick={() => setSelection({ kind: "plan", plan })}>Choose {plan.name}</Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
              {plansQuery.isPending && <p className="py-8 text-center text-sm text-muted-foreground">Loading available plans?</p>}
              <p className="text-center text-sm text-muted-foreground">Need a team or company plan? <Link to="/contact" className="font-medium text-primary hover:underline">Contact us</Link></p>
            </motion.div>
          ) : (
            <motion.div key="registration-form" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="mx-auto max-w-6xl">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 p-2.5">
                <div className="flex items-center gap-2"><Badge className="rounded-full gradient-primary border-0 text-primary-foreground">Selected</Badge><span className="text-sm font-medium">{selection.kind === "trial" ? "3-Day Free Trial" : `${selection.plan.name}  |  ${qar(selection.plan.price_qar)}`}</span></div>
                <Button type="button" variant="ghost" size="sm" onClick={() => { setSelection(null); setTransactionId(""); }}><ArrowLeft className="mr-1 h-4 w-4" /> Change plan</Button>
              </div>
              {paidSelection ? <div className="grid items-start gap-3 lg:grid-cols-2">
                <Card className="glass border-primary/20"><CardContent className="space-y-3 p-3 sm:p-4">
                  <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Payment details</h2><CreditCard className="h-4 w-4 text-primary" /></div>
                  <div className="rounded-lg border border-border bg-background/40 p-2.5"><p className="text-sm font-medium">{selectedPlan?.name}</p><p className="text-xl font-bold">{qar(selectedPlan?.price_qar ?? 0)}</p></div>
                  {paymentMethodsQuery.isPending && <p className="text-sm text-muted-foreground">Loading configured payment instructions…</p>}
                  {paymentMethodsQuery.isError && <p className="text-sm text-destructive">Unable to load payment instructions. Contact us before paying.</p>}
                  {paymentMethodsQuery.data?.length ? <CheckoutPaymentSelector methods={paymentMethodsQuery.data} selectedMethodId={paymentMethodId} onMethodChange={setPaymentMethodId}                   planAmount={paidSelection ? selectedPlan.price_qar : 0} onAmountChange={setPaymentAmount} onCouponChange={(code) => setCouponCode(code ?? "")} /> : !paymentMethodsQuery.isPending && !paymentMethodsQuery.isError && <p className="text-sm text-destructive">No active payment methods are configured. Contact us before submitting.</p>}
                  <p className="text-xs text-muted-foreground">Pay the exact plan amount, then enter your transaction reference.</p>
                </CardContent></Card>
                {registrationForm}
              </div> : registrationForm}
            </motion.div>
          )}
        </AnimatePresence>
        <p className="mt-6 text-center text-sm text-muted-foreground">Already approved? <Link to="/login" className="font-medium text-primary hover:underline">Sign in</Link></p>
      </div>
    </div>
  );
}
