-- D1 schema for Petty Crimes. Apply with:
--   npx wrangler d1 execute pettycrimes --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS mysteries (
  code TEXT PRIMARY KEY,
  case_json TEXT NOT NULL,
  setup_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  player TEXT NOT NULL,
  state_json TEXT NOT NULL,
  finished INTEGER NOT NULL DEFAULT 0,
  won INTEGER NOT NULL DEFAULT 0,
  messages_used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_code ON sessions (code);
