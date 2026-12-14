CREATE TABLE IF NOT EXISTS live_studio (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  document TEXT NOT NULL
);
INSERT OR IGNORE INTO live_studio VALUES (1, 0, 'null');
