-- SAFIA Campus — база демо в Cloudflare D1.
-- Применить: npx wrangler d1 execute safia-campus --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS users (
  tg_id        INTEGER PRIMARY KEY,
  first_name   TEXT NOT NULL DEFAULT '',
  username     TEXT NOT NULL DEFAULT '',
  full_name    TEXT,
  phone        TEXT,
  institution  TEXT,
  role         TEXT,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id            TEXT PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,
  user_id       INTEGER NOT NULL,
  campus_id     TEXT NOT NULL,
  seat_id       TEXT NOT NULL,
  items         TEXT NOT NULL,           -- JSON: [{id,name,price,qty,image}]
  total         INTEGER NOT NULL,
  bonus         INTEGER NOT NULL DEFAULT 0, -- сколько из total оплачено с баланса SAFIA
  status        TEXT NOT NULL,
  order_status  TEXT NOT NULL DEFAULT 'new',
  created_at    INTEGER NOT NULL,
  pay_deadline  INTEGER,
  paid_at       INTEGER,
  expires_at    INTEGER,
  checked_in_at INTEGER,
  ends_at       INTEGER,
  finished_at   INTEGER,
  reminded      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS bookings_campus_status ON bookings (campus_id, status);
CREATE INDEX IF NOT EXISTS bookings_user ON bookings (user_id, created_at);
CREATE INDEX IF NOT EXISTS bookings_status ON bookings (status);

CREATE TABLE IF NOT EXISTS seat_blocks (
  campus_id TEXT NOT NULL,
  seat_id   TEXT NOT NULL,
  PRIMARY KEY (campus_id, seat_id)
);

-- Кому бот присылает заявки (подписались PIN-кодом менеджера)
CREATE TABLE IF NOT EXISTS admins (
  chat_id    INTEGER PRIMARY KEY,
  name       TEXT,
  created_at INTEGER NOT NULL
);

-- Сообщение о брони у каждого админа — чтобы обновлять его, а не слать новое
CREATE TABLE IF NOT EXISTS tg_messages (
  booking_id TEXT NOT NULL,
  chat_id    INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  PRIMARY KEY (booking_id, chat_id)
);

-- Служебное: дата последнего «итога дня»
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);
