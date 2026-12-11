# TomStats analytics boundary

The official Actyl snippet is installed in `app/tomstats/[page]/route.ts`.
The root layout mounts `components/analytics/tomstats.tsx`, which loads that
empty document in a hidden sandboxed iframe on **actyl.org only**.
The public install key is not an API credential.

## Privacy

`lib/tomstats.ts` maps supported routes to fixed section labels. For example,
`/contacts/<id>` becomes `/tomstats/contact`; public campaign slugs and embed
IDs are also replaced. Only the pathname enters this mapping: query strings,
searches and fragments are never forwarded. API, OAuth, invitation and unknown
routes are excluded. The 404 template supplies a marker; its isolated document
uses `data-404` and the fixed `/tomstats/404` path, never the missing URL.

The iframe has `referrerPolicy="no-referrer"` and `sandbox="allow-scripts"`.
The response adds a matching CSP sandbox, restricts network access to the
collector, forbids forms and is framed only by this origin. There are no links
or WebMCP tools inside the document. The vendor's automatic outbound-link,
download and WebMCP listeners cannot observe the application. No custom events
or business properties are forwarded. The vendor cannot read the parent DOM,
URL, storage or session. Preview/foreign hosts and iframe query strings return
an empty 404 without a script.

## Deliberate limits

The opaque sandbox denies sessionStorage: the vendor falls back to an in-memory
session per iframe. **Session counts, bounce rates and inter-page funnels are
therefore not reliable across navigations.** Section pageviews remain available;
a new contact opening remounts the iframe even if its category is unchanged.
UTM attribution, original referrers, outbound links and downloads are omitted.

TomStats still receives ordinary network metadata (IP, user agent) through its
collector. This integration does not claim that all analytics are anonymous.
Unknown future pages are excluded until explicitly reviewed. The generic 404
metric cannot identify a broken private URL. No tracking is installed in native
applications.

`act.plaidact.org` is a separate Act SSO application and is not deployed by this
repository; its own install key must be used by that application's owner.
