import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyticsPage, ANALYTICS_PAGES } from "../lib/tomstats";
import { GET } from "../app/tomstats/[page]/route";

test("analytics maps business routes to fixed labels and excludes tokens, APIs and unknown routes", () => {
  const cases: Record<string, string | null> = {
    "/": "home", "/sign-in": "sign-in", "/contacts": "contacts",
    "/contacts/person@example.test": "contact", "/contacts/secret-id/relations": "contact-relations",
    "/campaigns/private-id/mobilization": "campaign-mobilization",
    "/association/private-org/private-campaign": "public-campaign",
    "/embed/list/private-list": "embedded-list", "/p/private-slug": "public-petition",
    "/e/private-event": "public-event", "/admin/support": "admin-support",
    "/invite/secret-token": null, "/api/auth/act/callback": null,
    "/oauth/authorize": null, "/unknown/person@example.test": null,
    "/contacts/private/unknown": null, "/constructor": null, "/404": null,
  };
  for (const [pathname, expected] of Object.entries(cases)) {
    assert.equal(analyticsPage(pathname), expected, pathname);
  }
});

test("analytics document includes official snippet only on approved host and fixed routes", async () => {
  for (const page of ANALYTICS_PAGES) {
    const response = await GET(new Request(`https://actyl.org/tomstats/${page}`), { params: Promise.resolve({ page }) });
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /<head>.*<script defer data-site=/);
    assert.equal(html.includes(" data-404"), page === "404");
    assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
    assert.match(response.headers.get("Content-Security-Policy")!, /sandbox allow-scripts$/);
    assert.doesNotMatch(html, /person@example|private-id|secret-token/);
  }
  for (const [url, page] of [
    ["https://preview.example/tomstats/home", "home"],
    ["https://actyl.org/tomstats/home?email=person@example.test", "home"],
    ["https://actyl.org/tomstats/person@example.test", "person@example.test"],
    ["https://actyl.org/tomstats/%3Cscript%3E", "<script>"],
  ] as const) {
    const response = await GET(new Request(url), { params: Promise.resolve({ page }) });
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "");
  }
});

test("vendor is confined to an opaque, referrer-free iframe and the 404 template is marked", () => {
  const source = readFileSync("components/analytics/tomstats.tsx", "utf8");
  assert.match(source, /sandbox="allow-scripts"/);
  assert.doesNotMatch(source, /allow-same-origin|useSearchParams|location\.search|location\.hash/);
  assert.match(source, /referrerPolicy="no-referrer"/);
  assert.match(source, /route\.pathname !== pathname/);
  assert.match(readFileSync("app/not-found.tsx", "utf8"), /data-tomstats-404/);
  assert.match(readFileSync("proxy.ts", "utf8"), /"X-Frame-Options", "SAMEORIGIN"/);
});
