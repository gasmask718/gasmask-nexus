# Credential dependency audit — 2026-12-02

Values were never read. Evidence = name references in `supabase/functions` + `src`, and `cron.job` schedules. 100/100 slots used.

| Credential | Class | Business | Code refs (files) | Example files | Note |
|---|---|---|---|---|---|
| VITE_SPORTSDATAIO_NBA_KEY | Duplicate | SBO sports | 3 | sbo-sync-pregame/index.ts sbo-sync-daily/index.ts sbo-track-results/index.ts | same provider as SPORTSDATAIO_API_KEY; VITE_ prefix wrong for a server secret |
| TWILIO_API_KEY | Duplicate | Twilio | 5 | brandaro-execute-calls/index.ts fetch-twilio-messages/index.ts place-outbound-call/index.ts | alias fallback for TWILIO_API_SID in send-sms/place-outbound-call; also reused as gateway connection key in 2 functions |
| VIATOR_API_KEY | Obsolete | Experiences/leads | 2 | book-experience/index.ts fetch-experiences/index.ts | no cron, 2 on-demand functions each; Yelp ingest conflicts with no-scraping rule |
| YELP_API_KEY | Obsolete | Experiences/leads | 2 | yelp-business-search/index.ts ingest-yelp/index.ts | no cron, 2 on-demand functions each; Yelp ingest conflicts with no-scraping rule |
| BRANDARO_BILLING_WEBHOOK_SECRET | Required and active | Brandaro | 1 | brandaro-billing-webhook/index.ts | client sites, billing, VA calling |
| BRANDARO_SALES_AGENT_ID | Required and active | Brandaro | 4 | brandaro-ai-caller/index.ts bland-start-call/index.ts twilio-outbound-call/index.ts | client sites, billing, VA calling |
| BRANDARO_STRIPE_WEBHOOK_SECRET | Required and active | Brandaro | 1 | brandaro-stripe-webhook/index.ts | client sites, billing, VA calling |
| BRANDARO_TWILIO_ACCOUNT_SID | Required and active | Brandaro | 15 | bland-agent-trigger/index.ts analyze-va-call/index.ts va-recordings-audit/index.ts | client sites, billing, VA calling |
| BRANDARO_TWILIO_API_KEY_SECRET | Required and active | Brandaro | 3 | brandaro-voice-token/index.ts twilio-voice-diagnose/index.ts system-health/index.ts | client sites, billing, VA calling |
| BRANDARO_TWILIO_API_KEY_SID | Required and active | Brandaro | 3 | brandaro-voice-token/index.ts twilio-voice-diagnose/index.ts system-health/index.ts | client sites, billing, VA calling |
| BRANDARO_TWILIO_AUTH_TOKEN | Required and active | Brandaro | 20 | brandaro-call-twiml/index.ts brandaro-call-status/index.ts brandaro-recording-proxy/index.ts | client sites, billing, VA calling |
| BRANDARO_TWILIO_TWIML_APP_SID | Required and active | Brandaro | 3 | brandaro-voice-token/index.ts twilio-voice-diagnose/index.ts system-health/index.ts | client sites, billing, VA calling |
| OUTSCRAPER_API_KEY | Required and active | Brandaro | 4 | ut-lead-scraper/index.ts brandaro-live-discovery/index.ts src/pages/os/unforgettable/UTLeadIntelligence.tsx | client sites, billing, VA calling |
| RECEPTIONIST_STRIPE_WEBHOOK_SECRET | Required and active | Brandaro | 1 | brandaro-receptionist-webhook/index.ts | client sites, billing, VA calling |
| VA_GMAIL_APP_PASSWORD | Required and active | Brandaro | 5 | va-send-invoice/index.ts va-send-intake-invite/index.ts va-send-email/index.ts | client sites, billing, VA calling |
| VA_GMAIL_USER | Required and active | Brandaro | 5 | va-send-invoice/index.ts va-send-intake-invite/index.ts va-send-email/index.ts | client sites, billing, VA calling |
| VERCEL_API_TOKEN | Required and active | Brandaro | 4 | brandaro-backfill-claim-env/index.ts brandaro-provision-client-site/index.ts _shared/vercelDeploy.ts | client sites, billing, VA calling |
| BLAND_API_KEY | Required and active | Dynasty Connect calling | 19 | ambassador-ai-call/index.ts bland-context-api/index.ts brandaro-ai-caller/index.ts | 19 functions + ingest-bland-cost cron |
| BLAND_INBOUND_NUMBER | Required and active | Dynasty Connect calling | 6 | _shared/inboundVoiceMain.ts comms-stop-audit/index.ts twilio-transfer-choice-webhook/index.ts | 19 functions + ingest-bland-cost cron |
| BLAND_WEBHOOK_SECRET | Required and active | Dynasty Connect calling | 3 | bland-agent-webhook/index.ts comms-health-monitor/index.ts _shared/dialer.ts | 19 functions + ingest-bland-cost cron |
| DC_BLAND_WEBHOOK_SECRET | Required and active | Dynasty Connect calling | 7 | ut-trigger-bland-campaign/index.ts dc-bland-webhook/index.ts dd-trigger-bland-campaign/index.ts | 19 functions + ingest-bland-cost cron |
| DC_FOLLOWUP_AGENT_ID | Required and active | Dynasty Connect calling | 4 | src/pages/voice-ops/VOSecrets.tsx comms-health-monitor/index.ts dc-outbound-call/index.ts | 19 functions + ingest-bland-cost cron |
| DC_INBOUND_AGENT_ID | Required and active | Dynasty Connect calling | 4 | src/pages/voice-ops/VOSecrets.tsx seed-dc-gasmask-agents/index.ts comms-health-monitor/index.ts | 19 functions + ingest-bland-cost cron |
| DC_PHONE_NUMBER | Required and active | Dynasty Connect calling | 2 | src/pages/voice-ops/VOSecrets.tsx seed-dc-gasmask-agents/index.ts | 19 functions + ingest-bland-cost cron |
| DC_REACTIVATION_AGENT_ID | Required and active | Dynasty Connect calling | 4 | src/pages/voice-ops/VOSecrets.tsx dc-outbound-call/index.ts comms-health-monitor/index.ts | 19 functions + ingest-bland-cost cron |
| DC_SALES_AGENT_ID | Required and active | Dynasty Connect calling | 5 | src/pages/voice-ops/VOSecrets.tsx twilio-outbound-call/index.ts comms-health-monitor/index.ts | 19 functions + ingest-bland-cost cron |
| ELEVENLABS_AGENT_ID | Required and active | Dynasty Connect calling | 2 | comms-health-monitor/index.ts src/components/communication/AIAgentsPanel.tsx | 19 functions + ingest-bland-cost cron |
| ELEVENLABS_API_KEY | Required and active | Dynasty Connect calling | 9 | comms-health-monitor/index.ts cold-call-tts-blast/index.ts src/pages/voice-ops/VOSecrets.tsx | 19 functions + ingest-bland-cost cron |
| DD_GUEST_USER_ID | Required and active | Dynasty Direct / payments | 2 | src/pages/Checkout.tsx dd-create-checkout/index.ts | STRIPE_SECRET_KEY is platform-locked |
| DD_UNSUBSCRIBE_SECRET | Required and active | Dynasty Direct / payments | 2 | dd-process-email-jobs/index.ts dd-email-unsubscribe/index.ts | STRIPE_SECRET_KEY is platform-locked |
| STRIPE_SECRET_KEY | Required and active | Dynasty Direct / payments | 42 | va-verify-payment/index.ts va-stripe-checkout/index.ts va-send-invoice/index.ts | STRIPE_SECRET_KEY is platform-locked |
| STRIPE_WEBHOOK_SECRET | Required and active | Dynasty Direct / payments | 9 | src/pages/uft/UFTLaunchChecklist.tsx brandaro-billing-webhook/index.ts brandaro-receptionist-webhook/index.ts | STRIPE_SECRET_KEY is platform-locked |
| DAVID_PHONE_NUMBER | Required and active | GasMask / shared comms | 11 | _shared/opsAlert.ts dd-supplier-scorecard/index.ts dropship-product-scorer/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| GASMASK_DNC_TOOL_SECRET | Required and active | GasMask / shared comms | 7 | ut-trigger-bland-campaign/index.ts tt-trigger-bland-campaign/index.ts tt-create-bland-agent/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| GASMASK_PHONE_NUMBER | Required and active | GasMask / shared comms | 4 | _shared/twilio-operator.ts src/pages/voice-ops/VOSecrets.tsx dc-outbound-call/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| LIVE_HANDOFF_NUMBER | Required and active | GasMask / shared comms | 5 | call-live-handoff/index.ts cold-call-tts-webhook/index.ts twilio-transfer-choice-webhook/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_ACCOUNT_SID | Required and active | GasMask / shared comms | 80 | _shared/twilioSend.ts _shared/twilio-operator.ts admin-twilio-test/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_API_SECRET | Required and active | GasMask / shared comms | 15 | voice-token-selftest/index.ts voice-pipeline-audit/index.ts _shared/twilioSend.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_API_SID | Required and active | GasMask / shared comms | 16 | voice-token-selftest/index.ts voice-pipeline-audit/index.ts _shared/twilioSend.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_AUTH_TOKEN | Required and active | GasMask / shared comms | 78 | batch-phone-detection/index.ts admin-twilio-test/index.ts brandaro-autonomous-executor/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_FROM_NUMBER | Required and active | GasMask / shared comms | 29 | bland-agent-trigger/index.ts _shared/twilioSend.ts _shared/opsAlert.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_MESSAGING_SERVICE_SID | Required and active | GasMask / shared comms | 7 | admin-twilio-test/index.ts _shared/twilio-operator.ts brandaro-closer-action/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_PHONE_NUMBER | Required and active | GasMask / shared comms | 49 | ambassador-send-sms/index.ts ambassador-direct-call/index.ts admin-twilio-test/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_SHARED_NUMBER | Required and active | GasMask / shared comms | 5 | _shared/twilio-operator.ts twilio-voice-webhook/index.ts twilio-sms-webhook/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_TWIML_APP_SID | Required and active | GasMask / shared comms | 11 | voice-token-selftest/index.ts voice-pipeline-audit/index.ts brandaro-voice-token/index.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| TWILIO_WEBHOOK_AUTH_TOKEN | Required and active | GasMask / shared comms | 3 | _shared/dialer.ts comms-health-monitor/index.ts twilio-call-status/signature_test.ts | send-sms, voice, verifyTwilio; 70051 key issue still open |
| GOOGLE_MAPS_BROWSER_KEY | Required and active | Maps/geo | 3 | bs-geocode-installers/index.ts get-maps-browser-key/index.ts tt-geocode-partners/index.ts | route/geocode/street view |
| GOOGLE_PLACES_API_KEY | Required and active | Maps/geo | 17 | brandaro-lead-discovery/index.ts bs-geocode-installers/index.ts brandaro-generate-demo/index.ts | route/geocode/street view |
| GOOGLE_STREETVIEW_API_KEY | Required and active | Maps/geo | 3 | bs-geocode-installers/index.ts tt-geocode-partners/index.ts street-view-image/index.ts | route/geocode/street view |
| MAPBOX_PUBLIC_TOKEN | Required and active | Maps/geo | 5 | batch-geocode-stores/index.ts bs-geocode-installers/index.ts field-route-optimize/index.ts | route/geocode/street view |
| ADMIN_ALERT_EMAIL | Required and active | Platform | 3 | admin-notify/index.ts _shared/opsAlert.ts generate-daily-ops-report/index.ts | core alerts/backup/AI/email |
| ADMIN_ALERT_PHONE | Required and active | Platform | 5 | admin-notify/index.ts _shared/opsAlert.ts generate-daily-ops-report/index.ts | core alerts/backup/AI/email |
| ANTHROPIC_API_KEY | Required and active | Platform | 32 | weekly-briefing/index.ts website-pitch-writer/index.ts va-live-coach/index.ts | core alerts/backup/AI/email |
| APP_PUBLIC_URL | Required and active | Platform | 9 | src/config/publicUrl.ts _shared/storePortalInvite.ts approve-ut-ambassador/index.ts | core alerts/backup/AI/email |
| AUTOMATION_WORKER_TOKEN | Required and active | Platform | 2 | funding-automation-api/index.ts src/__tests__/automation-session-isolation.test.ts | core alerts/backup/AI/email |
| FRONTEND_BASE_URL | Required and active | Platform | 10 | va-stripe-checkout/index.ts _shared/storePortalInvite.ts brandaro-invoice-checkout/index.ts | core alerts/backup/AI/email |
| GOOGLE_DRIVE_API_KEY | Required and active | Platform | 2 | drive-full-backup/index.ts gdrive-backup/index.ts | core alerts/backup/AI/email |
| LOVABLE_API_KEY | Required and active | Platform | 131 | ai-store-insights/index.ts ai-scaling-strategy/index.ts ai-sales-scorer/index.ts | core alerts/backup/AI/email |
| PUBLIC_SITE_ORIGIN | Required and active | Platform | 5 | dd-create-checkout/index.ts dd-sitemap/index.ts dd-process-email-jobs/index.ts | core alerts/backup/AI/email |
| RESEND_API_KEY | Required and active | Platform | 25 | brandaro-send-email/index.ts clipper-approved-email/index.ts clipper-approve-application/index.ts | core alerts/backup/AI/email |
| SBO_TELEGRAM_WEBHOOK_SECRET | Required and active | SBO sports | 1 | sbo-telegram-intake/index.ts | 18 active sbo-* crons |
| SPORTSDATAIO_API_KEY | Required and active | SBO sports | 9 | _shared/espnGrading.ts nba-stats-engine/index.ts get-todays-games/index.ts | 18 active sbo-* crons |
| DYNASTY_OS_API_KEY | Required and active | UT / TopTier / cross-project | 6 | dd-provision-wholesaler/index.ts ut-update-kit-order/index.ts ut-get-vendor-summary/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| DYNASTY_RECOVERY_WEBHOOK_SECRET | Required and active | UT / TopTier / cross-project | 1 | _shared/dynastyRecoverySecurity.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| PLAYBOXXX_INGEST_SECRET | Required and active | UT / TopTier / cross-project | 1 | playboxxx-recruiting-ingest/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| PUBLIC_SITE_SERVICE_ROLE_KEY | Required and active | UT / TopTier / cross-project | 3 | tt-smart-dispatch/index.ts tt-auto-dispatch/index.ts proxy-public-data/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| PUBLIC_SITE_WEBHOOK_SECRET | Required and active | UT / TopTier / cross-project | 2 | receive-customer-rating-event/index.ts receive-public-booking/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| SCRAPER_INGEST_SECRET | Required and active | UT / TopTier / cross-project | 2 | promote-leads/index.ts scraper-ingest/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| TOPTIER_EVENT_WEBHOOK_SECRET | Required and active | UT / TopTier / cross-project | 1 | receive-toptier-event/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| TOPTIER_ONBOARD_WEBHOOK_SECRET | Required and active | UT / TopTier / cross-project | 1 | onboard-transport-partner/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| TT_PHONE_NUMBER | Required and active | UT / TopTier / cross-project | 8 | dc-outbound-call/index.ts tt-finalize-accept/index.ts tt-smart-dispatch/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| TT_SMS_BRIDGE_SECRET | Required and active | UT / TopTier / cross-project | 1 | relay-sms/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| UBEN_SYNC_API_KEY | Required and active | UT / TopTier / cross-project | 1 | uben-sync-donation/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| UFT_MARKETPLACE_API_KEY | Required and active | UT / TopTier / cross-project | 1 | uft-admin-proxy/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| UT_INGEST_SECRET | Required and active | UT / TopTier / cross-project | 2 | _shared/settleEventBooking.ts ut-ingest/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| UT_OS_SHARED_SECRET | Required and active | UT / TopTier / cross-project | 5 | receive-ut-venue/index.ts receive-ut-staff/index.ts receive-ut-rental/index.ts | inbound contracts, verified callers; UFT key verified 200 on 2026-12 |
| DEMO_STRIPE_WEBHOOK_SECRET | Test-only | Payments | 2 | demo-webhook-selftest/index.ts demo-stripe-webhook/index.ts | sandbox/test-mode branches only |
| RECEPTIONIST_STRIPE_WEBHOOK_SECRET_TEST | Test-only | Payments | 1 | brandaro-receptionist-webhook/index.ts | sandbox/test-mode branches only |
| STRIPE_SECRET_KEY_TEST | Test-only | Payments | 7 | brandaro-client-billing-portal/index.ts brandaro-billing-webhook/index.ts brandaro-stripe-bootstrap-products/index.ts | sandbox/test-mode branches only |
| BRANDARO_CLOSER_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| BRANDARO_ES_CLOSER_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| BRANDARO_ES_REL_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| BRANDARO_REL_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| ICLEAN_BOOKING_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| RE_CLOSER_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| RE_QUALIFIER_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| RE_SPECIALIST_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| SF_CLIENT_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 2 | comms-health-monitor/index.ts dynasty-recovery-claimant-intake/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| TT_AMBASSADOR_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| TT_CONCIERGE_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| UT_AMBASSADOR_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| UT_CONCIERGE_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| UT_PARTNER_AGENT_ID | Unverified dependency | AI agent IDs (health monitor only) | 1 | comms-health-monitor/index.ts | only read by comms-health-monitor (config ids, not credentials); consolidation candidate into a DB config table later |
| AWS_ACCESS_KEY_ID | Unverified dependency | Misc | 2 | aws-polly-tts/index.ts system-health/index.ts | referenced, no cron; caller activity unproven |
| AWS_POLLY_REGION | Unverified dependency | Misc | 1 | aws-polly-tts/index.ts | referenced, no cron; caller activity unproven |
| AWS_SECRET_ACCESS_KEY | Unverified dependency | Misc | 2 | aws-polly-tts/index.ts system-health/index.ts | referenced, no cron; caller activity unproven |
| IDEOGRAM_API_KEY | Unverified dependency | Misc | 1 | _shared/logoChain.ts | referenced, no cron; caller activity unproven |
| RETELL_API_KEY | Unverified dependency | Misc | 2 | brandaro-client-update-config/index.ts brandaro-provision-receptionist/index.ts | referenced, no cron; caller activity unproven |
| RE_REAL_ESTATE_WEBHOOK_SECRET | Unverified dependency | Misc | 1 | re-intake-webhook/index.ts | referenced, no cron; caller activity unproven |
| SENDGRID_API_KEY | Unverified dependency | Misc | 7 | brandaro-send-followups/index.ts ut-growth-engine/index.ts cb-dispatch-engine/index.ts | referenced, no cron; caller activity unproven |

Totals: Required and active 72, Unverified dependency 21, Duplicate 2, Test-only 3, Obsolete 2

## Removal / consolidation candidates (nothing deleted — needs owner OK)

| # | Credential | Evidence | Effect if removed | Rollback |
|---|---|---|---|---|
| 1 | VITE_SPORTSDATAIO_NBA_KEY | Same provider as SPORTSDATAIO_API_KEY; only 3 sbo-sync-* functions read it | Those 3 must first read SPORTSDATAIO_API_KEY (one-line change each) | Re-add value from SportsDataIO account |
| 2 | DEMO_STRIPE_WEBHOOK_SECRET | Only demo-stripe-webhook + its selftest | Demo checkout webhook stops verifying (fails closed) | Copy signing secret from Stripe test-mode webhook page |
| 3 | RECEPTIONIST_STRIPE_WEBHOOK_SECRET_TEST | Test branch of brandaro-receptionist-webhook; live secret kept | Test-mode receptionist events rejected | Copy from Stripe test webhook |
| 4 | VIATOR_API_KEY | 2 on-demand functions, no schedule | Experience search/booking returns "not configured" | Re-issue in Viator partner portal |
| 5 | YELP_API_KEY | 2 on-demand functions, no schedule; ingestion conflicts with no-scraping rule | Yelp search/ingest disabled | Re-issue in Yelp Fusion dashboard |
| 6 | TWILIO_API_KEY | Alias fallback of TWILIO_API_SID; 2 functions use it as a gateway key | Must first point those 2 at a linked Twilio connector | Re-add value |
| 7 | STRIPE_SECRET_KEY_TEST | Test-mode branches in 7 Brandaro/demo functions | Test-mode checkout off; live unaffected | Copy sk_test_ from Stripe |

Removing 2–5 frees 4 slots with no live-path code change. Needed: 2 (BROWSER_WORKER_SIGNING_KEY, MAKE_BROWSER_RESULTS_WEBHOOK_URL) + 2 headroom.

## Browser worker activation (offline-ready)
- Config + preflight: `src/lib/integrations/browserWorkerConfig.ts` (tested). Scenario 7268960 / webhook 3133304 reused; URL must be `https://hook.<region>.make.com/...`.
- Read-only lane: `readOnlyWorkerPolicy.ts` (GET/HEAD only). Transaction lane stays disabled until isolated staging + owner approval.
- Shopify: needs a Shopify connection with only `read_products` (+ `read_inventory` optional). No write scopes. Owner must connect the store; none is linked today.
