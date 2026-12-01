# Phase 3 — Master Infrastructure Audit and Assignments

Read-only. No calls, texts, payments, generation, secret values or production writes. Nothing is rebuilt: AI Calling, the human Calling Army/dialer and Clipper Nation are kept as they are.

## Confirmed this turn
- 777 backend functions; 101 scheduled jobs are active.
- AI Calling: the call-ai-* governance chain (live gate, kill switch, canary, trust), brandaro-ai-caller, gasmask-ai-caller, Bland (bland-*, tt-/ut-trigger-bland-campaign). `ai_call_campaigns` has 0 rows, so nothing is running now.
- Human Calling Army: power-dialer-*, dialer-*, va-power-dialer, twilio-* call handlers. The power-dialer schedules stay off (memory: outreach switchboard).
- Clipper Nation: the console (`/os/clipper-nation/*`), the clipper portal (`/clipper/*`), 9 `clipper_*` tables and functions (clipper-payout, clipper-connect-onboard, clipper-approve-application, sync-clipper-metrics, a daily schedule) all live in THIS project. Its public address is https://dynastyclipper.io (found in code and emails). The code shows no separate backend. **This conflicts with "separate platform"** and has to be settled first (assignment A0).
- clipper-payout moves real money (Stripe, Wise, PayPal, Payoneer). It is admin-triggered with a $50 minimum.
- Make.com: only `make-grant-webhook` and `make_automation_log`. There is no media workflow.
- Shopify, school/corporate contracts and PR: no table or function matched. Treated as missing until A1 proves otherwise.
- UT marketplace: uft-admin-proxy works with the new key (verified earlier). receive-ut-venue/staff/rental/ambassador handle mirroring in.
- TopTier: tt-* functions and receive-toptier-event.
- Suppliers: dd-supplier-*, supplier-send, supplier-reply-webhook, ut-supplier-automation.
- Existing audits to reuse: DYNASTY_CLIPPER_NATION_OS_FLOOR_AUDIT, UNFORGETTABLE_TIMES_OS_HUB_AUDIT, AMBASSADOR-CREATOR-ARMY-COMPLETION-AUDIT, DYNASTY_CREATORS_AMBASSADORS_ALL_BUSINESSES_MASTER, SEC-016/SEC-018.

## Dependency map
```text
            Owner / Manager (finance gate)
                     |
   CRM (store_master, business_leads, crm_*) ----- Account Registry (owner-only)
     |            |             |            |
 AI Calling   Calling Army   Recruiting   Affiliates (dd-affiliate-*, affiliate_*)
 (call-ai-*,  (power-dialer,  (recruiting-apply,     |
  Bland)       va-dialer)      playboxxx ingest)  Clipper Nation (same backend?, dynastyclipper.io)
     \            |             /                    | payouts: Stripe/Wise/PayPal/Payoneer
      send-sms / Twilio (suppression gates, 70051 key broken)
                     |
 UT marketplace <-> uft-admin-proxy / receive-ut-*      TopTier (tt-*)
 Suppliers (dd-supplier-*, ut-supplier-automation)     Make (grant only)
 Media Factory (planned, mock only) -> media storage -> Clipper distribution
 Missing: Shopify, school/corporate contracts, PR
```

## Assignments (build order)
- **A0 Clipper Nation identity.** Check the dynastyclipper.io deployment and any project with that name, read-only through cross-project search. If it is this project's portal, record it as canonical here. If a separate project exists, record its contract and point it at this backend. Do not merge or duplicate either way.
- **A1 Per-system evidence sheet.** For each system: canonical owner, file paths, endpoint auth (JWT, signature or none, using SEC-018), schedules, row counts and last activity. The output is one document, docs/audits/PHASE3_MASTER_INFRASTRUCTURE.md.
- **A2 Duplicate candidates to review, not delete:** three call-analysis families (analyze-*/va-*/brandaro-*/claude-call-analyzer), two Bland campaign triggers (tt/ut), two payout engines (payout-processor vs clipper-payout), two brain functions (ut-ai-brain/tt-ai-brain). Recommend one canonical path for each.
- **A3 Manager-only financial access.** Recommendation: add the role `finance_manager` alongside the existing has_finance_access(). Gate clipper-payout, dd-*-payout and UT payout reads behind it, with server-side role checks in the functions. Only the owner can grant it. This needs your approval because it touches roles.
- **A4 Mock-only Media Factory contract.** Use the plan already delivered (job queue, five functions, a pretend generator, approval, a signed callback). It stays paper-only until A5.
- **A5 Isolated staging options:**
  1. A draft with its own test database. Not safe for functions or keys because those are shared.
  2. A separate Lovable project with its own Cloud as the staging backend. This is safe and recommended.
  3. Feature flags in production with mock providers. This is the least safe.
  No deploy happens from this chat.
- **A6 Gap list:** Shopify, contracts, PR and Make media flows. Each one is a proposed module that reuses CRM and business_leads, waiting on your go-ahead.


## Extension — Dynasty Connect, Clipper Connect, Earn Hub

### Access blockers (confirmed this turn)
- **Dynasty Clipper Connect** (e68b1c2c-…) and **Dynasty Earn Hub** (337d47c3-…) are not reachable from here: "no project accessible from this workspace". Either they belong to Anthony's workspace, not this one, or their sharing is off. Their routes and contracts can't be checked until the owner moves or shares them into this workspace, or exports their API contract docs. Until then, the only Clipper evidence is the dynastyclipper.io links and the local `clipper_*` tables, which may be a leftover copy (see A0).

### Dynasty Connect (the canonical calling system, inside this project)
- Screens under `/dynasty-connect`: live, campaigns (builder/outbound), agents, intelligence, pipelines (surplus-funds, real-estate, unforgettable-times, playboxxx, brightsun-energy, gasmask-new-stores), infrastructure/numbers, phone-setup, phone-manager, dispatch, results, analytics-dashboard, lead-pipeline.
- Backend: dc-outbound-call, dc-bulk-call, dc-inbound-call, dc-amd-callback, dc-call-status, dc-bland-dispatch/webhook, dc-lead-promote-and-queue, dc-manual-disposition, dc-post-call-analysis, dc-log-compliance-event, dc-twilio-creds-check.
- Live data:
  - 28 dc_agents, 21 assignments, 10 businesses, 13 pipelines
  - 996 dc_leads, 140 call logs, 29 phone numbers, 16 compliance events
  - 61 campaigns: 29 marked "active" (last 2026-07-15), 31 failed, 1 archived. Those "active" campaigns are stale; nothing has run since July.
- The second dialer family (dialer_*: campaigns, attempts, settings, followups) has **0 rows**, while dialer_call_events (20,340) and dialer_webhook_events (3,763) keep history. Probable cause: the earlier database wipe. The tables are kept, but they aren't a working dialer today.
- **Compliance gap:** dnc_list has 0 rows and opt_out_events has 2. The suppression gate fails closed in code, but the list itself looks wiped. call_recordings has 0 rows. Restoring them needs your written OK (no restores without the owner).
- Duplicate candidates: dc_* versus dialer_*/power-dialer-*/va-power-dialer, plus tt-/ut-trigger-bland-campaign versus dc-bland-dispatch. Recommendation: Dynasty Connect (dc_*) is the single canonical home. Map the other paths into it; delete nothing.

### UT campaigns and the Clipper contract
- UT calling goes through the `pipelines/unforgettable-times` pipeline in Dynasty Connect. ut-trigger-bland-campaign is a parallel path to fold in.
- The Clipper contract can't be verified until access is granted. A7 below drafts the contract shape from local evidence only, marked "unverified".

### Added assignments
- **A7 Contract sheet (paper only):** Dynasty Connect lead in and out, UT pipeline, and the Clipper event bridge, each labelled as evidence or mock.
- **A8 Local isolated code:** pure-function tests only, such as a campaign-state classifier and a contract schema validator, with no database, functions or keys. This is the only build that is demonstrably isolated. Everything else waits on staging (A5, option 2).
- **A9 Before any campaign runs:** your decision on the 29 stale "active" campaigns (mark them paused?), plus the DNC list restore.


## Finalization — UT operational integration design

### Evidence and blockers (confirmed this turn)
- TopTier (fbd8844c-…) joins Clipper Connect and Earn Hub as **inaccessible** from this workspace. Its side is only known through the local tt-* functions and receive-toptier-event.
- Existing tables to reuse:
  - corporate events: corporate_event_* (requests, proposals, venues, rentals, staff roles, bundles), plus tt_corporate_accounts
  - recruiting: recruiting_* (applicants, campaigns, roles, intake events)
  - affiliates: affiliate_clicks, affiliate_conversions
  - UT partners: ut_partner_* (venue, rental, food, creative)
  - UT suppliers: ut_supplier_* (quotes, negotiations, price/volume history, risk)
- **Missing for certain:** school sales and a PR campaign approval flow. Neither has a table.
- Isolated local environment: **not verified** for anything that touches the database, functions or keys, because drafts share functions and keys with the live app. Only pure TypeScript modules and tests are isolated (A8). Everything below is a patch assignment, not deployed.

### Canonical ownership
| Domain | Owner | Key path |
|---|---|---|
| Human + AI calling | Dynasty Connect | dc_* and dc-* functions, pipelines/unforgettable-times |
| CRM leads | business_leads (shared lane) → dc_leads | ingest_business_lead, dc-lead-promote-and-queue |
| Marketplace data | UT platform | uft-admin-proxy (outbound), receive-ut-* (inbound) |
| Clippers | Clipper Connect (external) | local clipper_* = mirror until A0 |
| Earnings/payouts | Earn Hub (external, unverified) | local payout functions stay admin-only |
| Corporate events | corporate_event_* | extend with a school segment (no new pipeline) |
| Suppliers | ut_supplier_* | read-only reporting views |
| Recruiting/creators | recruiting_* | playboxxx-recruiting-ingest |
| Media | Media Factory (mock only) | contract below |

### Contract rules (every cross-system call)
- Auth: a signed HMAC header with a per-partner secret for system-to-system calls; a user JWT plus a role check for people. Fail closed with 401/403.
- Idempotency: an `Idempotency-Key` header, stored on a PLAIN unique index (see memory). A replay returns the original result.
- Events: `{event_id, event_type, source, tenant(business), occurred_at, payload, schema_version}`. Unknown fields go to mirror_extra and are echoed back.
- Retry: exponential backoff (1m, 5m, 30m, 2h, 12h), then a dead-letter row and an ops alert.
- Reconciliation: a nightly count-and-sum compare per event type between both sides. Mismatches go to the review queue, never auto-fix.

### Event mapping (UT)
- ut.venue/staff/rental/ambassador.upserted → the existing receive-ut-*
- ut.booking.created/paid → booking mirror. The money fields are manager-only.
- dc.call.completed → dc_call_logs → UT lead outcome
- clipper.submission.approved / clipper.earning.posted → Clipper mirror (once access is granted)
- media.job.status_changed → Media Factory callback

### Roles
- Tenant: membership through business_members per business.
- Task-scoped staff: they read only the rows tied to their open tasks (ai_work_tasks / ops tasks), through a security-definer helper.
- Manager-only financial records: a new `finance_manager` role in user_roles, plus has_finance_access() covering bookings money, payouts, supplier prices and earnings. Only the owner can grant it.

### School/corporate pipeline
Add `segment` ('school', 'corporate') to corporate_event_requests. Stages: lead → contacted → proposal → contract → booked → delivered. Calling goes through the Dynasty Connect UT pipeline. No new dialer.

### PR approval
Add a pr_campaigns table: draft → owner_review → approved → scheduled. Nothing goes out without the owner's approval, and every send goes through the outreach switchboard.

### Supplier reporting
Read-only views over ut_supplier_* (response rate, quote win rate, price trend, risk), with the price columns manager-only.

### Metrics
Every tile reads live views. Screens without a source keep the existing "Sample data" banner.

### Media Factory contract (disabled, mock only)
- POST /media-jobs {idempotency_key, tenant, brand, job_type:'venue_preview', source_asset_paths[], constraints{camera_only:true, ai_label:true}} → 202 {job_id, status:'queued'}
- GET /media-jobs/:id → {status: queued|generating|needs_approval|approved|rejected|delivered|failed, asset_paths[]}
- Callback POST to the UT URL, signed with HMAC: {event_id, job_id, status, asset_paths}
- Flag media_factory_enabled=false, provider='mock', budget cap 0. The UT venue team must confirm the fields; their draft is not visible from here.

### Acceptance tests
1. Unsigned or wrong-signature calls → 401/403.
2. Same Idempotency-Key twice → a single row and the same response.
3. A worker without a task gets zero rows; a finance-only column read by a non-manager is denied.
4. Unknown event fields land in mirror_extra and are echoed.
5. Retry reaches the dead letter after 5 failures.
6. Reconciliation flags a deliberately mismatched count.
7. Media mock job: queued → needs_approval → approved → callback signed. Real providers are never called.
8. PR send without approval is blocked.
9. Every metric tile matches a direct count query.
All database tests run inside rolled-back transactions on staging (A5, option 2).

### Blockers
- Clipper Connect, Earn Hub and TopTier: share them into this workspace or send their contract docs.
- A staging project with its own Cloud, for anything beyond pure local tests.
- UT venue team confirmation of the Media contract.
- Owner approval: finance_manager, the school segment and pr_campaigns schema, the stale campaigns and the DNC restore.

## Needs you
- Confirm whether Clipper Nation is meant to be this backend or a separate project (A0).
- Share Clipper Connect and Earn Hub into this workspace, or send their contracts.
- Decide on the stale campaigns and the DNC restore (A9).
- Approve the finance_manager role (A3) and the staging option (A5).

## Technical details
Verification only uses read queries, file reads and cross-project snapshots. The Twilio 70051 error and the empty AI campaigns are recorded as current state. No secrets are read.
