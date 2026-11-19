import {
  isRouteErrorResponse,
  Links,
  Meta,
  Navigate,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
} from "react-router";

import type { LinksFunction } from "react-router";
import OnboardingSlideshow from "~/components/onboarding/OnboardingSlideshow";
import { OnboardingTourProvider } from "~/components/onboarding/OnboardingTourContext";
import "./app.css";
import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "~/lib/utils";
import ResponsiveNavigation from "./layout/ResponsiveNavigation";
import { getSidebarItems, getBottomBarItems } from "./layout/navigationItems";
import { isInternalPage } from "./layout/pathUtils";
import { useAuth } from "./components/auth/AuthContext";
import AppTopBar from "./components/capture/AppTopBar";
import StaleBuildNotice from "./components/rhythm/StaleBuildNotice";
import { useApi } from "./api/useApi";
import { ENSURE_RHYTHM } from "./api/queries";
import { toLocalDateString } from "./utils/dateUtils";

export function ProtectedAppLayout() {
  const { t } = useTranslation();
  const { isAuthenticated, ready } = useAuth();
  const location = useLocation();
  const { call } = useApi();

  const publicRoutes = ["/login", "/register"];
  const isPublic = publicRoutes.includes(location.pathname);

  // Session rhythm (build plan §5 SR2, AC-1): the first page of any kind, of
  // any kind, sets the switch date. Idempotent and gathering-locked on the
  // server (`ensureRhythm`), so StrictMode's double mount effect is harmless —
  // no client guard is added here, since one would also hide a real failure.
  useEffect(() => {
    if (isAuthenticated && ready) {
      call({ query: ENSURE_RHYTHM, variables: { todayKey: toLocalDateString(new Date()) } });
    }
  }, [isAuthenticated, ready, call]);

  if (!ready) return null; // wait for hydration

  if (!isAuthenticated && !isPublic) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const internal = isInternalPage(location.pathname);
  const onSession = (location.pathname.replace(/\/$/, "") || "/") === "/session";
  // The first-run tour is about the productivity system — goals, intervals, the
  // daily rituals. Over a tool it is an interruption, and over a timed drill it
  // is an interruption with the clock already running behind it. Every tool has
  // its own intro, so the tour waits until the learner is somewhere it applies.
  const tourSuppressed = location.pathname.startsWith("/tools");
  return (
    // The provider spans both the tour and the <Outlet />, so the module intros
    // rendered by pages can wait for the tour to clear.
    <OnboardingTourProvider enabled={isAuthenticated}>
    {isAuthenticated && <OnboardingSlideshow suppressed={tourSuppressed} />}
    <div className="flex h-screen flex-col md:flex-row">
      {/* /session is its own page (§4.4, SR6): no navigation. */}
      {!onSession && (
        <ResponsiveNavigation
          sidebarItems={getSidebarItems(t)}
          bottomBarItems={getBottomBarItems(t)}
          hideBottomBar={internal}
        />
      )}
      <div className={cn("flex-1 flex flex-col min-h-0", !internal && "pb-16")}>
        {/* AC-23: the add control and N, on every protected page, never on sign-in.
            On /session no bar is drawn, but N and the sheet stay (AC-73). */}
        {isAuthenticated && !isPublic && <AppTopBar barless={onSession} />}
        <Outlet />
      </div>
    </div>
    </OnboardingTourProvider>
  );
}

// export default function App() {
//   console.log('app')
//   return (
//     <AuthProvider>
//       <ProtectedAppLayout />
//     </AuthProvider>
//   );
// }

export const links: LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap",
  },
];

// {/* <link rel="manifest" href="/manifest.json" /> */}
export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <StaleBuildNotice />
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export function ErrorBoundary({ error }: { error: unknown }) {
  const { t } = useTranslation();
  let message = t("common.oops");
  let details = t("common.unexpectedError");
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? t("common.notFound")
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="pt-16 p-4 container mx-auto">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full p-4 overflow-x-auto">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
