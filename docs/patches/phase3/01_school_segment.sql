ALTER TABLE public.corporate_event_requests
  ADD COLUMN IF NOT EXISTS segment text NOT NULL DEFAULT 'corporate',
  ADD COLUMN IF NOT EXISTS sales_stage text NOT NULL DEFAULT 'lead',
  ADD COLUMN IF NOT EXISTS school_name text,
  ADD COLUMN IF NOT EXISTS school_district text;
ALTER TABLE public.corporate_event_requests
  ADD CONSTRAINT corporate_event_requests_segment_chk CHECK (segment IN ('corporate','school')),
  ADD CONSTRAINT corporate_event_requests_stage_chk CHECK (sales_stage IN ('lead','contacted','proposal','contract','booked','delivered','lost'));
CREATE INDEX IF NOT EXISTS corporate_event_requests_segment_stage_idx ON public.corporate_event_requests (segment, sales_stage);
-- Existing RLS on corporate_event_requests is unchanged; school deals inherit it.
