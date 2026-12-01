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

## Needs you
- Confirm whether Clipper Nation is meant to be this backend or a separate project (A0).
- Approve the finance_manager role (A3) and the staging option (A5).

## Technical details
Verification only uses read queries, file reads and cross-project snapshots. The Twilio 70051 error and the empty AI campaigns are recorded as current state. No secrets are read.
