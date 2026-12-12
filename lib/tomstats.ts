/** Only these labels can cross the analytics boundary. Never return user input. */
export const ANALYTICS_PAGES = [
  "home", "sign-in", "sign-up", "contacts", "contact", "contact-relations",
  "campaigns", "campaign", "campaign-signatures", "campaign-emails",
  "campaign-kanban", "campaign-mobilization", "lists", "settings", "tasks",
  "events", "supporters", "presidentielle", "campaign-teams", "admin",
  "admin-support", "admin-propositions", "public-event", "public-petition",
  "public-association", "public-campaign", "embedded-list", "404",
] as const;
export type AnalyticsPage = (typeof ANALYTICS_PAGES)[number];

const STATIC_PAGES: Record<string, AnalyticsPage> = {
  "/": "home", "/sign-in": "sign-in", "/sign-up": "sign-up",
  "/contacts": "contacts", "/campaigns": "campaigns", "/lists": "lists",
  "/settings": "settings", "/tasks": "tasks", "/events": "events",
  "/supporters": "supporters", "/presidentielle": "presidentielle",
  "/campaign-teams": "campaign-teams", "/admin": "admin",
  "/admin/support": "admin-support", "/admin/propositions": "admin-propositions",
};

export function analyticsPage(pathname: string): AnalyticsPage | null {
  // Unknown routes, API/OAuth and invitation tokens are excluded by default.
  const exact = Object.hasOwn(STATIC_PAGES, pathname) ? STATIC_PAGES[pathname] : null;
  if (exact) return exact;
  if (/^\/contacts\/[^/]+$/.test(pathname)) return "contact";
  if (/^\/contacts\/[^/]+\/relations$/.test(pathname)) return "contact-relations";
  if (/^\/campaigns\/[^/]+$/.test(pathname)) return "campaign";
  for (const section of ["signatures", "emails", "kanban", "mobilization"] as const) {
    if (new RegExp(`^/campaigns/[^/]+/${section}$`).test(pathname)) return `campaign-${section}`;
  }
  if (/^\/e\/[^/]+$/.test(pathname)) return "public-event";
  if (/^\/p\/[^/]+$/.test(pathname)) return "public-petition";
  if (/^\/association\/[^/]+$/.test(pathname)) return "public-association";
  if (/^\/association\/[^/]+\/[^/]+$/.test(pathname)) return "public-campaign";
  if (/^\/embed\/list\/[^/]+$/.test(pathname)) return "embedded-list";
  return null;
}

export const TOMSTATS_ORIGIN = "https://traks-collect.tckgrg9ytv.workers.dev";
// Public install key supplied by TomStats, never an API token.
export const TOMSTATS_SITE_KEY = "pb_live_pc1bov4jk91gxhy3h7pl180l";

/** Minimal collector protocol, matching the official tracker. Session is random,
 * tab-local and never connected to the authenticated user or persisted. */
export function analyticsPayload(page: AnalyticsPage, session: string, webdriver = false) {
  if (!ANALYTICS_PAGES.some(p => p === page)) return [];
  const base = { s: TOMSTATS_SITE_KEY, p: `/tomstats/${page}`, h: "actyl.org", sid: session,
    ...(webdriver ? { wd: 1 } : {}) };
  return [
    { ...base, t: "pageview", r: "" },
    ...(page === "404" ? [{ ...base, t: "event", en: "404", ep: JSON.stringify({ path: "/tomstats/404" }), ev: 0 }] : []),
  ];
}
