CREATE TABLE IF NOT EXISTS catalogs (
  id BIGSERIAL PRIMARY KEY,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  complete BOOLEAN NOT NULL DEFAULT FALSE,
  source_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category, unit)
);

CREATE TABLE IF NOT EXISTS words (
  id BIGSERIAL PRIMARY KEY,
  catalog_id BIGINT NOT NULL REFERENCES catalogs(id) ON DELETE CASCADE,
  word_key TEXT NOT NULL,
  word TEXT NOT NULL,
  turkish TEXT NOT NULL DEFAULT '',
  part_of_speech TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  payload JSONB NOT NULL,
  UNIQUE (catalog_id, word_key)
);

CREATE TABLE IF NOT EXISTS videos (
  id BIGSERIAL PRIMARY KEY,
  word_id BIGINT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  clip_key TEXT NOT NULL,
  video_url TEXT NOT NULL,
  captions_url TEXT,
  title TEXT NOT NULL DEFAULT '',
  start_seconds NUMERIC NOT NULL DEFAULT 0,
  end_seconds NUMERIC NOT NULL DEFAULT 0,
  payload JSONB NOT NULL,
  UNIQUE (word_id, clip_key)
);

CREATE INDEX IF NOT EXISTS videos_word_id_idx ON videos(word_id);
CREATE INDEX IF NOT EXISTS catalogs_category_unit_idx ON catalogs(category, unit);

CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE app_users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'password';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'app_users_auth_provider_check'
  ) THEN
    ALTER TABLE app_users ADD CONSTRAINT app_users_auth_provider_check
      CHECK (auth_provider IN ('password','google'));
  END IF;
END $$;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS google_subject TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS app_users_google_subject_idx
  ON app_users(google_subject) WHERE google_subject IS NOT NULL;

-- Kullanıcı hangi sürümdeki koşulları ve gizlilik politikasını kabul ettiğini
-- denetlenebilir biçimde tutar. Pazarlama izni bu tablodan ayrı tutulur.
CREATE TABLE IF NOT EXISTS account_consents (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  terms_version TEXT NOT NULL,
  privacy_version TEXT NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'auth' CHECK (source IN ('auth','google','settings','migration'))
);
CREATE INDEX IF NOT EXISTS account_consents_user_version_idx
  ON account_consents(user_id,terms_version,privacy_version,accepted_at DESC);

CREATE TABLE IF NOT EXISTS app_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS password_reset_tokens_user_idx ON password_reset_tokens(user_id);
CREATE TABLE IF NOT EXISTS study_events (
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  word TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('video','reading')),
  PRIMARY KEY(user_id,event_id),
  CHECK(ended_at > started_at AND ended_at <= started_at + INTERVAL '30 seconds')
);
CREATE INDEX IF NOT EXISTS study_events_user_time_idx ON study_events(user_id,started_at);
CREATE TABLE IF NOT EXISTS account_visit_days (
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  local_day DATE NOT NULL,
  PRIMARY KEY(user_id,local_day)
);

-- Public reel reactions: one like and one save per user and reel.
CREATE TABLE IF NOT EXISTS reel_actions (
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  reel_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('liked','saved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, reel_key, action)
);
CREATE INDEX IF NOT EXISTS reel_actions_key_action_idx ON reel_actions(reel_key, action);

-- Google Play abonelikleri yalnızca backend doğrulamasından sonra erişim verir.
-- purchase_token_hash, ham satın alma token'ını veritabanında tutmadan tekrar
-- işleme ve aynı satın almanın birden fazla hesaba bağlanmasını engeller.
CREATE TABLE IF NOT EXISTS app_subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('google_play')),
  product_id TEXT NOT NULL,
  purchase_token_hash TEXT NOT NULL UNIQUE,
  order_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','active','grace','paused','hold','canceled','expired','revoked')),
  purchase_time TIMESTAMPTZ,
  expiry_time TIMESTAMPTZ,
  auto_renewing BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  last_verified_at TIMESTAMPTZ,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS app_subscriptions_user_status_idx
  ON app_subscriptions(user_id,status,expiry_time DESC);
CREATE INDEX IF NOT EXISTS app_subscriptions_expiry_idx
  ON app_subscriptions(expiry_time);

CREATE TABLE IF NOT EXISTS play_rtdn_events (
  message_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  purchase_token_hash TEXT,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
