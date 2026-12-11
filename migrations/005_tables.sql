-- Food category + table booking (2026-12-09). Only adds; old bots/apps keep working.
--   npx wrangler d1 execute navbat-bot --remote --file=migrations/005_tables.sql
-- venues.tables: JSON array of seats per table, e.g. [2,2,4,4,6] → table 1..5. Empty/NULL = usual booking by capacity.
ALTER TABLE venues ADD COLUMN tables TEXT;
ALTER TABLE bookings ADD COLUMN guests INTEGER;     -- number of guests (table booking)
ALTER TABLE bookings ADD COLUMN table_no INTEGER;   -- 1-based index in venues.tables
CREATE INDEX IF NOT EXISTS bookings_table ON bookings(venue_id, date, table_no, status);
