BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS web_lead jsonb;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS lead_source varchar(20),
  ADD COLUMN IF NOT EXISTS work_completed_at timestamptz;
COMMIT;
