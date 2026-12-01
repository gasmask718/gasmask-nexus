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

## Needs you
- Confirm whether Clipper Nation is meant to be this backend or a separate project (A0).
- Share Clipper Connect and Earn Hub into this workspace, or send their contracts.
- Decide on the stale campaigns and the DNC restore (A9).
- Approve the finance_manager role (A3) and the staging option (A5).

## Technical details
Verification only uses read queries, file reads and cross-project snapshots. The Twilio 70051 error and the empty AI campaigns are recorded as current state. No secrets are read.
