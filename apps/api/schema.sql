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

-- Doble opt-in: solo cuentan las altas con el email confirmado.
-- Al crear confirmed_at, DEFAULT NOW() rellena las altas que ya existían (se
-- dan por confirmadas); después se quita el valor por defecto, así que las
-- altas nuevas empiezan sin confirmar. El token se guarda como hash SHA-256.
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE waitlist ALTER COLUMN confirmed_at DROP DEFAULT;
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS confirm_token_hash CHAR(64);
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS confirm_sent_at TIMESTAMPTZ;
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS public_alias VARCHAR(32);
CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_confirm_token ON waitlist (confirm_token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_public_alias ON waitlist (public_alias) WHERE public_alias IS NOT NULL;

CREATE TABLE IF NOT EXISTS referral_emblem_awards (
  id             BIGSERIAL PRIMARY KEY,
  participant_id INTEGER NOT NULL REFERENCES waitlist(id) ON DELETE CASCADE,
  period_start   DATE NOT NULL,
  position       INTEGER NOT NULL CHECK (position > 0),
  emblem_count   SMALLINT NOT NULL CHECK (emblem_count > 0),
  awarded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (participant_id, period_start)
);

CREATE INDEX IF NOT EXISTS idx_referral_emblem_awards_participant
  ON referral_emblem_awards (participant_id, period_start DESC);

CREATE OR REPLACE VIEW waitlist_stats AS
SELECT
  COUNT(*) FILTER (WHERE confirmed_at IS NOT NULL)                                                AS total,
  COUNT(*) FILTER (WHERE confirmed_at IS NOT NULL AND created_at > NOW() - INTERVAL '7 days')   AS last_7_days,
  COUNT(*) FILTER (WHERE confirmed_at IS NOT NULL AND created_at > NOW() - INTERVAL '24 hours') AS last_24h,
  COUNT(*) FILTER (WHERE confirmed_at IS NULL)                                                    AS pending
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

-- Recordatorio único a quien no confirma y programa de invitaciones.
-- ref_code: código propio que recibe cada alta al confirmar su email.
-- referred_by: código de quien le invitó (se fija en la primera alta).
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS ref_code    VARCHAR(12);
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS referred_by VARCHAR(12);
ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS affiliate_code_sent_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_ref_code    ON waitlist (ref_code);
CREATE INDEX        IF NOT EXISTS idx_waitlist_referred_by ON waitlist (referred_by);
CREATE INDEX IF NOT EXISTS idx_waitlist_referrer_confirmed ON waitlist (referred_by, confirmed_at)
  WHERE referred_by IS NOT NULL AND confirmed_at IS NOT NULL;

-- Cuentas para la demo: las cuentas siempre quedan vinculadas a una entrada
-- de la lista, y solo se habilitan cuando su email está verificado.
CREATE TABLE IF NOT EXISTS account_users (
  id                 BIGSERIAL PRIMARY KEY,
  waitlist_id        INTEGER NOT NULL UNIQUE REFERENCES waitlist(id) ON DELETE CASCADE,
  email              VARCHAR(320) NOT NULL UNIQUE,
  password_hash      TEXT NOT NULL,
  privacy_consent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  email_confirmed_at TIMESTAMPTZ,
  confirm_token_hash CHAR(64),
  confirm_sent_at    TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_users_confirm_token
  ON account_users (confirm_token_hash) WHERE confirm_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS account_sessions (
  id         BIGSERIAL PRIMARY KEY,
  account_id BIGINT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_account_sessions_expiry ON account_sessions (expires_at);

-- Direcciones Stellar (StrKey de 56 caracteres: G… cuenta, C… contrato).
-- Antes se validaban como direcciones EVM de 42 caracteres.
ALTER TABLE beta_accounts ALTER COLUMN smart_account TYPE VARCHAR(56);
ALTER TABLE beta_accounts ALTER COLUMN owner TYPE VARCHAR(56);

-- Reto de testnet: un registro por persona y día natural (hora peninsular)
-- del reto ya cerrado en el que ahorró. Lo escribe el cierre nocturno. Solo se guarda la fecha.
-- Una invitación cuenta cuando la persona invitada completa 7 días distintos:
-- referral_qualified_at guarda cuándo llegó al séptimo.
CREATE TABLE IF NOT EXISTS challenge_period_days (
  account_id  BIGINT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  period_date DATE   NOT NULL,
  closed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (account_id, period_date)
);
ALTER TABLE account_users ADD COLUMN IF NOT EXISTS referral_qualified_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_account_users_referral_qualified
  ON account_users (waitlist_id) WHERE referral_qualified_at IS NOT NULL;

-- Emblema Fundador: número de edición por fase, en orden de llegada al primer
-- día cerrado del reto. Se asigna una vez y nunca se reutiliza (la secuencia
-- no retrocede aunque se borre una cuenta).
CREATE SEQUENCE IF NOT EXISTS founder_testnet_edition_seq START 1;
ALTER TABLE account_users ADD COLUMN IF NOT EXISTS founder_testnet_edition INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_users_founder_testnet_edition
  ON account_users (founder_testnet_edition) WHERE founder_testnet_edition IS NOT NULL;

-- Límites de peticiones compartidos entre instancias (apps/api/rate-limit-store.js).
CREATE TABLE IF NOT EXISTS rate_limits (
  key      TEXT PRIMARY KEY,
  hits     INT NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);
