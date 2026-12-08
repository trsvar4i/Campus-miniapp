import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
fs.mkdirSync(dir, { recursive: true });

export const db = new DatabaseSync(path.join(dir, 'campus.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    tg_id INTEGER PRIMARY KEY,
    first_name TEXT, username TEXT,
    full_name TEXT, phone TEXT, institution TEXT, role TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    campus_id TEXT NOT NULL,
    seat_id TEXT NOT NULL,
    items TEXT NOT NULL,
    total INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    pay_deadline INTEGER,
    paid_at INTEGER,
    expires_at INTEGER,
    checked_in_at INTEGER,
    ends_at INTEGER,
    finished_at INTEGER,
    reminded INTEGER NOT NULL DEFAULT 0,
    payment_ref TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_bookings_seat ON bookings(campus_id, seat_id, status);
  CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id, status);
  CREATE TABLE IF NOT EXISTS assistant_chats (
    user_id INTEGER PRIMARY KEY REFERENCES users(tg_id),
    state TEXT NOT NULL
  );
`);

// Миграции для уже созданных баз
for (const col of ['terms_version TEXT', 'terms_accepted_at INTEGER']) {
  try { db.exec(`ALTER TABLE users ADD COLUMN ${col}`); } catch { /* колонка уже есть */ }
}
// статус заказа-залога для панели кампуса: new → preparing → served
try { db.exec(`ALTER TABLE bookings ADD COLUMN order_status TEXT NOT NULL DEFAULT 'new'`); } catch { /* уже есть */ }
// сколько из суммы брони оплачено с баланса SAFIA
try { db.exec(`ALTER TABLE bookings ADD COLUMN bonus INTEGER NOT NULL DEFAULT 0`); } catch { /* уже есть */ }
// места, временно закрытые кассиром (например, не работает розетка)
db.exec(`CREATE TABLE IF NOT EXISTS seat_blocks (campus_id TEXT NOT NULL, seat_id TEXT NOT NULL, PRIMARY KEY (campus_id, seat_id))`);

// Статусы, при которых место считается занятым
export const HOLDING = ['pending_payment', 'confirmed', 'checked_in'];
