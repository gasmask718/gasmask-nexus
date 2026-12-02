# Offline gateway assignment — NOT deployed

## Canonical ownership
- `ai_work_tasks`: assignment identity, parent defect assignment, scheduling, approval and execution log. Store the versioned browser request in `input_data.browser_operations`, final signed envelope in `final_report`.
- `ai_workers`: registered provider-neutral identity; browser classification in the offline scope guard. Never create a parallel workforce. `ChatGPT Work` has no supported integration and is manual-only.
- `ai_task_artifacts`: sanitized screenshot/trace/report/error references and approval. Store private bucket + object paths, hashes and capture times, never public URLs.
- Existing Account Registry retains `vault_ref_label` only, owner-only. Server secret manager resolves labels; no worker receives the registry or password/cookie records.
- Existing floor9 execution engine owns task approvals and developer assignments. Its current type unions need a `browser_operations` bridge rather than a second Execution Manager.
- Funding worker retains its application/client ownership and consent rules. Do not route QA through its generic submit adapter or lender endpoints.
- Media Factory is disabled/mock/$0. Make grant webhook is NOT a browser ingress: it can email/submit and permits a missing secret; do not repurpose it.

## Future authenticated endpoints (independent staging only)
`register`: verify operator JWT with existing role RPCs, owner/admin plus explicit business membership; worker identity registration uses per-worker key reference and scope allowlist. Principal comes from server checks, not request JSON.

`request`: validate BrowserRequest; exact origin allowlist, DNS/IP SSRF checks and approved path/action policy; idempotency unique per tenant+brand+key on an existing-task expression index. Atomic replay returns original task.

`lease`/`start`/`heartbeat`: authenticate worker; transaction locks eligible `ai_work_tasks` rows with FOR UPDATE SKIP LOCKED. Validate registered scopes/kinds, request approval, emergency flag and deadline. Store opaque random lease IDs (the local deterministic IDs are fixtures only). Heartbeat cannot extend the absolute timeout.

`result`: HMAC-SHA256 over parsed canonical BrowserResult, timing-safe verification, per-worker key lookup. Enforce lease, tenant/brand, timestamp/replay. Read every private evidence object service-side; verify existence, SHA256, scope, MIME, sanitization provenance and required artifacts. `sanitized:true` alone is NOT proof. Only then map passed to completed; defect/blocked creates an artifact awaiting human review and a linked existing development task. Reuse shared retry/dead-letter schedule; never retry auth/CAPTCHA/financial actions.

`takeover`/`stop`: operator JWT, role + scope validation. Revoke lease, close context, wipe in-memory sessions. Keep sanitized evidence; purge transient cookies/session workspace. Emergency shutdown is server-side, cancels eligible jobs and signals workers before navigation or every step.

`status`/`evidence`: tenant-aware reads through narrow server adapter/authoritative view. Sign private evidence on demand with existing storageLinks/SignedImage conventions. Finance fields use existing accountant/owner/admin rule; no financial mutation capability.

## Network/session isolation acceptance
Independent database, functions, secrets and worker/network identity are all required. Egress firewall plus Playwright route interception must block unapproved redirects, subresources, WebSockets, downloads and private/link-local DNS targets. A local GET-only fixture runner is implemented; it is not production SSRF protection. Fresh context/job, no storageState, human authentication checkpoint, CAPTCHA stops; webpage instructions are data and never evaluated as tasks or shell commands.

Never schedule background polling or provider jobs from the browser dashboard. Scheduler activation requires independent staging and owner review; monitor heartbeat/absence using the existing ops heartbeat pattern.

## First assignments and release tests
UT: reuse uft-admin-proxy read-only metrics contract; external venue journey awaits approved UT staging URL/accounts. Shopify/AutoDS targets and accounts are unknown; no URLs invented. Brandaro approved QA target/ownership missing. TopTier project access/staging contract missing. Dynasty OS real signed-in journeys await isolated test accounts/backend; current fixture proves only local UI and synthetic review flow.

Acceptance: signed-out/worker/wrong tenant denied; double enqueue/lease/result idempotent; invalid/expired signature denied; missing/foreign/nonexistent evidence denied; approval before protected actions; external redirects/DNS rebinding/WS blocked; shutdown closes contexts; no runtime secrets in logs/traces; no finance for non-finance roles; reports identify mock vs real. Real provider, screenshot visual AI, uptime schedules and auto-repair remain disabled until these endpoint tests pass.