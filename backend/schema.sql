-- schema.sql — Esquema completo de la base de datos N0Loss (idempotente)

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

-- Patrocinadores (POST /investors)
CREATE TABLE IF NOT EXISTS investors (
  id         SERIAL PRIMARY KEY,
  email      VARCHAR(320)  NOT NULL,
  reason     VARCHAR(50)   NOT NULL,
  country    VARCHAR(100)  NOT NULL,
  amount     VARCHAR(100)  NOT NULL,
  message    TEXT          NOT NULL,
  ip_address INET,
  created_at TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_investors_created ON investors (created_at DESC);

-- Formulario de patrocinadores: empresa y persona de contacto
ALTER TABLE investors ADD COLUMN IF NOT EXISTS company      VARCHAR(200);
ALTER TABLE investors ADD COLUMN IF NOT EXISTS contact_name VARCHAR(200);

-- Smart accounts vinculadas a la beta (POST /beta/link-wallet)
CREATE TABLE IF NOT EXISTS beta_accounts (
  id            SERIAL PRIMARY KEY,
  email         VARCHAR(320) NOT NULL,
  smart_account VARCHAR(42)  NOT NULL UNIQUE,
  owner         VARCHAR(42),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_beta_accounts_email ON beta_accounts (email);
