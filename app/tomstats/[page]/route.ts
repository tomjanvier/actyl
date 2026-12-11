import { ANALYTICS_PAGES, TOMSTATS_ORIGIN, TOMSTATS_SITE_KEY } from "@/lib/tomstats";

export async function GET(request: Request, context: { params: Promise<{ page: string }> }) {
  const { page } = await context.params;
  const url = new URL(request.url);
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": `default-src 'none'; script-src 'unsafe-inline' ${TOMSTATS_ORIGIN}; connect-src ${TOMSTATS_ORIGIN}; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts`,
  };
  // Reject arbitrary labels, query strings and preview/foreign hosts before loading anything.
  if (url.hostname !== "actyl.org" || url.search || !ANALYTICS_PAGES.some(p => p === page)) {
    return new Response("", { status: 404, headers });
  }
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Statistiques</title><script>window.traks=window.traks||function(){(window.traks.q=window.traks.q||[]).push(arguments)}</script><script defer data-site="${TOMSTATS_SITE_KEY}"${page === "404" ? ' data-404' : ''} src="${TOMSTATS_ORIGIN}/t.js"></script></head><body></body></html>`, { headers });
}
