# Phase 3 Master Infrastructure Audit — 2026-12-01 (read-only)

Approved plan: `.lovable/plan/phase-3-master-infrastructure-audit-and-assignments-2026-12-01.md`.
Every fact here was verified this run by a code read or a read-only query. No calls, texts, payments, generation, deploys or production writes were made.

## Evidence by system
| System | Canonical owner | Code paths | Live evidence | Status |
|---|---|---|---|---|
| Dynasty Connect (human + AI calling) | this project | `/dynasty-connect/*` (AppRoutes.tsx:1775), `supabase/functions/dc-*` (12) | dc_agents 28, dc_leads 996, dc_call_logs 140, dc_phone_numbers 29, dc_compliance_events 16; dc_campaigns 61 = 29 "active" (last created 2026-07-15), 31 failed, 1 archived | Real; campaigns stale |
| Legacy dialer family | duplicate candidate → Dynasty Connect | power-dialer-*, dialer-*, va-power-dialer | dialer_campaigns/attempts/settings = 0 rows; dialer_call_events 20,340, dialer_webhook_events 3,763 | History only |
| AI call governance | Dynasty Connect | call-ai-* chain, bland-*, gasmask/brandaro-ai-caller | ai_call_campaigns = 0 | Idle |
| Suppression | shared | dnc_list, opt_out_events | dnc_list 0, opt_out_events 2, call_recordings 0 | **Gap — looks wiped; restore needs owner's written OK** |
| Clipper Connect (external e68b1c2c) | external project | local: `/os/clipper-nation/*`, `/clipper/*`, clipper_* (9 tables), clipper-payout (Stripe/Wise/PayPal/Payoneer), track-click → `https://dynastyclipper.io/go/<business>/<code>` | daily cron `sync-clipper-metrics-daily` (Phyllo) | **External project not accessible from this workspace**; local tables = mirror until verified |
| Dynasty Earn Hub (external 337d47c3) | external project | `src/lib/dynastyEarnClient.ts`, `/os/dynasty-earn/*` | needs VITE_DYNASTY_EARN_SUPABASE_URL/KEY; not set in .env, so every Earn screen shows the "Connect" banner | **Not connected; project not accessible** |
| TopTier (external fbd8844c) | external project | tt-* functions, receive-toptier-event (TOPTIER_EVENT_WEBHOOK_SECRET check) | — | **Project not accessible** |
| UT marketplace | UT platform | uft-admin-proxy (out), receive-ut-* (in) | owner request 200 on 2026-11 key rotation check | Working |
| Corporate events | this project | corporate_event_* (9 tables), tt_corporate_accounts | — | Reuse; add school segment |
| School sales, PR approval, Shopify | — | none | no tables or functions | Missing |
| Recruiting / creators | this project | recruiting_* (6), playboxxx-recruiting-ingest, recruiting-apply | — | Reuse |
| Affiliates | this project | affiliate_clicks/conversions, dd-affiliate-* | — | Reuse |
| UT suppliers | this project | ut_supplier_* (11), ut-supplier-automation | — | Reuse for reporting |
| Make.com | this project | make-grant-webhook, make_automation_log | grant only | No media flow |
| Media Factory | not built | contract in `src/lib/integrations/contracts.ts` | disabled, mock, $0 cap | Paper/local only |
| Schedules | — | — | 101 active cron jobs | — |

## Local isolated build (done)
`src/lib/integrations/contracts.ts` + `contracts.test.ts`: event envelope, unknown-field split, finance redaction, retry/dead-letter, reconciliation, idempotency model, Media Factory request/status/gate, PR approval gate, stale-campaign classifier. 11/11 tests pass. Pure TypeScript: no network, database or keys.

## Patch assignments (NOT applied — each needs staging or owner approval)
1. P1 `finance_manager` role + has_finance_access() extension; server-side checks in clipper-payout, dd-*-payout and UT payout reads. Owner approval needed (roles).
2. P2 `corporate_event_requests.segment` ('school','corporate') + stage column. Additive.
3. P3 `pr_campaigns` (draft → owner_review → approved → scheduled) with owner-only approve; sends via outreach_allowed().
4. P4 supplier reporting views over ut_supplier_* with price columns finance-gated; register them in public_view_contracts.
5. P5 integration_events inbox/outbox (plain unique index on (source, event_id)), dead-letter + nightly reconciliation, reusing contracts.ts logic.
6. P6 Media Factory tables + 5 functions in a **separate staging project** only.
7. P7 Fold ut-/tt-trigger-bland-campaign into dc-bland-dispatch; mark the legacy dialer deprecated (no deletes).

## Acceptance tests
These are listed in the approved plan (1–9). Tests 2, 4, 5, 6, 7 (logic) and 8 are covered locally now. The database and endpoint versions need staging.

## Blockers
- Share Clipper Connect, Earn Hub and TopTier into this workspace, or send their API contracts.
- A staging project with its own Cloud. A draft is not isolated because it shares functions and keys.
- The UT venue team must confirm the Media contract fields.
- Owner decisions: finance_manager, school/PR schema, the 29 stale "active" campaigns, the DNC list restore.

## Execution run 2026-12-01 (owner approved all six)
- Staging isolation: **not available**. No tool creates a separate backend project. A draft gets its own test database, but backend functions, secrets and outbound network are shared with the live app, and the draft falls back to the live database if its setup fails. Nothing was deployed and no draft was created.
- Finance: reuse `accountant` as the finance manager. has_finance_access() already = owner/admin/accountant. Payout execution stays owner/admin (clipper-payout already enforces this).
- The offline patches are in docs/patches/phase3, logic in src/lib/integrations/phase3.ts, and 17/17 tests pass.
- DNC: no verified source exists in the database or the Drive backups (dnc_list is 0 in both the Nov 9 and Dec 1 backups). The only route left is the platform pre-wipe backup, which needs the owner's written OK.
- Stale campaigns: all 29 are QA/smoke/upload test campaigns (Jun 30–Jul 15). The pause SQL is prepared but has not been run.
