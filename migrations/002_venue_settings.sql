-- Venue customization (2026-12-01). Run once on the existing database:
--   npx wrangler d1 execute navbat-bot --remote --file=migrations/002_venue_settings.sql
ALTER TABLE venues ADD COLUMN schedule TEXT;              -- JSON {dow: [open, close] | null}
ALTER TABLE venues ADD COLUMN slots TEXT;                 -- own start times "600,690,840"
ALTER TABLE venues ADD COLUMN break_start INTEGER;
ALTER TABLE venues ADD COLUMN break_end INTEGER;
ALTER TABLE venues ADD COLUMN lead INTEGER DEFAULT 15;    -- book at least N minutes ahead
ALTER TABLE venues ADD COLUMN horizon INTEGER DEFAULT 14; -- days ahead a client can book
ALTER TABLE venues ADD COLUMN closed TEXT DEFAULT '';     -- closed dates "YYYY-MM-DD,..."
ALTER TABLE venues ADD COLUMN deleted INTEGER DEFAULT 0;
