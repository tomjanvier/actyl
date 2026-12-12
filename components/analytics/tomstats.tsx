"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { analyticsPage, analyticsPayload, TOMSTATS_ORIGIN } from "@/lib/tomstats";

let anonymousSession: string | undefined;

/** Send only fixed section labels. No vendor code runs against CRM documents. */
export function TomStats() {
  const pathname = usePathname();
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (window.location.hostname !== "actyl.org") return;
    const update = () => {
      const page = document.querySelector("[data-tomstats-404]") ? "404" : analyticsPage(pathname);
      if (!page) { previous.current = null; return; }
      const key = `${pathname}:${page}`;
      if (previous.current === key) return;
      previous.current = key;
      anonymousSession ??= crypto.randomUUID();
      for (const payload of analyticsPayload(page, anonymousSession, navigator.webdriver)) {
        void fetch(`${TOMSTATS_ORIGIN}/api/event`, {
          method: "POST", headers: { "Content-Type": "text/plain" },
          body: JSON.stringify(payload), credentials: "omit", referrerPolicy: "no-referrer",
          keepalive: true,
        }).catch(() => { /* Analytics never blocks the application. */ });
      }
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);
  return null;
}
