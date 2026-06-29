CREATE TABLE IF NOT EXISTS waitlist (
  id           SERIAL PRIMARY KEY,
  email        VARCHAR(320) NOT NULL UNIQUE,
  country      VARCHAR(100) NOT NULL,
  deposit_size VARCHAR(50)  NOT NULL,
  source       VARCHAR(100) DEFAULT 'landing_waitlist',
  ip_address   INET,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_waitlist_email   ON waitlist (email);
CREATE INDEX IF NOT EXISTS idx_waitlist_created ON waitlist (created_at DESC);

CREATE OR REPLACE VIEW waitlist_stats AS
SELECT
  COUNT(*)                                                            AS total,
  COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')    AS last_7_days,
  COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours')  AS last_24h
FROM waitlist;
