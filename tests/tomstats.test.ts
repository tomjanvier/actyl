import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyticsPage, analyticsPayload, ANALYTICS_PAGES } from "../lib/tomstats";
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

test("collector receives only fixed section labels and a tab-local random session", () => {
  for (const page of ANALYTICS_PAGES) {
    const events = analyticsPayload(page, "random-tab-session", true);
    assert.equal(events.length, page === "404" ? 2 : 1);
    for (const event of events) {
      assert.equal(event.p, `/tomstats/${page}`);
      assert.equal(event.h, "actyl.org");
      assert.equal(event.sid, "random-tab-session");
      assert.equal(event.wd, 1);
      assert.doesNotMatch(JSON.stringify(event), /person@|secret-token|private-id/);
    }
  }
  assert.deepEqual(analyticsPayload("person@example.test" as typeof ANALYTICS_PAGES[number], "tab"), []);
  const errorEvent = analyticsPayload("404", "tab")[1];
  assert.ok(errorEvent && "en" in errorEvent);
  assert.equal(errorEvent.en, "404");
});

test("retired iframe no longer loads external tracking code", async () => {
  const response = await GET();
  assert.equal(response.status, 410);
  assert.equal(await response.text(), "");
});

test("collector excludes referrers, credentials, query strings and external scripts", () => {
  const source = readFileSync("components/analytics/tomstats.tsx", "utf8");
  assert.doesNotMatch(source, /<script|<iframe|useSearchParams|location\.search|location\.hash|sessionStorage|localStorage/);
  assert.match(source, /credentials: "omit", referrerPolicy: "no-referrer"/);
  assert.match(source, /hostname !== "actyl.org"/);
  assert.match(readFileSync("app/not-found.tsx", "utf8"), /data-tomstats-404/);
});
