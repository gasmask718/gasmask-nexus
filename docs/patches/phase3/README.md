# Phase 3 offline patches — NOT APPLIED

These files are kept outside `supabase/migrations` on purpose, so nothing deploys them. Apply only on a verified isolated staging backend, then promote with owner sign-off.
Logic mirror and tests: `src/lib/integrations/phase3.ts`, `contracts.ts` (17 tests).

| File | Purpose | Live writes |
|---|---|---|
| 01_school_segment.sql | segment + stage on corporate_event_requests (additive, defaults keep old rows corporate/lead) | schema only |
| 02_pr_campaigns.sql | PR create/review/approve table + approve RPC (owner/admin, no self-approve) | new table |
| 03_finance_views.sql | supplier reporting view with price columns limited to has_finance_access (owner/admin/accountant) | new view |
| 04_pause_stale_campaigns.sql | prepared UPDATE of 29 stale "active" dc_campaigns to 'paused' with a backup table — **do not run until owner says go** | data |
| 05_dnc_recovery.sql | read-only evidence queries; there are no verified records to restore | none |
| edge/clipper-payout.patch.md | keeps payout execution owner/admin; documents the finance-manager read path | none |

Finance manager = the existing `accountant` role. `has_finance_access()` already returns true for owner, admin and accountant, so no new role or enum change is needed.
