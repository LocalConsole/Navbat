-- Venue description and logo (2026-12-01):
--   npx wrangler d1 execute navbat-bot --remote --file=migrations/003_description_logo.sql
ALTER TABLE venues ADD COLUMN description TEXT;   -- shown to clients on the venue card
ALTER TABLE venues ADD COLUMN photo TEXT;         -- Telegram file_id of the logo / photo
