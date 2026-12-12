# TomStats analytics boundary

The root layout mounts `components/analytics/tomstats.tsx` on **actyl.org only**.
It sends minimal pageviews directly to the collector from the allowed site origin.
`lib/tomstats.ts` holds the public install key returned by the TomStats MCP and
builds the reduced payload using the official tracker protocol. No vendor script
runs against application documents. The public install key is not an API credential.

## Privacy

Supported routes map to fixed section labels. `/contacts/<id>` becomes
`/tomstats/contact`; public campaign slugs and embed IDs are also replaced.
Query strings, searches, fragments and original referrers are never forwarded.
API, OAuth, invitation and unknown routes are excluded. The 404 template supplies
a marker; the integration emits a pageview and equivalent `404` event with the
fixed `/tomstats/404` path, never the missing URL.

Requests use `credentials: "omit"` and `referrerPolicy: "no-referrer"`.
No external code can attach automatic outbound-link, download or WebMCP listeners.
No business properties or authenticated user identifiers are sent. The session
identifier is random, tab-local, held only in memory and unrelated to the account.
Preview and foreign hosts do not collect. Duplicate renders of the same route
are ignored, while a different contact still produces a section pageview.

The initial opaque iframe design was rejected by the collector's Origin check
(HTTP 403). Its endpoint now returns an empty 410 and loads no script. The direct
pageview integration uses the configured allowed actyl.org origin without
relaxing the collector's origin policy.

## Verification and deliberate limits

29 automated tests cover route normalization, payloads, the retired endpoint and
privacy controls. Production browser checks returned HTTP 200 from the collector
on sign-in (including synthetic query values) and twice on the 404 page.
TomStats MCP bot statistics confirm the verification visits. Automated visits
are excluded from the human dashboard and custom-event reports; no real-human
visit or authenticated production journey was used in this verification.

Session counts reset on full reload. Engagement duration, UTM attribution,
original referrers, outbound links and downloads are deliberately omitted.
The reduced collector protocol must be checked when TomStats changes it.
TomStats still receives ordinary network metadata (IP, user agent); this
integration does not claim that all analytics are anonymous. Unknown future
pages require explicit review. Generic 404 metrics cannot identify a private
broken URL. No tracking is installed in native applications.

`act.plaidact.org` is the separate Act SSO application (tomjanvier/Act), not deployed
by this repository. Its installation has been referred to the projects owner.
