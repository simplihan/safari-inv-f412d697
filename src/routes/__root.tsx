import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, Link, createRootRouteWithContext, useRouter, useRouterState, HeadContent, Scripts, type ErrorComponentProps } from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { AuthProvider } from "@/hooks/use-auth";
import { Toaster } from "@/components/ui/sonner";
import { DeviceGate } from "@/components/device-gate";
import { ThemeProvider } from "@/hooks/use-theme";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "google-site-verification", content: "VHO3G5ISJlHjx4lNKpErxyJQBUhHMAqj_f6-roCmXPw" },
      { title: "Pulse Safari — Break & Activity Tracking" },
      {
        name: "description",
        content: "Real-time workforce break and external activity monitoring for modern Department.",
      },
      { property: "og:title", content: "Pulse Safari - Break & Activity Tracking" },
      { property: "og:description", content: "Realtime break and outside-activity tracking for modern teams." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "twitter:title", content: "Pulse Safari — Break & Activity Tracking" },
      { name: "twitter:description", content: "Realtime break and outside-activity tracking for modern teams." },
      {
        property: "og:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/211c6570-83b3-44a2-b408-84d8bfa1dfab/id-preview-cc582c5f--e3385a8f-325b-48ff-beb8-006d331f2aa2.lovable.app-1778735335230.png",
      },
      {
        name: "twitter:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/211c6570-83b3-44a2-b408-84d8bfa1dfab/id-preview-cc582c5f--e3385a8f-325b-48ff-beb8-006d331f2aa2.lovable.app-1778735335230.png",
      },
    ],
    links: [
      {
        rel: "icon",
        type: "image/x-icon",
        href: "/favicon.ico",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const hasAppSidebar = pathname.startsWith("/app") || pathname === "/subscriptions" || pathname === "/payments-admin";

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <DeviceGate>
            <div className="flex min-h-screen flex-col">
              <div className="flex-1">
                <Outlet />
              </div>
              {!hasAppSidebar && <footer className="flex min-h-10 shrink-0 flex-wrap items-center justify-center gap-x-2 border-t border-border bg-background/40 px-4 py-2 text-center text-xs text-muted-foreground">
                <span>Copyright © 2026 by Hsn</span><span aria-hidden="true">·</span><span>v1.0.0</span><span aria-hidden="true">·</span><Link to="/contact" className="font-medium text-primary hover:underline">Corporate inquiries</Link>
              </footer>}
            </div>
            <Toaster richColors position="top-right" />
          </DeviceGate>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
