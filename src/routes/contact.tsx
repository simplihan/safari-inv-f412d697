import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Building2, CheckCircle2, Loader2, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitCorporateInquiry } from "@/lib/corporate-inquiries.functions";

export const Route = createFileRoute("/contact")({
  head: () => ({ meta: [
    { title: "Corporate plans & contact | Break Pulse" },
    { name: "description", content: "Talk with Break Pulse about company plans and workforce activity tracking." },
  ] }),
  component: CorporateContact,
});

const initialForm = { company_name: "", contact_name: "", email: "", whatsapp: "", expected_users: "", message: "" };

function CorporateContact() {
  const submit = useServerFn(submitCorporateInquiry);
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof initialForm) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await submit({ data: form });
      setForm(initialForm);
      toast.success(result.emailNotified ? "Inquiry sent. Our team will contact you soon." : "Inquiry saved. Our team will follow up soon.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to send your inquiry. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-2.5rem)] px-3 py-3 sm:px-6 sm:py-4">
      <div className="mx-auto grid w-full max-w-5xl gap-4 lg:min-h-[calc(100dvh-5rem)] lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
        <section className="space-y-3 py-1 sm:space-y-4 lg:py-2">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><Building2 className="h-5 w-5 text-primary" /><span className="font-semibold text-foreground">Break Pulse</span></Link>
          <div><BadgeLine /><h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Corporate plans for teams</h1><p className="mt-3 leading-relaxed text-muted-foreground">Tell us about your company and team. We?ll help you choose the right setup for staff activity tracking, approvals, and reporting.</p></div>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-primary" /><a href="mailto:harendra@simplihan.com" className="hover:text-primary">harendra@simplihan.com</a></p>
            <p className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-primary" /><a href="https://wa.me/97477707912" target="_blank" rel="noreferrer" className="hover:text-primary">WhatsApp: +974 7770 7912</a></p>
          </div>
          <p className="text-sm text-muted-foreground">Already have an account? <Link to="/login" className="font-medium text-primary hover:underline">Sign in</Link></p>
        </section>
        <Card className="glass-strong rounded-2xl">
          <CardContent className="p-4 sm:p-5">
            <h2 className="text-xl font-semibold tracking-tight">Contact our team</h2>
            <p className="mt-1 text-sm text-muted-foreground">All fields are required. Your inquiry is saved for follow-up.</p>
            <form onSubmit={onSubmit} className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="company-name">Company name</Label><Input id="company-name" required maxLength={200} autoComplete="organization" value={form.company_name} onChange={set("company_name")} className="mt-1" /></div>
                <div><Label htmlFor="contact-name">Contact person</Label><Input id="contact-name" required maxLength={200} autoComplete="name" value={form.contact_name} onChange={set("contact_name")} className="mt-1" /></div>
                <div><Label htmlFor="contact-email">Email address</Label><Input id="contact-email" type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={set("email")} className="mt-1" /></div>
                <div><Label htmlFor="contact-whatsapp">WhatsApp number</Label><Input id="contact-whatsapp" type="tel" required pattern="\+[1-9][0-9]{7,14}" title="Use international format, such as +97412345678" placeholder="+97412345678" value={form.whatsapp} onChange={set("whatsapp")} className="mt-1" /><span className="mt-1 block text-xs text-muted-foreground">Include country code, for example +974.</span></div>
                <div className="col-span-2"><Label htmlFor="expected-users">Team size / expected users</Label><Input id="expected-users" required maxLength={100} placeholder="e.g. 25 or 25–50" value={form.expected_users} onChange={set("expected_users")} className="mt-1 h-9" /></div>
                <div className="col-span-2"><Label htmlFor="requirements">Message / requirements</Label><Textarea id="requirements" required minLength={1} maxLength={5000} rows={3} placeholder="Tell us about your team, preferred plan, or questions." value={form.message} onChange={set("message")} className="mt-1 min-h-20" /></div>
              </div>
              <Button type="submit" disabled={busy} className="w-full gradient-primary border-0 text-primary-foreground">{busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending inquiry?</> : "Send corporate inquiry"}</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function BadgeLine() {
  return <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-medium text-primary"><CheckCircle2 className="h-3.5 w-3.5" />Company and team support</span>;
}
