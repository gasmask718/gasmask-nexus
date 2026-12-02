# Browser Workforce — read-only worker lane (offline, continues 38ee4e8b8)

Status: LOCAL PROOF ONLY. No hosted worker is active. Nothing scheduled, deployed, published or written to the live database.

## Two lanes
| Lane | Kinds | Gate |
|---|---|---|
| Read-only operational | visual, uptime, errors, evidence, regression, research | `readOnlyWorkerPolicy.ts`: GET/HEAD only on approved public origins |
| Transaction testing | journey (submit), shopify, supplier | unchanged: verified isolated staging + owner approval (`actionAllowed`, `activationBlockers`); Shopify read-only scope + owner approval |

## Read-only policy (`src/lib/integrations/readOnlyWorkerPolicy.ts`)
Blocked, with reason codes: non-GET/HEAD, request bodies, credentials in URL, Authorization/Cookie/API-key headers, private/loopback/link-local/metadata/encoded IPs (SSRF), plain http, unapproved (cross-) origins, auth paths, checkout/cart/pay paths, sensitive downloads (csv/xlsx/pdf/zip/sql/env/key…), token/secret query strings, redirect chains > 3 hops or with any unsafe hop. Actions limited to navigate/screenshot/inspect/check_links; fill, submit, login, download, checkout, external writes are refused. Host must also re-check resolved IPs at connect time (DNS rebinding).

## Signed results + replay protection
HMAC-SHA256 over `v1\nworker\nnonce\nissued_at\nbody`; verifier rejects BAD_SIGNATURE, STALE (>5 min), FUTURE (>30 s), REPLAY (nonce seen). Key comes from the secret manager (`BROWSER_WORKER_SIGNING_KEY`, not yet created), never chat.

## Make.com
`makeStatusPayload`: event, idempotency key, task id, status, evidence hashes, blocked reason codes, result hash. No URLs, page text, screenshots or personal data. Not sent anywhere: no browser-results webhook exists yet.

## Configuration
- `approvedOrigins`: exact origins the owner approves for inspection.
- `allowLoopbackForLocalProof`: true only in the local proof script.
- `maxRedirects` (default 3).
- Run the proof: `BROWSER_PROOF_CHROMIUM=<path to chromium> bun scripts/browser-worker-readonly-proof.ts`
  (synthetic pages on 127.0.0.1:4100; writes `docs/audits/browser-worker-proof/result.json` + `home.png`).

## Test evidence (2026-12-02)
- `readOnlyWorkerPolicy.test.ts`: 10/10 pass.
- Local proof: 10 checks pass (home 200, broken link found via HEAD, redirect chain safe, submit/checkout refused, metadata SSRF fetch blocked, third-party tracker blocked, POST blocked, zero writes reached the server); signature verified; replay rejected.

## Media Factory + marketing handoff (no outbound calls)
- Media Factory stays `MEDIA_FACTORY_DEFAULTS` (disabled, mock, $0) in `contracts.ts`. A read-only worker's evidence hash can be attached to a `MediaJobRequest` as a reference asset for UT venue previews (camera-movement-only, owner approval), via the existing contract — no new tables.
- Marketing: read-only results feed existing PR approval (`prCanSend` requires owner approval) and Dynasty Connect campaigns only as status/hash events; no calls/texts are triggered by workers.
- Needed from owner before anything goes live: isolated staging copy, worker signing key, Make browser-results webhook, Shopify read-only connection, list of approved origins.
