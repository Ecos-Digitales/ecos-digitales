-- Newsletter en D1. Idempotente. Los datos (correos) NO van en el repo: es público.
CREATE TABLE IF NOT EXISTS subscribers (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','unsubscribed','bounced','complained')),
  confirmation_token TEXT,
  confirmed_at TEXT,
  unsubscribe_token TEXT,
  unsubscribed_at TEXT,
  unsubscribe_reason TEXT,
  source TEXT,
  referrer_url TEXT,
  ip_address TEXT,
  last_email_sent_at TEXT,
  last_email_opened_at TEXT,
  total_emails_sent INTEGER DEFAULT 0,
  total_emails_opened INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscribers_confirmation_token ON subscribers(confirmation_token);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscribers_unsubscribe_token ON subscribers(unsubscribe_token);
CREATE INDEX IF NOT EXISTS idx_subscribers_ip_created ON subscribers(ip_address, created_at);

CREATE TABLE IF NOT EXISTS email_events (
  id TEXT PRIMARY KEY NOT NULL,
  subscriber_id TEXT REFERENCES subscribers(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('sent','delivered','opened','clicked','bounced','complained','failed')),
  resend_email_id TEXT,
  campaign_id TEXT,
  metadata TEXT DEFAULT '{}' CHECK (metadata IS NULL OR json_valid(metadata)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_events_subscriber ON email_events(subscriber_id);
CREATE INDEX IF NOT EXISTS idx_email_events_type ON email_events(event_type);
CREATE INDEX IF NOT EXISTS idx_email_events_created ON email_events(created_at DESC);
