"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { analyticsPage, type AnalyticsPage } from "@/lib/tomstats";

/** The vendor script runs only in an empty document with a fixed, safe URL.
 * It cannot observe CRM links, query strings, hashes or the parent referrer.
 * This also keeps its automatic SPA/WebMCP hooks outside the application.
 */
export function TomStats() {
  const pathname = usePathname();
  const [route, setRoute] = useState<{ pathname: string; page: AnalyticsPage | null } | null>(null);
  useEffect(() => {
    const update = () => {
      const page = window.location.hostname === "actyl.org"
        ? document.querySelector("[data-tomstats-404]") ? "404" : analyticsPage(pathname)
        : null;
      setRoute(previous => previous?.pathname === pathname && previous.page === page
        ? previous : { pathname, page });
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);

  if (!route?.page || route.pathname !== pathname) return null;
  return <iframe key={pathname} src={`/tomstats/${route.page}`} title="Statistiques de fréquentation"
    hidden aria-hidden="true" tabIndex={-1} referrerPolicy="no-referrer"
    sandbox="allow-scripts" />;
}
