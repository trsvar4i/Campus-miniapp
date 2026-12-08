import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, HOLDING } from './db.js';
import { CAMPUSES, FEATURES, findSeat, totalSeats } from './campuses.js';
import { botEnabled, sendMessage, startPolling, tg, verifyInitData } from './telegram.js';
import { createAssistant } from './assistant.js';
import { BALANCE_DAYS, walletOf } from './wallet.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const cfg = {
  port: Number(process.env.PORT || 3001),
  holdMinutes: Number(process.env.HOLD_MINUTES || 30), // время на приход после оплаты
  payWindowMinutes: Number(process.env.PAY_WINDOW_MINUTES || 10), // сколько держим место до оплаты
  sessionHours: Number(process.env.SESSION_HOURS || 3), // сколько длится сессия после чек-ина
  minDeposit: Number(process.env.MIN_DEPOSIT || 0),
  providerToken: process.env.PROVIDER_TOKEN || '', // Click / Payme через @BotFather → Payments
  webAppUrl: process.env.WEBAPP_URL || '',
  webhookUrl: process.env.WEBHOOK_URL || '',
  staffKey: process.env.STAFF_KEY || 'safia-staff',
  // PIN панели кампуса: кассир (один кампус на выбор) и менеджер (все кампусы)
  staffPin: process.env.STAFF_PIN || '1234',
  managerPin: process.env.MANAGER_PIN || '0000',
  devAuth: process.env.DEV_AUTH === '1' || !botEnabled(),
};
const paymentsLive = () => Boolean(cfg.providerToken && botEnabled());
const MIN = 60_000;

// ---------- Меню ----------
const MENU = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/menu.json'), 'utf8'));
const ITEMS = new Map(MENU.flatMap((c) => c.items.map((i) => [i.id, { ...i, category: c.name }])));
const askAssistant = createAssistant(MENU);
const assistantRequests = new Set();
const readChat = db.prepare('SELECT state FROM assistant_chats WHERE user_id = ?');
const saveChat = db.prepare('INSERT INTO assistant_chats (user_id, state) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET state = excluded.state');
const deleteChat = db.prepare('DELETE FROM assistant_chats WHERE user_id = ?');

function assistantChat(userId) {
  const row = readChat.get(userId);
  return row ? JSON.parse(row.state) : { messages: [], budget: null, preferences: '' };
}

// ---------- Helpers ----------
const now = () => Date.now();
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from(crypto.randomBytes(6), (b) => ALPH[b % ALPH.length]).join('');
const fmt = (n) => n.toLocaleString('ru-RU').replace(/,/g, ' ');
const hhmm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function rowToBooking(r) {
  if (!r) return null;
  const campus = CAMPUSES.find((c) => c.id === r.campus_id);
  const found = findSeat(r.campus_id, r.seat_id);
  return {
    id: r.id, code: r.code, status: r.status,
    campus: campus && { id: campus.id, name: campus.name, address: campus.address, lat: campus.lat, lng: campus.lng },
    seat: { id: r.seat_id, zone: found?.zone.name, features: found?.seat.features || [] },
    orderStatus: r.order_status || 'new',
    items: JSON.parse(r.items), total: r.total, bonus: r.bonus || 0,
    createdAt: r.created_at, payDeadline: r.pay_deadline, paidAt: r.paid_at,
    expiresAt: r.expires_at, checkedInAt: r.checked_in_at, endsAt: r.ends_at, finishedAt: r.finished_at,
  };
}

const getBooking = (id) => db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
const walletFor = (userId) =>
  walletOf(db.prepare('SELECT * FROM bookings WHERE user_id = ?').all(userId).map(rowToBooking));
const activeBookingOf = (userId) =>
  db.prepare(`SELECT * FROM bookings WHERE user_id = ? AND status IN (${HOLDING.map(() => '?').join(',')}) ORDER BY created_at DESC LIMIT 1`)
    .get(userId, ...HOLDING);
const occupiedSeats = (campusId) => [
  ...db.prepare(`SELECT seat_id, user_id FROM bookings WHERE campus_id = ? AND status IN (${HOLDING.map(() => '?').join(',')})`).all(campusId, ...HOLDING),
  ...db.prepare('SELECT seat_id, NULL AS user_id FROM seat_blocks WHERE campus_id = ?').all(campusId),
];

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---------- Жизненный цикл брони ----------
function confirmBooking(id, paymentRef) {
  const r = getBooking(id);
  if (!r || r.status !== 'pending_payment') return null;
  const t = now();
  db.prepare(`UPDATE bookings SET status='confirmed', paid_at=?, expires_at=?, payment_ref=? WHERE id=?`)
    .run(t, t + cfg.holdMinutes * MIN, paymentRef || null, id);
  const b = rowToBooking(getBooking(id));
  sendMessage(r.user_id,
    `✅ <b>Место ${b.seat.id} забронировано</b>\n${b.campus.name} · ${b.seat.zone}\n\n` +
    `Приходите до <b>${hhmm(b.expiresAt)}</b> и назовите код <b>${b.code}</b> на кассе — там же получите заказ.\n` +
    `Не успеете за ${cfg.holdMinutes} минут — место освободится, а деньги останутся на балансе SAFIA на ${BALANCE_DAYS} дней.`);
  return b;
}

function sweep() {
  const t = now();
  db.prepare(`UPDATE bookings SET status='payment_expired', finished_at=? WHERE status='pending_payment' AND pay_deadline < ?`).run(t, t);

  for (const r of db.prepare(`SELECT * FROM bookings WHERE status='confirmed' AND expires_at < ?`).all(t)) {
    db.prepare(`UPDATE bookings SET status='expired', finished_at=? WHERE id=?`).run(t, r.id);
    sendMessage(r.user_id, `⌛️ Бронь <b>${r.code}</b> (место ${r.seat_id}) снята — вы не пришли за ${cfg.holdMinutes} минут. ${fmt(r.total)} сум на вашем балансе SAFIA на ${BALANCE_DAYS} дней.`);
  }
  for (const r of db.prepare(`SELECT * FROM bookings WHERE status='confirmed' AND reminded=0 AND expires_at - ? < ?`).all(t, 10 * MIN)) {
    db.prepare(`UPDATE bookings SET reminded=1 WHERE id=?`).run(r.id);
    sendMessage(r.user_id, `⏰ Осталось меньше 10 минут, чтобы прийти на место <b>${r.seat_id}</b>. Код: <b>${r.code}</b>`);
  }
  for (const r of db.prepare(`SELECT * FROM bookings WHERE status='checked_in' AND ends_at < ?`).all(t)) {
    db.prepare(`UPDATE bookings SET status='completed', finished_at=? WHERE id=?`).run(t, r.id);
    sendMessage(r.user_id, `👋 Сессия на месте ${r.seat_id} завершена. Спасибо, что были в SAFIA Campus!`);
  }
}
setInterval(sweep, 10_000);

// ---------- Telegram updates (webhook или polling) ----------
async function onUpdate(u) {
  if (u.pre_checkout_query) {
    const q = u.pre_checkout_query;
    const r = getBooking(q.invoice_payload);
    const ok = r && r.status === 'pending_payment' && r.pay_deadline > now() && (r.total - r.bonus) * 100 === q.total_amount;
    await tg('answerPreCheckoutQuery', ok
      ? { pre_checkout_query_id: q.id, ok: true }
      : { pre_checkout_query_id: q.id, ok: false, error_message: 'Время на оплату истекло или место уже занято. Забронируйте заново.' });
    return;
  }
  const m = u.message;
  if (!m) return;
  if (m.successful_payment) {
    confirmBooking(m.successful_payment.invoice_payload, m.successful_payment.provider_payment_charge_id);
    return;
  }
  if (m.text?.startsWith('/start')) {
    await sendMessage(m.chat.id,
      `<b>SAFIA Campus</b> — места для учёбы и работы в кампусах SAFIA при университетах Ташкента.\n\n` +
      `🔌 Розетки и все нужные входы у каждого места\n☕️ Залог за место — ваш заказ из меню SAFIA\n⏱ После оплаты у вас ${cfg.holdMinutes} минут, чтобы прийти`,
      cfg.webAppUrl ? { reply_markup: { inline_keyboard: [[{ text: 'Забронировать место', web_app: { url: cfg.webAppUrl } }]] } } : {});
  }
}

// ---------- HTTP ----------
const app = express();
app.use(express.json({ limit: '100kb' }));

app.post('/tg/webhook', (req, res) => {
  if (process.env.WEBHOOK_SECRET && req.get('x-telegram-bot-api-secret-token') !== process.env.WEBHOOK_SECRET) return res.sendStatus(403);
  onUpdate(req.body).catch((e) => console.error(e));
  res.sendStatus(200);
});

function auth(req, _res, next) {
  const h = req.get('authorization') || '';
  let user = h.startsWith('tma ') ? verifyInitData(h.slice(4)) : null;
  if (!user && cfg.devAuth) {
    try { user = JSON.parse(decodeURIComponent(req.get('x-dev-user') || 'null')); } catch { /* ignore */ }
    user ||= { id: 1, first_name: 'Гость' };
  }
  if (!user?.id) return next(new HttpError(401, 'Откройте приложение из Telegram'));
  db.prepare(`INSERT INTO users (tg_id, first_name, username, created_at) VALUES (?, ?, ?, ?)
              ON CONFLICT(tg_id) DO UPDATE SET first_name=excluded.first_name, username=excluded.username`)
    .run(user.id, user.first_name || '', user.username || '', now());
  req.user = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(user.id);
  next();
}
const staffRole = (key) => (key === cfg.managerPin ? 'manager' : key === cfg.staffPin || key === cfg.staffKey ? 'cashier' : null);
const staff = (req, _res, next) => (staffRole(req.get('x-staff-key')) ? next() : next(new HttpError(403, 'Неверный ключ сотрудника')));

const api = express.Router();
// Ответы API не кешируем: меню и брони должны быть свежими (ETag всё равно экономит трафик)
api.use((_req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); });

api.get('/config', (_req, res) => res.json({
  holdMinutes: cfg.holdMinutes, payWindowMinutes: cfg.payWindowMinutes, sessionHours: cfg.sessionHours,
  minDeposit: cfg.minDeposit, paymentsLive: paymentsLive(), features: FEATURES,
}));

api.get('/menu', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=600');
  res.json(MENU);
});

api.get('/assistant/chat', auth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ messages: assistantChat(req.user.tg_id).messages, available: Boolean(process.env.OPENAI_API_KEY?.trim()) });
});

api.delete('/assistant/chat', auth, (req, res) => {
  const id = req.user.tg_id;
  if (assistantRequests.has(id)) throw new HttpError(409, 'Дождитесь ответа ассистента.');
  deleteChat.run(id);
  res.json({ ok: true });
});

api.post('/assistant/chat', auth, async (req, res) => {
  const id = req.user.tg_id;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new HttpError(503, 'Чат недоступен. На сервере нужно настроить OPENAI_API_KEY.');
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 1000) throw new HttpError(400, 'Напишите сообщение до 1000 символов.');
  if (assistantRequests.has(id)) throw new HttpError(409, 'Дождитесь ответа ассистента.');
  if (assistantRequests.size >= 5) throw new HttpError(429, 'Ассистент занят. Попробуйте ещё раз через минуту.');
  const lang = ['ru', 'en', 'uz'].includes(req.body.lang) ? req.body.lang : 'ru';
  const { messages, budget, preferences } = assistantChat(id);
  assistantRequests.add(id);
  try {
    const reply = await askAssistant({ key, model: process.env.OPENAI_MODEL || 'gpt-5-mini',
      text, lang, history: messages, budget, preferences });
    const updated = [...messages, { role: 'user', text }, reply.message].slice(-40);
    saveChat.run(id, JSON.stringify({ messages: updated, budget: reply.budget, preferences: reply.preferences }));
    res.json({ messages: updated });
  } catch (error) {
    console.error('Assistant request failed:', error.message);
    throw new HttpError(502, 'Ассистент сейчас не ответил. Попробуйте отправить сообщение ещё раз.');
  } finally {
    assistantRequests.delete(id);
  }
});

api.get('/campuses', (_req, res) => {
  res.json(CAMPUSES.map((c) => {
    const total = totalSeats(c);
    const busy = occupiedSeats(c.id).length;
    return {
      id: c.id, name: c.name, fullName: c.fullName, kind: c.kind, address: c.address, lat: c.lat, lng: c.lng,
      hours: c.hours, color: c.color, total, free: total - busy,
      zones: c.zones.map((z) => ({ key: z.key, name: z.name, icon: z.icon })),
    };
  }));
});

api.get('/campuses/:id', auth, (req, res) => {
  const c = CAMPUSES.find((x) => x.id === req.params.id);
  if (!c) throw new HttpError(404, 'Кампус не найден');
  const busy = new Map(occupiedSeats(c.id).map((o) => [o.seat_id, o.user_id]));
  const total = totalSeats(c);
  res.json({
    ...c, total, free: total - busy.size,
    zones: c.zones.map((z) => ({
      ...z,
      seats: z.seats.map((s) => ({ ...s, busy: busy.has(s.id), mine: busy.get(s.id) === req.user.tg_id })),
    })),
  });
});

const publicUser = (u) => ({
  id: u.tg_id, firstName: u.first_name, username: u.username,
  fullName: u.full_name, phone: u.phone, institution: u.institution, role: u.role,
  registered: Boolean(u.full_name && u.phone),
});

api.get('/me', auth, (req, res) => {
  res.json({ user: publicUser(req.user), active: rowToBooking(activeBookingOf(req.user.tg_id)), wallet: walletFor(req.user.tg_id) });
});

api.post('/register', auth, (req, res) => {
  const { fullName, phone, institution, role, termsVersion } = req.body || {};
  const name = String(fullName || '').trim().replace(/\s+/g, ' ');
  const tel = String(phone || '').replace(/[^\d+]/g, '');
  if (name.length > 40 || !/^[\p{L}\s'‘’ʻʼ`-]+$/u.test(name) || name.replace(/[^\p{L}]/gu, '').length < 2)
    throw new HttpError(400, 'Имя: только буквы, минимум 2');
  if (!/^\+998\d{9}$/.test(tel)) throw new HttpError(400, 'Номер в формате +998 (XX) XXX-XX-XX');
  if (!termsVersion) throw new HttpError(400, 'Примите условия оферты и политику конфиденциальности');
  db.prepare('UPDATE users SET full_name=?, phone=?, institution=?, role=?, terms_version=?, terms_accepted_at=? WHERE tg_id=?')
    .run(name.slice(0, 80), tel, String(institution || '').slice(0, 60), String(role || 'student').slice(0, 20), String(termsVersion).slice(0, 20), Date.now(), req.user.tg_id);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE tg_id=?').get(req.user.tg_id)) });
});

api.get('/bookings', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM bookings WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(req.user.tg_id);
  res.json(rows.map(rowToBooking));
});

api.post('/bookings', auth, async (req, res) => {
  const u = req.user;
  if (!(u.full_name && u.phone)) throw new HttpError(403, 'Сначала пройдите регистрацию');
  const { campusId, seatId, items } = req.body || {};
  const found = findSeat(campusId, seatId);
  if (!found) throw new HttpError(404, 'Место не найдено');
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Выберите блюдо или напиток в качестве залога');

  const lines = items.map(({ id, qty }) => {
    const it = ITEMS.get(id);
    const q = Math.max(1, Math.min(10, Number(qty) | 0));
    if (!it) throw new HttpError(400, 'Позиция меню не найдена');
    return { id: it.id, name: it.name, price: it.price, qty: q, image: it.image };
  });
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  if (total < cfg.minDeposit) throw new HttpError(400, `Минимальный залог — ${fmt(cfg.minDeposit)} сум`);

  const wallet = walletFor(u.tg_id);
  if (wallet.blockedUntil) throw new HttpError(403, 'Бронь временно закрыта из-за неявок');
  const bonus = Math.min(wallet.balance, total);

  const id = crypto.randomUUID();
  const t = now();
  tx(() => {
    if (activeBookingOf(u.tg_id)) throw new HttpError(409, 'У вас уже есть активная бронь');
    if (occupiedSeats(campusId).some((o) => o.seat_id === seatId)) throw new HttpError(409, 'Это место только что заняли — выберите другое');
    db.prepare(`INSERT INTO bookings (id, code, user_id, campus_id, seat_id, items, total, bonus, status, created_at, pay_deadline)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?)`)
      .run(id, genCode(), u.tg_id, campusId, seatId, JSON.stringify(lines), total, bonus, t, t + cfg.payWindowMinutes * MIN);
  });

  let invoiceUrl = null;
  if (paymentsLive() && bonus >= total) confirmBooking(id, 'balance'); // всё покрыто балансом — платить нечего
  else if (paymentsLive()) {
    invoiceUrl = await tg('createInvoiceLink', {
      title: `Место ${seatId} · ${found.campus.name}`,
      description: `Залог за место в SAFIA Campus (${found.zone.name}). Приходите в течение ${cfg.holdMinutes} минут после оплаты. Не успеете — деньги останутся на балансе SAFIA.`,
      payload: id,
      provider_token: cfg.providerToken,
      currency: 'UZS',
      prices: [
        ...lines.map((l) => ({ label: `${l.name} × ${l.qty}`, amount: l.price * l.qty * 100 })),
        ...(bonus ? [{ label: 'Баланс SAFIA', amount: -bonus * 100 }] : []),
      ],
      photo_url: lines[0].image || undefined,
    });
    if (!invoiceUrl) {
      db.prepare(`UPDATE bookings SET status='payment_failed', finished_at=? WHERE id=?`).run(now(), id);
      throw new HttpError(502, 'Не удалось создать счёт. Попробуйте ещё раз');
    }
  }
  res.status(201).json({ booking: rowToBooking(getBooking(id)), invoiceUrl, demo: !paymentsLive() });
});

const ownBooking = (req) => {
  const r = getBooking(req.params.id);
  if (!r || r.user_id !== req.user.tg_id) throw new HttpError(404, 'Бронь не найдена');
  return r;
};

// Демо-оплата, когда платёжный провайдер ещё не подключён
api.post('/bookings/:id/pay-demo', auth, (req, res) => {
  if (paymentsLive()) throw new HttpError(400, 'Демо-оплата отключена');
  const r = ownBooking(req);
  if (r.status !== 'pending_payment') throw new HttpError(409, 'Бронь уже не ожидает оплаты');
  res.json({ booking: confirmBooking(r.id, 'demo') });
});

api.get('/bookings/:id', auth, (req, res) => res.json(rowToBooking(ownBooking(req))));

api.post('/bookings/:id/cancel', auth, (req, res) => {
  const r = ownBooking(req);
  if (!['pending_payment', 'confirmed'].includes(r.status)) throw new HttpError(409, 'Эту бронь нельзя отменить');
  db.prepare(`UPDATE bookings SET status='cancelled', finished_at=? WHERE id=?`).run(now(), r.id);
  res.json(rowToBooking(getBooking(r.id)));
});

api.post('/bookings/:id/finish', auth, (req, res) => {
  const r = ownBooking(req);
  if (r.status !== 'checked_in') throw new HttpError(409, 'Сессия не активна');
  db.prepare(`UPDATE bookings SET status='completed', finished_at=? WHERE id=?`).run(now(), r.id);
  res.json(rowToBooking(getBooking(r.id)));
});

// ---------- Панель кампуса ----------
api.post('/staff/login', (req, res) => {
  const role = staffRole(String(req.body?.pin || ''));
  if (!role) throw new HttpError(403, 'Неверный PIN');
  res.json({ role });
});

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
api.get('/staff/board', staff, (req, res) => {
  sweep();
  const scope = req.query.campusId && req.query.campusId !== 'all' ? String(req.query.campusId) : null;
  const where = scope ? 'AND b.campus_id = ?' : '';
  const args = scope ? [scope] : [];
  const sel = `SELECT b.*, u.full_name, u.phone FROM bookings b JOIN users u ON u.tg_id = b.user_id`;
  const withGuest = (r) => ({ ...rowToBooking(r), guest: { name: r.full_name || '', phone: r.phone || '' } });
  const active = db.prepare(`${sel} WHERE b.status IN ('confirmed','checked_in') ${where} ORDER BY b.paid_at DESC`).all(...args);
  const today = db.prepare(`${sel} WHERE b.created_at >= ? ${where} ORDER BY b.created_at DESC`).all(startOfDay(), ...args);
  const paid = today.filter((b) => b.paid_at);
  const blocked = new Set(db.prepare('SELECT campus_id, seat_id FROM seat_blocks').all().map((b) => `${b.campus_id}:${b.seat_id}`));
  const holding = new Map(db.prepare(`SELECT campus_id, seat_id, status, code FROM bookings WHERE status IN (${HOLDING.map(() => '?').join(',')})`).all(...HOLDING).map((b) => [`${b.campus_id}:${b.seat_id}`, b]));
  res.json({
    bookings: active.map(withGuest),
    recent: today.filter((b) => ['expired', 'completed', 'cancelled'].includes(b.status)).slice(0, 12).map(withGuest),
    stats: { bookings: paid.length, arrived: paid.filter((b) => b.checked_in_at).length, expired: paid.filter((b) => b.status === 'expired').length, deposits: paid.reduce((s, b) => s + b.total, 0) },
    campuses: CAMPUSES.filter((c) => !scope || c.id === scope).map((c) => ({
      id: c.id, name: c.name,
      zones: c.zones.map((z) => ({ key: z.key, name: z.name, cols: z.cols, seats: z.seats.map((s) => {
        const k = `${c.id}:${s.id}`; const b = holding.get(k);
        return { id: s.id, state: blocked.has(k) ? 'blocked' : b ? (b.status === 'checked_in' ? 'seated' : 'waiting') : 'free', code: b?.code };
      }) })),
    })),
    storage: 'server',
  });
});

api.post('/staff/bookings/:id/order', staff, (req, res) => {
  const status = String(req.body?.status || '');
  if (!['new', 'preparing', 'served'].includes(status)) throw new HttpError(400, 'Неизвестный статус заказа');
  const r = getBooking(req.params.id);
  if (!r) throw new HttpError(404, 'Бронь не найдена');
  db.prepare('UPDATE bookings SET order_status=? WHERE id=?').run(status, r.id);
  res.json(rowToBooking(getBooking(r.id)));
});

api.post('/staff/seats/block', staff, (req, res) => {
  const { campusId, seatId, blocked } = req.body || {};
  if (!findSeat(campusId, seatId)) throw new HttpError(404, 'Место не найдено');
  if (blocked) db.prepare('INSERT OR IGNORE INTO seat_blocks (campus_id, seat_id) VALUES (?, ?)').run(campusId, seatId);
  else db.prepare('DELETE FROM seat_blocks WHERE campus_id=? AND seat_id=?').run(campusId, seatId);
  res.json({ ok: true });
});

// ---------- Сотрудник кампуса ----------
api.get('/staff/bookings', staff, (req, res) => {
  const rows = db.prepare(`SELECT b.*, u.full_name, u.phone FROM bookings b JOIN users u ON u.tg_id=b.user_id
                           WHERE b.status IN ('confirmed','checked_in') ${req.query.campusId ? 'AND b.campus_id=?' : ''}
                           ORDER BY b.paid_at DESC`).all(...(req.query.campusId ? [req.query.campusId] : []));
  res.json(rows.map((r) => ({ ...rowToBooking(r), guest: { name: r.full_name, phone: r.phone } })));
});

api.post('/staff/checkin', staff, (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/^SAFIA:/, '');
  const r = req.body?.id ? getBooking(String(req.body.id)) : db.prepare('SELECT * FROM bookings WHERE code=?').get(code);
  if (!r) throw new HttpError(404, 'Код не найден');
  if (r.status === 'expired') throw new HttpError(409, 'Бронь сгорела: гость не пришёл вовремя');
  if (r.status !== 'confirmed') throw new HttpError(409, `Чек-ин невозможен (статус: ${r.status})`);
  res.json(checkIn(r));
});

function checkIn(r) {
  const t = now();
  db.prepare(`UPDATE bookings SET status='checked_in', checked_in_at=?, ends_at=?, order_status='preparing' WHERE id=?`).run(t, t + cfg.sessionHours * 60 * MIN, r.id);
  const b = rowToBooking(getBooking(r.id));
  sendMessage(r.user_id, `🎉 Добро пожаловать! Место <b>${b.seat.id}</b> ваше до <b>${hhmm(b.endsAt)}</b>. Заказ уже готовится.`);
  return b;
}

// ТОЛЬКО ДЛЯ ДЕМО: «пропустить ожидание» — гость отмечает приход сам, как будто кассир отсканировал QR.
// В боевом режиме (подключены реальные платежи) эндпоинт выключен; в настоящем приложении такой кнопки нет.
api.post('/bookings/:id/demo-checkin', auth, (req, res) => {
  if (paymentsLive()) throw new HttpError(403, 'Доступно только в демо-режиме');
  const r = ownBooking(req);
  if (r.status !== 'confirmed') throw new HttpError(409, 'Бронь уже не ожидает прихода');
  res.json(checkIn(r));
});

// ТОЛЬКО ДЛЯ ДЕМО: «гость не пришёл», чтобы показать правило без ожидания
api.post('/bookings/:id/demo-expire', auth, (req, res) => {
  if (paymentsLive()) throw new HttpError(403, 'Доступно только в демо-режиме');
  const r = ownBooking(req);
  if (r.status !== 'confirmed') throw new HttpError(409, 'Бронь уже не ожидает прихода');
  const t = now();
  db.prepare(`UPDATE bookings SET status='expired', expires_at=?, finished_at=? WHERE id=?`).run(t, t, r.id);
  res.json(rowToBooking(getBooking(r.id)));
});

app.use('/api', api);

// Статика собранного фронтенда
const dist = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(dist)) {
  // фото меню: имя = id товара, меняются редко — пусть браузер держит их неделю
  app.use('/menu', express.static(path.join(dist, 'menu'), { maxAge: '7d' }));
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api|tg).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  if (!(err instanceof HttpError)) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Внутренняя ошибка сервера' });
});

app.listen(cfg.port, async () => {
  console.log(`SAFIA Campus API on :${cfg.port} · payments: ${paymentsLive() ? 'Telegram Payments' : 'DEMO'} · auth: ${cfg.devAuth ? 'dev' : 'telegram'}`);
  sweep();
  if (botEnabled()) {
    if (cfg.webhookUrl) {
      await tg('setWebhook', { url: `${cfg.webhookUrl}/tg/webhook`, secret_token: process.env.WEBHOOK_SECRET, allowed_updates: ['message', 'pre_checkout_query'] });
      if (cfg.webAppUrl) await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Кампусы', web_app: { url: cfg.webAppUrl } } });
    } else {
      startPolling(onUpdate);
    }
  }
});
