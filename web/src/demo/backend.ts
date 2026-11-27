/**
 * «Сервер в браузере» для статического демо (GitHub Pages): повторяет API из server/src/index.js,
 * но хранит всё в localStorage этого устройства. Включается сборкой `npm run build:demo`.
 * Бот не шлёт уведомлений, а оплата — всегда демо. Логика брони (30 минут, сгорание, чек-ин, 3 часа) — как на сервере.
 */
import type { Booking, Campus, Config, MenuCategory, MenuItem, User } from '../types';

const BASE = import.meta.env.BASE_URL;
const KEY = 'safia-campus-demo-db';
const MIN = 60_000;
const CFG = { holdMinutes: 30, payWindowMinutes: 10, sessionHours: 3, minDeposit: 0, staffKey: 'safia-staff' };
const HOLDING = ['pending_payment', 'confirmed', 'checked_in'];

type RawSeat = { id: string; row: number; col: number; features: string[] };
type RawZone = { key: string; name: string; desc?: string; icon: string; cols?: number; seats: RawSeat[] };
type RawCampus = Omit<Campus, 'total' | 'free' | 'zones'> & { zones: RawZone[] };
type Row = {
  id: string; code: string; user_id: number; campus_id: string; seat_id: string;
  items: Booking['items']; total: number; status: Booking['status']; created_at: number;
  pay_deadline: number | null; paid_at: number | null; expires_at: number | null;
  checked_in_at: number | null; ends_at: number | null; finished_at: number | null;
};
type DbUser = { tg_id: number; first_name: string; username: string; full_name: string | null; phone: string | null; institution: string | null; role: string | null };
type Db = { users: Record<string, DbUser>; bookings: Row[] };

class HttpError extends Error {}

// ---------- статические данные ----------
let dataPromise: Promise<{ campuses: RawCampus[]; features: Record<string, string>; menu: MenuCategory[] }> | null = null;
function data() {
  dataPromise ??= Promise.all([
    fetch(`${BASE}demo/campuses.json`).then((r) => r.json()),
    fetch(`${BASE}demo/menu.json`).then((r) => r.json()),
  ]).then(([c, menu]) => ({ campuses: c.campuses, features: c.features, menu }));
  return dataPromise;
}

// ---------- «база» ----------
const load = (): Db => { try { return JSON.parse(localStorage.getItem(KEY) || '') as Db; } catch { return { users: {}, bookings: [] }; } };
const save = (db: Db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* приватный режим */ } };
const now = () => Date.now();
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPH[b % ALPH.length]).join('');

/** Жизненный цикл по времени — то же, что sweep() на сервере, только «лениво» при каждом запросе */
function sweep(db: Db) {
  const t = now();
  for (const r of db.bookings) {
    if (r.status === 'pending_payment' && (r.pay_deadline ?? 0) < t) { r.status = 'payment_expired'; r.finished_at = t; }
    else if (r.status === 'confirmed' && (r.expires_at ?? 0) < t) { r.status = 'expired'; r.finished_at = t; }
    else if (r.status === 'checked_in' && (r.ends_at ?? 0) < t) { r.status = 'completed'; r.finished_at = t; }
  }
}

/**
 * Чтобы схема не была пустой: «другие гости» занимают ~20–35% мест.
 * Детерминированно от кампуса и текущего получаса — занятость меняется со временем, но не прыгает при обновлении.
 */
function othersBusy(campusId: string, seatId: string) {
  const slot = Math.floor(now() / (30 * MIN));
  let h = 2166136261;
  for (const ch of `${campusId}:${seatId}:${slot}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const share = 0.2 + ((campusId.charCodeAt(0) * 7) % 16) / 100;
  return ((h >>> 0) % 1000) / 1000 < share;
}

function currentUser(db: Db): DbUser {
  const tg = (window as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id: number; first_name?: string; username?: string } } } } }).Telegram?.WebApp;
  const devId = Number(new URLSearchParams(location.search).get('dev')) || 1;
  const u = tg?.initDataUnsafe?.user ?? { id: devId, first_name: 'Гость' };
  const key = String(u.id);
  db.users[key] ??= { tg_id: u.id, first_name: u.first_name || '', username: u.username || '', full_name: null, phone: null, institution: null, role: null };
  return db.users[key];
}

const publicUser = (u: DbUser): User => ({
  id: u.tg_id, firstName: u.first_name, username: u.username, fullName: u.full_name, phone: u.phone,
  institution: u.institution, role: u.role, registered: Boolean(u.full_name && u.phone),
});

function findSeat(campuses: RawCampus[], campusId: string, seatId: string) {
  const campus = campuses.find((c) => c.id === campusId);
  for (const zone of campus?.zones ?? []) {
    const seat = zone.seats.find((s) => s.id === seatId);
    if (seat) return { campus: campus!, zone, seat };
  }
  return null;
}

function toBooking(campuses: RawCampus[], r: Row): Booking {
  const f = findSeat(campuses, r.campus_id, r.seat_id);
  const c = f?.campus;
  return {
    id: r.id, code: r.code, status: r.status,
    campus: { id: c?.id ?? r.campus_id, name: c?.name ?? '', address: c?.address ?? '', lat: c?.lat ?? 0, lng: c?.lng ?? 0 },
    seat: { id: r.seat_id, zone: f?.zone.name ?? '', features: f?.seat.features ?? [] },
    items: r.items, total: r.total, createdAt: r.created_at, payDeadline: r.pay_deadline, paidAt: r.paid_at,
    expiresAt: r.expires_at, checkedInAt: r.checked_in_at, endsAt: r.ends_at, finishedAt: r.finished_at,
  };
}

const holdingRows = (db: Db, campusId: string) => db.bookings.filter((b) => b.campus_id === campusId && HOLDING.includes(b.status));

// ---------- маршруты ----------
export async function demoRequest<T>(path: string, init: RequestInit & { staffKey?: string } = {}): Promise<T> {
  const { campuses, features, menu } = await data();
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const db = load();
  sweep(db);
  const me = currentUser(db);
  const [pathname] = path.split('?');
  const seg = pathname.split('/').filter(Boolean);
  const own = (id: string) => {
    const r = db.bookings.find((b) => b.id === id);
    if (!r || r.user_id !== me.tg_id) throw new HttpError('Бронь не найдена');
    return r;
  };
  const done = <R>(v: R) => { save(db); return new Promise<T>((res) => setTimeout(() => res(v as unknown as T), 120)); }; // лёгкая «сетевая» задержка

  if (method === 'GET' && pathname === '/config') {
    const cfg: Config = { holdMinutes: CFG.holdMinutes, payWindowMinutes: CFG.payWindowMinutes, sessionHours: CFG.sessionHours, minDeposit: CFG.minDeposit, paymentsLive: false, features };
    return done(cfg);
  }
  if (method === 'GET' && pathname === '/menu') return done(menu);

  const seatState = (c: RawCampus) => {
    const mine = new Map(holdingRows(db, c.id).map((b) => [b.seat_id, b.user_id]));
    return (s: RawSeat) => ({ busy: mine.has(s.id) || othersBusy(c.id, s.id), mine: mine.get(s.id) === me.tg_id });
  };

  if (method === 'GET' && pathname === '/campuses') {
    return done(campuses.map((c) => {
      const st = seatState(c);
      const seats = c.zones.flatMap((z) => z.seats);
      return { ...c, total: seats.length, free: seats.filter((s) => !st(s).busy).length, zones: c.zones.map(({ key, name, icon }) => ({ key, name, icon })) };
    }));
  }
  if (method === 'GET' && seg[0] === 'campuses' && seg[1]) {
    const c = campuses.find((x) => x.id === seg[1]);
    if (!c) throw new HttpError('Кампус не найден');
    const st = seatState(c);
    const zones = c.zones.map((z) => ({ ...z, seats: z.seats.map((s) => ({ ...s, ...st(s) })) }));
    const all = zones.flatMap((z) => z.seats);
    return done({ ...c, zones, total: all.length, free: all.filter((s) => !s.busy).length });
  }

  if (method === 'GET' && pathname === '/me') {
    const active = db.bookings.filter((b) => b.user_id === me.tg_id && HOLDING.includes(b.status)).sort((a, b) => b.created_at - a.created_at)[0];
    return done({ user: publicUser(me), active: active ? toBooking(campuses, active) : null });
  }

  if (method === 'POST' && pathname === '/register') {
    const name = String(body.fullName || '').trim().replace(/\s+/g, ' ');
    const tel = String(body.phone || '').replace(/[^\d+]/g, '');
    if (name.length > 40 || !/^[\p{L}\s'‘’ʻʼ`-]+$/u.test(name) || name.replace(/[^\p{L}]/gu, '').length < 2) throw new HttpError('Имя: только буквы, минимум 2');
    if (!/^\+998\d{9}$/.test(tel)) throw new HttpError('Номер в формате +998 (XX) XXX-XX-XX');
    if (!body.termsVersion) throw new HttpError('Примите условия оферты и политику конфиденциальности');
    Object.assign(me, { full_name: name, phone: tel, institution: String(body.institution || ''), role: String(body.role || 'student') });
    return done({ user: publicUser(me) });
  }

  if (method === 'GET' && pathname === '/bookings') {
    return done(db.bookings.filter((b) => b.user_id === me.tg_id).sort((a, b) => b.created_at - a.created_at).slice(0, 50).map((r) => toBooking(campuses, r)));
  }

  if (method === 'POST' && pathname === '/bookings') {
    if (!(me.full_name && me.phone)) throw new HttpError('Сначала пройдите регистрацию');
    const f = findSeat(campuses, body.campusId, body.seatId);
    if (!f) throw new HttpError('Место не найдено');
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) throw new HttpError('Выберите блюдо или напиток в качестве залога');
    const byId = new Map<string, MenuItem>(menu.flatMap((c) => c.items.map((i) => [i.id, i])));
    const lines = items.map(({ id, qty }: { id: string; qty: number }) => {
      const it = byId.get(id);
      if (!it) throw new HttpError('Позиция меню не найдена');
      return { id: it.id, name: it.name, price: it.price, qty: Math.max(1, Math.min(10, Number(qty) | 0)), image: it.image };
    });
    if (db.bookings.some((b) => b.user_id === me.tg_id && HOLDING.includes(b.status))) throw new HttpError('У вас уже есть активная бронь');
    if (holdingRows(db, f.campus.id).some((b) => b.seat_id === f.seat.id) || othersBusy(f.campus.id, f.seat.id)) throw new HttpError('Это место только что заняли — выберите другое');
    const t = now();
    const r: Row = {
      id: crypto.randomUUID(), code: genCode(), user_id: me.tg_id, campus_id: f.campus.id, seat_id: f.seat.id,
      items: lines, total: lines.reduce((s: number, l: { price: number; qty: number }) => s + l.price * l.qty, 0), status: 'pending_payment', created_at: t,
      pay_deadline: t + CFG.payWindowMinutes * MIN, paid_at: null, expires_at: null, checked_in_at: null, ends_at: null, finished_at: null,
    };
    db.bookings.push(r);
    return done({ booking: toBooking(campuses, r), invoiceUrl: null, demo: true });
  }

  if (method === 'GET' && seg[0] === 'bookings' && seg.length === 2) return done(toBooking(campuses, own(seg[1])));

  if (method === 'POST' && seg[0] === 'bookings' && seg.length === 3) {
    const r = own(seg[1]);
    const t = now();
    switch (seg[2]) {
      case 'pay-demo':
        if (r.status !== 'pending_payment') throw new HttpError('Бронь уже не ожидает оплаты');
        Object.assign(r, { status: 'confirmed', paid_at: t, expires_at: t + CFG.holdMinutes * MIN });
        return done({ booking: toBooking(campuses, r) });
      case 'cancel':
        if (!['pending_payment', 'confirmed'].includes(r.status)) throw new HttpError('Эту бронь нельзя отменить');
        Object.assign(r, { status: 'cancelled', finished_at: t });
        return done(toBooking(campuses, r));
      case 'finish':
        if (r.status !== 'checked_in') throw new HttpError('Сессия не активна');
        Object.assign(r, { status: 'completed', finished_at: t });
        return done(toBooking(campuses, r));
      case 'demo-checkin':
        if (r.status !== 'confirmed') throw new HttpError('Бронь уже не ожидает прихода');
        Object.assign(r, { status: 'checked_in', checked_in_at: t, ends_at: t + CFG.sessionHours * 60 * MIN });
        return done(toBooking(campuses, r));
    }
  }

  // ---------- кассир ----------
  if (seg[0] === 'staff') {
    if (init.staffKey !== CFG.staffKey) throw new HttpError('Неверный ключ сотрудника');
    if (method === 'GET' && seg[1] === 'bookings') {
      return done(db.bookings.filter((b) => ['confirmed', 'checked_in'].includes(b.status)).map((r) => {
        const u = db.users[String(r.user_id)];
        return { ...toBooking(campuses, r), guest: { name: u?.full_name ?? '', phone: u?.phone ?? '' } };
      }));
    }
    if (method === 'POST' && seg[1] === 'checkin') {
      const code = String(body.code || '').trim().toUpperCase().replace(/^SAFIA:/, '');
      const r = db.bookings.find((b) => b.code === code);
      if (!r) throw new HttpError('Код не найден');
      if (r.status === 'expired') throw new HttpError('Бронь сгорела: гость не пришёл вовремя');
      if (r.status !== 'confirmed') throw new HttpError(`Чек-ин невозможен (статус: ${r.status})`);
      const t = now();
      Object.assign(r, { status: 'checked_in', checked_in_at: t, ends_at: t + CFG.sessionHours * 60 * MIN });
      return done(toBooking(campuses, r));
    }
  }

  throw new HttpError('Ошибка сети');
}
