import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { ArrowRight, Activity, Building2, Check, Clock, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({ meta: [
    { title: "Break Pulse | Staff Activity Tracking" },
    { name: "description", content: "Break Pulse brings staff breaks, activity monitoring and team approvals together." },
    { property: "og:title", content: "Break Pulse | Staff Activity Tracking" },
    { property: "og:description", content: "Break Pulse brings staff breaks, activity monitoring and team approvals together." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
});

const features = [
  { icon: Clock, title: "Multi-out tracking", desc: "Track breaks, meetings, and time away with clear durations." },
  { icon: Users, title: "Live team view", desc: "See current activity across your team as it happens." },
  { icon: ShieldCheck, title: "Approval workflow", desc: "Review access requests with role-based controls." },
];

function Landing() {
  return (
    <div className="flex min-h-[calc(100dvh-2.5rem)] flex-col overflow-x-hidden">
      <header className="container mx-auto flex w-full items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
        <Link to="/" className="flex items-center gap-2" aria-label="Break Pulse home">
          <div className="grid h-9 w-9 place-items-center rounded-xl gradient-primary shadow-sm"><Activity className="h-5 w-5 text-primary-foreground" /></div>
          <span className="text-base font-semibold tracking-tight sm:text-lg">Break Pulse</span>
        </Link>
        <nav aria-label="Public navigation" className="flex items-center gap-1 sm:gap-2">
          <Button asChild variant="ghost" size="sm"><Link to="/contact">Contact us</Link></Button>
          <Button asChild variant="ghost" size="sm"><Link to="/login">Sign in</Link></Button>
          <Button asChild size="sm" className="gradient-primary border-0 text-primary-foreground sm:h-9 sm:px-4"><Link to="/register">Request access</Link></Button>
        </nav>
      </header>

      <main className="container mx-auto flex w-full flex-1 flex-col justify-center px-4 pb-5 pt-4 sm:px-6 sm:pt-6">
        <section className="text-center">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} className="mx-auto max-w-4xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-border glass px-3 py-1 text-xs font-medium text-muted-foreground sm:px-4 sm:py-1.5">
              <span className="h-2 w-2 rounded-full bg-success animate-pulse" /> Live realtime tracking
            </span>
            <h1 className="mt-4 text-4xl font-bold tracking-tight sm:mt-5 sm:text-5xl lg:text-6xl xl:text-7xl">
              Break & activity tracking, <span className="text-gradient">in real time.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-3xl text-sm text-muted-foreground sm:mt-5 sm:text-base lg:text-lg">
              Keep breaks, meetings, approvals, and team activity organized in one clear workforce platform.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5 sm:mt-8 sm:gap-3">
              <Button asChild className="gradient-primary border-0 text-primary-foreground shadow-lg"><Link to="/login">Sign in</Link></Button>
              <Button asChild variant="outline"><Link to="/register">Request access <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
              <Button asChild variant="outline" className="group rounded-xl border-primary/30 bg-primary/5 text-primary shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/10 hover:text-primary hover:shadow-elevated">
                <Link to="/contact"><Building2 className="mr-2 h-4 w-4 transition-transform group-hover:scale-105" />Corporate Sales</Link>
              </Button>
            </div>
          </motion.div>
        </section>

        <section aria-label="Free plan and platform features" className="mt-7 grid gap-3 sm:mt-9 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          <motion.article initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="glass flex flex-col rounded-2xl border-primary/30 bg-primary/5 p-4 text-left shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-2"><div><h2 className="text-sm font-semibold sm:text-base">Free Plan</h2><p className="mt-1 text-xs text-muted-foreground">3-Day Trial</p></div><span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">FREE</span></div>
            <p className="mt-3 text-2xl font-bold tracking-tight">QAR 0</p>
            <p className="mt-1 flex-1 text-xs leading-relaxed text-muted-foreground">Expires after three calendar days, starting after your request is approved.</p>
            <Button asChild size="sm" className="mt-3 w-full gradient-primary border-0 text-primary-foreground"><Link to="/register"><Check className="mr-2 h-4 w-4" />Start free trial</Link></Button>
          </motion.article>
          {features.map(({ icon: Icon, title, desc }, index) => (
            <motion.article key={title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 * index + 0.12 }} className="glass flex items-start gap-4 rounded-2xl p-4 text-left sm:p-5">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl gradient-primary shadow-sm ring-1 ring-primary/20"><Icon className="h-5 w-5 text-primary-foreground" /></div>
              <div className="min-w-0 flex-1"><h2 className="text-sm font-semibold sm:text-base">{title}</h2><p className="mt-1 text-xs text-muted-foreground sm:text-sm">{desc}</p></div>
            </motion.article>
          ))}
        </section>
      </main>
    </div>
  );
}
