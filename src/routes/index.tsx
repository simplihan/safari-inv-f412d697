import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { ArrowRight, Activity, Clock, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({ meta: [
    { title: "Pulse Safari | Staff Activity Tracking" },
    { name: "description", content: "Pulse Safari brings staff breaks, activity monitoring and team approvals together." },
    { property: "og:title", content: "Pulse Safari | Staff Activity Tracking" },
    { property: "og:description", content: "Pulse Safari brings staff breaks, activity monitoring and team approvals together." },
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
        <Link to="/" className="flex items-center gap-2" aria-label="Pulse Safari home">
          <div className="grid h-9 w-9 place-items-center rounded-xl gradient-primary shadow-sm"><Activity className="h-5 w-5 text-primary-foreground" /></div>
          <span className="text-base font-semibold tracking-tight sm:text-lg">Pulse Safari</span>
        </Link>
        <nav aria-label="Public navigation" className="flex items-center gap-1 sm:gap-2">
          <Button asChild variant="ghost" size="sm"><Link to="/contact">Corporate</Link></Button>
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
              <Button asChild variant="ghost"><Link to="/contact">Contact sales</Link></Button>
            </div>
          </motion.div>
        </section>

        <section aria-label="Platform features" className="mt-7 grid gap-3 sm:mt-9 sm:grid-cols-3 sm:gap-4">
          {features.map(({ icon: Icon, title, desc }, index) => (
            <motion.article key={title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 * index + 0.12 }} className="glass flex items-center gap-3 rounded-2xl p-3 text-left sm:items-start sm:gap-0 sm:p-4">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl gradient-primary sm:h-10 sm:w-10"><Icon className="h-4 w-4 text-primary-foreground sm:h-5 sm:w-5" /></div>
              <div className="sm:ml-0 sm:mt-3"><h2 className="text-sm font-semibold sm:text-base">{title}</h2><p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{desc}</p></div>
            </motion.article>
          ))}
        </section>
      </main>
    </div>
  );
}
