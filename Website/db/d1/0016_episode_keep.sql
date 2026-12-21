-- Owner pin: a kept episode is exempt from the 48-hour cleanup of "about today" shows.
ALTER TABLE episodes ADD COLUMN keep INTEGER NOT NULL DEFAULT 0;
