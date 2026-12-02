# Dynasty Browser Operations — implementation evidence, Dec 2 2026

## Delivered, not activated
Local-only runnable contract model, signed worker-result adapter, mock worker, unmounted dashboard, responsive Playwright runner and offline backend assignments. No production routes, database rows, functions, secrets, schedules or integrations changed. No calls, texts, payments, provider generation or external website actions occurred.

### Actual audit evidence
- Source: `src/services/aiWorkforceEngine.ts`, `src/hooks/useAIWorkforce.ts`, `src/pages/ai/Workforce.tsx` already own workers/tasks; `src/services/floor9/executionEngine.ts` owns assisted approval/artifacts/development execution. No literal Execution Manager was located; this is the reusable equivalent.
- Read-only database schema and policy inspection confirmed `ai_work_tasks`, `ai_workers`, `ai_task_artifacts`, `automation_sessions` exist. Tasks already hold input/output, deadlines, parent IDs, approval and final reports. Current task/worker policies include broad authenticated reads/updates, so browser session data must not be written through them directly.
- `automation-worker/worker.ts`, `isolation.ts`, funding API: fresh contexts, client/job ownership, human checkpoints and purge. Funding generic adapter can submit real applications, so it remains untouched/disconnected from QA.
- `src/lib/accountRegistry.ts`, `src/pages/owner/BusinessAccountRegistry.tsx`, existing owner-only route: credential-reference metadata, not credentials; no duplication.
- Existing Make grant webhook can cause outbound actions and its missing-secret authentication is not fail-closed. It was audited only, not fixed or reused.
- Media Factory and cross-system retry/idempotency contracts already exist in `src/lib/integrations/contracts.ts`; reused retry schedule, retained disabled/mock Media Factory.
- Commerce Intelligence/Shopify/AutoDS named canonical engines were not located. Existing UT supplier reporting is a candidate, not evidence of a working commerce connector.

## Working local functionality
- Validated tenant+brand requests, exact-origin policy, zero-dollar spending, schedule/deadline, per-scope idempotency.
- Operator-only registration/requests, worker scopes/kinds, single lease, start transition, expiry recovery, five retries then failed/dead-letter.
- Server-adapter HMAC signing/timing-safe verification; freshness, task/lease ownership, replay/conflict checks and required private evidence manifest.
- Completion only with signed passing checks plus screenshot, trace, test report and error-log references; defect/authentication states go to human review. No automatic repairs.
- Local mock queue, viewport selector, evidence view and emergency stop. Synthetic paths and results are explicitly marked mock, never uploaded or claimed as real website proof.
- Playwright checks rendered UI, queue→lease→result, evidence, emergency stop and synthetic 25-guest booking review at desktop/tablet/390px. Fresh contexts, GET-only localhost network routing, no saved auth state. Actual screenshot/trace/report/error files and SHA256 manifest under `/tmp/browser/browser-operations/`.
- Basic deterministic visual checks: dimensions, nonblank pixels, DOM horizontal overflow. This is not AI screenshot interpretation. Local render timing is measured; external uptime/performance monitoring remains disabled.

## Files changed
1. `src/lib/integrations/browserOperations.ts`
2. `src/lib/integrations/browserOperationsMock.ts`
3. `src/lib/integrations/browserOperations.test.ts`
4. `automation-worker/browser-operations/signing.ts`
5. `src/components/browser-operations/BrowserOperationsDashboard.tsx`
6. `src/components/browser-operations/localDemo.tsx`
7. `scripts/browser-operations-local.py`
8. `docs/patches/browser-operations/demo.html`
9. `docs/patches/browser-operations/01_scope_guard.sql` — offline, not applied; partial safety boundary, not a deployable complete gateway
10. `docs/patches/browser-operations/edge-contract.md` — exact server assignments and acceptance criteria, not deployed functions
11. `docs/audits/BROWSER_OPERATIONS_IMPLEMENTATION.md`
12. `AGENTS.md`
13. `roadmap.md`

## Run locally
Verified results: **45/45 unit tests passed** (28 Browser Operations, 11 shared contracts, 6 Phase 3); **24/24 Playwright checks passed** (8 each desktop/tablet/mobile). Screenshots were visually reviewed at desktop and 390px; no horizontal overflow or runtime errors were observed. Latest automatic compilation log: **build OK**, 2026-12-02 00:33:06 UTC. No manual app build was run.

Dashboard: `http://localhost:8080/docs/patches/browser-operations/demo.html` (development only, unmounted from app navigation).

Tests: `bunx vitest run src/lib/integrations/browserOperations.test.ts src/lib/integrations/contracts.test.ts src/lib/integrations/phase3.test.ts --maxWorkers=2 --minWorkers=1`.

Browser: `python3 scripts/browser-operations-local.py --output /tmp/browser/browser-operations`.

## Isolation and blockers
Independent staging was **not verified**. Existing Cloud explicitly serves preview and published app together. Prior isolation audit records shared functions/secrets/network and possible draft database fallback; this run did not provision a draft or independently prove a new infrastructure boundary. Local safety is demonstrated by no network/database imports in the engine and a localhost-only runner; it does not claim a separately isolated Cloud backend.

Remaining implementation requires:
1. Independent staging database/functions/secrets and worker egress policy, no production fallback.
2. Server-authenticated registration, random lease IDs, atomic task claims, protected classification triggers, authoritative status reads, actual private object upload/hash/sanitization checks and signed evidence access. Local `sanitized:true` is a schema requirement, not proof of sanitization/existence.
3. Persistent schedule/heartbeat/absence alarms and server shutdown that closes worker sessions. Local in-memory scheduling is reference behavior, not a running scheduler.
4. Approved UT/Shopify/AutoDS/Brandaro/TopTier URLs/accounts/actions and isolated Dynasty OS test users. No target or credentials invented. No real six-business journey tested.
5. Optional visual AI/external provider contracts, explicit owner approval and spend settings; disabled now. ChatGPT Work remains independently operated/manual-only.
6. Existing Make and workforce security gaps must be addressed in isolated staging before reuse. No unrelated live policy changes made.

Credentials, account values and personal data are excluded from this report. Temporary fixture evidence can be regenerated; it is not persistent private Cloud evidence storage.
## Workforce activation (2026-12-02)
- Added `src/lib/integrations/browserWorkforce.ts`: 8 assignments (visual, journey, Shopify, supplier, errors, evidence, regression, monitoring) on the existing engine; each yields status, execution record, evidence, error report and approval state; Make.com payload (hashes/status only, idempotent); `activationBlockers()`.
- Staging still NOT isolated (drafts share functions/secrets and may fall back to the live DB), so no real workers registered, no schedules, no live writes.
- Owner-needed: independent staging backend; worker signing key; Make.com scenario webhook URL for browser results; Shopify store connection.
