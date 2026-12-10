-- Consultation bookings
CREATE TABLE IF NOT EXISTS bookings (
  id                TEXT PRIMARY KEY,               -- random UUID, also the customer's private reference
  consultation_type TEXT NOT NULL CHECK (consultation_type IN ('office', 'online')),
  slot_date         TEXT NOT NULL,                  -- YYYY-MM-DD (Asia/Riyadh)
  slot_hour         INTEGER NOT NULL,               -- start hour 0-23 (Asia/Riyadh)
  amount_halalas    INTEGER NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'SAR',
  customer_name     TEXT NOT NULL,
  customer_email    TEXT NOT NULL,
  customer_phone    TEXT NOT NULL,
  notes             TEXT,
  lang              TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('ar', 'en')),
  status            TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'expired', 'failed', 'cancelled', 'paid_conflict')),
  invoice_id        TEXT UNIQUE,
  payment_id        TEXT,
  client_ip         TEXT,
  created_at        INTEGER NOT NULL,               -- epoch ms
  hold_expires_at   INTEGER NOT NULL,               -- epoch ms; a pending row stops holding the slot after this
  confirmed_at      INTEGER,
  -- Email delivery state (per recipient, so a retry never re-sends what already succeeded)
  email_attempt_at       INTEGER,                   -- last delivery attempt claim (epoch ms); claims expire after 2 min
  customer_email_sent_at INTEGER,
  staff_email_sent_at    INTEGER,                   -- also set when STAFF_EMAIL is not configured (skipped)
  emails_sent_at         INTEGER                    -- both deliveries done
);

-- One active (pending hold or confirmed) booking per slot. This is the double-booking guard.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_active_slot
  ON bookings (slot_date, slot_hour)
  WHERE status IN ('pending', 'confirmed');

CREATE INDEX IF NOT EXISTS idx_bookings_status_hold ON bookings (status, hold_expires_at);
CREATE INDEX IF NOT EXISTS idx_bookings_ip_created ON bookings (client_ip, created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings (slot_date);
