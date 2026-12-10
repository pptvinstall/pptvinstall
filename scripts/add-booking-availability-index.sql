-- Optional additive index for date-scoped booking availability reads.
-- Review and measure on an isolated staging database before any production use.
-- CREATE INDEX CONCURRENTLY does not block ordinary writes, must run outside a
-- transaction, and may take time on a large table.
CREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_preferred_date_status_idx
  ON bookings (preferred_date, status);
