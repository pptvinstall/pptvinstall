-- Review and apply manually to an isolated staging database first.
-- No backfill and no booking/customer mutations. Never run automatically on boot.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE TABLE IF NOT EXISTS booking_notification_deliveries (
  booking_id integer NOT NULL,
  channel varchar(30) NOT NULL,
  status varchar(30) NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  fingerprint text NOT NULL,
  code varchar(50),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, channel)
);
COMMIT;
