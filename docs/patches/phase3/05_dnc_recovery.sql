-- Read-only evidence queries (run 2026-12-01). Result: NO verified records to restore.
SELECT count(*) FROM dnc_list;                       -- 0
SELECT count(*) FROM opt_out_events;                 -- 2 (still present, no loss)
SELECT count(*) FROM dialer_opt_out_events;          -- 0
SELECT count(*) FROM outbound_opt_out_registry;      -- 0
SELECT event_type, count(*) FROM dc_compliance_events WHERE event_type LIKE 'dnc_%' GROUP BY 1;  -- added 1, removed 5 (all 2026-07-03, manual_admin, gasmask QA)
SELECT count(*) FROM communication_logs WHERE direction ILIKE 'in%'
  AND coalesce(message_content, full_message) ~* '^\s*(stop|stopall|unsubscribe|cancel|end|quit)\s*$';  -- 0
SELECT table_name, row_count, updated_at FROM drive_backup_items WHERE table_name = 'dnc_list';  -- 0 rows in the 2026-11-09 and 2026-12-01 Drive backups
-- dc_call_logs outcome mentions DNC on 3 rows (TopTier/DD QA, Jul 1–4): candidates for owner review only, not auto-restore.
-- Remaining source: the platform daily backups from before the wipe (memory: db-wipe-recovery-source). Restoring needs the owner's written OK.
