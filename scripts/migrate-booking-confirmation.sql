-- Apply separately from code deployment, to the approved database only.
-- No backfill. A null timestamp means there is no recorded human confirmation.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
COMMIT;
