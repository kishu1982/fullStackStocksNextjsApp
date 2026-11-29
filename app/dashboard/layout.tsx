"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import type { BrokerSession } from "@/lib/broker/tokenClient";

import { useBrokerConnection } from "@/hooks/useBrokerConnection";
import { useSessionGuard } from "@/hooks/useSessionGuard";

// Main Dashboard Layout
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // Pages that do NOT require broker authentication
  const publicDashboardRoutes = ["/dashboard/delta-pcr"];

  const isPublicRoute = publicDashboardRoutes.includes(pathname);

  // Skip broker authentication for public dashboard pages
  if (isPublicRoute) {
    return <>{children}</>;
  }

  // All other dashboard pages require broker authentication
  return <BrokerAuthenticatedLayout>{children}</BrokerAuthenticatedLayout>;
}

// Broker Authentication Layout
function BrokerAuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<BrokerSession | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      try {
        const response = await fetch("/api/broker/session", {
          cache: "no-store",
        });

        if (!response.ok) {
          window.location.href = "/login?error=session_expired";
          return;
        }

        const data = await response.json();

        if (!data?.authenticated || !data?.session) {
          window.location.href = "/login?error=session_expired";
          return;
        }

        if (!cancelled) {
          setSession(data.session);
        }
      } catch (error) {
        console.error("Dashboard session check failed:", error);

        if (!cancelled) {
          window.location.href = "/login?error=session_expired";
        }
      }
    }

    loadSession();

    return () => {
      cancelled = true;
    };
  }, []);

  // These hooks only run for authenticated dashboard pages
  useBrokerConnection(session);
  useSessionGuard(session);

  if (!session) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-slate-300">Authenticating Broker Session...</div>
      </div>
    );
  }

  return <>{children}</>;
}

// "use client";

// import { useEffect, useState } from "react";

// import type { BrokerSession } from "@/lib/broker/tokenClient";

// import { useBrokerConnection } from "@/hooks/useBrokerConnection";
// import { useSessionGuard } from "@/hooks/useSessionGuard";

// export default function DashboardLayout({
//   children,
// }: {
//   children: React.ReactNode;
// }) {
//   const [session, setSession] = useState<BrokerSession | null>(null);

//   useEffect(() => {
//     let cancelled = false;

//     async function loadSession() {
//       try {
//         const response = await fetch("/api/broker/session", {
//           cache: "no-store",
//         });

//         if (!response.ok) {
//           window.location.href = "/login?error=session_expired";
//           return;
//         }

//         const data = await response.json();

//         if (!data?.authenticated || !data?.session) {
//           window.location.href = "/login?error=session_expired";
//           return;
//         }

//         if (!cancelled) {
//           setSession(data.session);
//         }
//       } catch (error) {
//         console.error("Dashboard session check failed:", error);

//         if (!cancelled) {
//           window.location.href = "/login?error=session_expired";
//         }
//       }
//     }

//     loadSession();

//     return () => {
//       cancelled = true;
//     };
//   }, []);

//   useBrokerConnection(session);

//   useSessionGuard(session);

//   return <>{children}</>;
// }
