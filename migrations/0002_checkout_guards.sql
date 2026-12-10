-- Checkout guards (added after review round 2)

-- One unfinished checkout per customer (email + IP). Concurrent requests from the same customer
-- cannot both open a payable invoice: the second INSERT fails on this index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_one_pending_per_customer
  ON bookings (customer_email, client_ip)
  WHERE status = 'pending';

-- Back-off for reconciling stale holds whose invoice is still unresolved at Moyasar (e.g. on_hold),
-- so they cannot starve the rest of the queue.
ALTER TABLE bookings ADD COLUMN next_check_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_bookings_pending_check ON bookings (status, next_check_at, hold_expires_at);
