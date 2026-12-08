/**
 * «Сервер в браузере» для статического демо (GitHub Pages): повторяет API из server/src/index.js.
 * Данные — в Supabase (общие для всех устройств) или в localStorage, см. storage.ts.
 * Бот не шлёт уведомлений, оплата — всегда демо. Логика брони (30 минут, сгорание, чек-ин, 3 часа) — как на сервере.
 */
import type { Booking, Campus, Config, MenuCategory, MenuItem, User } from '../types';
import { store, type DbUser, type OrderStatus, type Row } from './storage';
import { walletOf } from '../../../server/src/wallet.js';

const BASE = import.meta.env.BASE_URL;
const MIN = 60_000;
const CFG = { holdMinutes: 30, payWindowMinutes: 10, sessionHours: 3, minDeposit: 0 };
// PIN панели кампуса (демо): кассир — один кампус на выбор, менеджер — все кампусы
export const STAFF_PINS: Record<string, 'cashier' | 'manager'> = { '1234': 'cashier', '0000': 'manager' };
const HOLDING = ['pending_payment', 'confirmed', 'checked_in'];

type RawSeat = { id: string; row: number; col: number; features: string[] };
type RawZone = { key: string; name: string; desc?: string; icon: string; cols?: number; seats: RawSeat[] };
type RawCampus = Omit<Campus, 'total' | 'free' | 'zones'> & { zones: RawZone[] };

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

const now = () => Date.now();
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPH[b % ALPH.length]).join('');
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Жизненный цикл по времени — то же, что sweep() на сервере: проверяем при чтении и записываем изменения */
async function sweep(rows: Row[]) {
  const t = now();
  const changes: Promise<void>[] = [];
  for (const r of rows) {
    let next: Partial<Row> | null = null;
    if (r.status === 'pending_payment' && (r.pay_deadline ?? 0) < t) next = { status: 'payment_expired', finished_at: t };
    else if (r.status === 'confirmed' && (r.expires_at ?? 0) < t) next = { status: 'expired', finished_at: t };
    else if (r.status === 'checked_in' && (r.ends_at ?? 0) < t) next = { status: 'completed', finished_at: t };
    if (next) { Object.assign(r, next); changes.push(store.patchBooking(r.id, next)); }
  }
  await Promise.all(changes);
  return rows;
}
const rowsOf = async (q: Parameters<typeof store.bookings>[0]) => sweep(await store.bookings(q));

/**
 * Чтобы схема не была пустой: «гости без брони» занимают ~20–35% мест.
 * Детерминированно от кампуса и текущего получаса — одинаково на всех устройствах, меняется со временем.
 */
function walkIn(campusId: string, seatId: string) {
  const slot = Math.floor(now() / (30 * MIN));
  let h = 2166136261;
  for (const ch of `${campusId}:${seatId}:${slot}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const share = 0.2 + ((campusId.charCodeAt(0) * 7) % 16) / 100;
  return ((h >>> 0) % 1000) / 1000 < share;
}

// Текущий пользователь кешируется в памяти: в облаке каждый запрос — это поход в сеть (~0,4 с)
let meCache: Promise<DbUser> | null = null;
function currentUser(): Promise<DbUser> {
  meCache ??= (async () => {
    const tg = (window as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id: number; first_name?: string; username?: string } } } } }).Telegram?.WebApp;
    const devId = Number(new URLSearchParams(location.search).get('dev')) || 1;
    const u = tg?.initDataUnsafe?.user ?? { id: devId, first_name: 'Гость' };
    const existing = await store.getUser(u.id);
    if (existing) return existing;
    const fresh: DbUser = { tg_id: u.id, first_name: u.first_name || '', username: u.username || '', full_name: null, phone: null, institution: null, role: null, created_at: now() };
    await store.saveUser(fresh);
    return fresh;
  })().catch((e) => { meCache = null; throw e; });
  return meCache;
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
    id: r.id, code: r.code, status: r.status, orderStatus: r.order_status ?? 'new',
    campus: { id: c?.id ?? r.campus_id, name: c?.name ?? '', address: c?.address ?? '', lat: c?.lat ?? 0, lng: c?.lng ?? 0 },
    seat: { id: r.seat_id, zone: f?.zone.name ?? '', features: f?.seat.features ?? [] },
    items: r.items, total: r.total, bonus: r.bonus ?? 0, createdAt: r.created_at, payDeadline: r.pay_deadline, paidAt: r.paid_at,
    expiresAt: r.expires_at, checkedInAt: r.checked_in_at, endsAt: r.ends_at, finishedAt: r.finished_at,
  };
}

/** Баланс и неявки гостя считаются по истории его броней */
const walletFor = async (userId: number) =>
  walletOf((await rowsOf({ userId })).map((r) => ({ status: r.status, total: r.total, bonus: r.bonus ?? 0, paidAt: r.paid_at, finishedAt: r.finished_at })));

/** Состояние каждого места: свободно / занято бронью / гостем без брони / закрыто кассиром */
async function seatStates(campuses: RawCampus[], meId?: number) {
  const [holding, blocks] = await Promise.all([rowsOf({ statuses: HOLDING }), store.blocks()]);
  const byKey = new Map(holding.map((b) => [`${b.campus_id}:${b.seat_id}`, b]));
  const blocked = new Set(blocks.map((b) => `${b.campus_id}:${b.seat_id}`));
  return (c: RawCampus, s: RawSeat) => {
    const k = `${c.id}:${s.id}`;
    const b = byKey.get(k);
    const isBlocked = blocked.has(k);
    return { busy: Boolean(b) || isBlocked || walkIn(c.id, s.id), mine: Boolean(b && meId != null && b.user_id === meId), booking: b, blocked: isBlocked, walkIn: !b && !isBlocked && walkIn(c.id, s.id) };
  };
}

// ---------- маршруты ----------
export async function demoRequest<T>(path: string, init: RequestInit & { staffKey?: string } = {}): Promise<T> {
  const { campuses, features, menu } = await data();
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const [pathname, search = ''] = path.split('?');
  const params = new URLSearchParams(search);
  const seg = pathname.split('/').filter(Boolean);
  const done = <R>(v: R) => v as unknown as T;

  if (method === 'GET' && pathname === '/config') {
    const cfg: Config = { holdMinutes: CFG.holdMinutes, payWindowMinutes: CFG.payWindowMinutes, sessionHours: CFG.sessionHours, minDeposit: CFG.minDeposit, paymentsLive: false, features };
    return done(cfg);
  }
  if (method === 'GET' && pathname === '/menu') return done(menu);

  // ---------- панель кампуса (по PIN) ----------
  if (seg[0] === 'staff') {
    if (method === 'POST' && seg[1] === 'login') {
      const role = STAFF_PINS[String(body.pin || '')];
      if (!role) throw new HttpError('Неверный PIN');
      return done({ role });
    }
    if (!STAFF_PINS[init.staffKey || '']) throw new HttpError('Неверный ключ сотрудника');

    if (method === 'GET' && (seg[1] === 'board' || seg[1] === 'bookings')) {
      const campusId = params.get('campusId') || '';
      const scope = campusId && campusId !== 'all' ? campusId : undefined;
      const [active, today, st] = await Promise.all([
        rowsOf({ campusId: scope, statuses: ['confirmed', 'checked_in'] }),
        rowsOf({ campusId: scope, since: startOfDay() }),
        seatStates(campuses),
      ]);
      const guests = new Map((await store.usersByIds([...active, ...today].map((b) => b.user_id))).map((u) => [u.tg_id, u]));
      const withGuest = (r: Row) => ({ ...toBooking(campuses, r), guest: { name: guests.get(r.user_id)?.full_name ?? '', phone: guests.get(r.user_id)?.phone ?? '' } });
      if (seg[1] === 'bookings') return done(active.map(withGuest)); // старый экран кассира
      const paid = today.filter((b) => b.paid_at);
      const list = scope ? campuses.filter((c) => c.id === scope) : campuses;
      return done({
        bookings: active.map(withGuest),
        recent: today.filter((b) => ['expired', 'completed', 'cancelled'].includes(b.status)).slice(0, 12).map(withGuest),
        stats: {
          bookings: paid.length,
          arrived: paid.filter((b) => b.checked_in_at).length,
          expired: paid.filter((b) => b.status === 'expired').length,
          deposits: paid.reduce((s, b) => s + b.total, 0),
        },
        campuses: list.map((c) => ({
          id: c.id, name: c.name,
          zones: c.zones.map((z) => ({ key: z.key, name: z.name, cols: z.cols, seats: z.seats.map((s) => {
            const x = st(c, s);
            return { id: s.id, state: x.blocked ? 'blocked' : x.booking ? (x.booking.status === 'checked_in' ? 'seated' : 'waiting') : x.walkIn ? 'walkin' : 'free', code: x.booking?.code };
          }) })),
        })),
        storage: store.kind,
      });
    }
    if (method === 'POST' && seg[1] === 'checkin') {
      const code = String(body.code || '').trim().toUpperCase().replace(/^SAFIA:/, '');
      const [r] = body.id ? await rowsOf({ id: body.id }) : await rowsOf({ code });
      if (!r) throw new HttpError('Код не найден');
      if (r.status === 'expired') throw new HttpError('Бронь сгорела: гость не пришёл вовремя');
      if (r.status !== 'confirmed') throw new HttpError(`Чек-ин невозможен (статус: ${r.status})`);
      const t = now();
      const patch = { status: 'checked_in' as const, checked_in_at: t, ends_at: t + CFG.sessionHours * 60 * MIN, order_status: 'preparing' as const };
      await store.patchBooking(r.id, patch);
      return done(toBooking(campuses, { ...r, ...patch }));
    }
    if (method === 'POST' && seg[1] === 'bookings' && seg[3] === 'order') {
      const [r] = await rowsOf({ id: seg[2] });
      if (!r) throw new HttpError('Бронь не найдена');
      const status = body.status as OrderStatus;
      if (!['new', 'preparing', 'served'].includes(status)) throw new HttpError('Ошибка сети');
      await store.patchBooking(r.id, { order_status: status });
      return done(toBooking(campuses, { ...r, order_status: status }));
    }
    if (method === 'POST' && seg[1] === 'seats' && seg[2] === 'block') {
      if (!findSeat(campuses, body.campusId, body.seatId)) throw new HttpError('Место не найдено');
      await store.setBlock(body.campusId, body.seatId, Boolean(body.blocked));
      return done({ ok: true });
    }
  }

  // ---------- гость ----------
  const me = await currentUser();
  const own = async (id: string) => {
    const [r] = await rowsOf({ id });
    if (!r || r.user_id !== me.tg_id) throw new HttpError('Бронь не найдена');
    return r;
  };

  if (method === 'GET' && pathname === '/campuses') {
    const st = await seatStates(campuses, me.tg_id);
    return done(campuses.map((c) => {
      const seats = c.zones.flatMap((z) => z.seats);
      return { ...c, total: seats.length, free: seats.filter((s) => !st(c, s).busy).length, zones: c.zones.map(({ key, name, icon }) => ({ key, name, icon })) };
    }));
  }
  if (method === 'GET' && seg[0] === 'campuses' && seg[1]) {
    const c = campuses.find((x) => x.id === seg[1]);
    if (!c) throw new HttpError('Кампус не найден');
    const st = await seatStates(campuses, me.tg_id);
    const zones = c.zones.map((z) => ({ ...z, seats: z.seats.map((s) => { const x = st(c, s); return { ...s, busy: x.busy, mine: x.mine }; }) }));
    const all = zones.flatMap((z) => z.seats);
    return done({ ...c, zones, total: all.length, free: all.filter((s) => !s.busy).length });
  }

  if (method === 'GET' && pathname === '/me') {
    const [active] = await rowsOf({ userId: me.tg_id, statuses: HOLDING, limit: 1 });
    return done({ user: publicUser(me), active: active ? toBooking(campuses, active) : null, wallet: await walletFor(me.tg_id) });
  }

  if (method === 'POST' && pathname === '/register') {
    const name = String(body.fullName || '').trim().replace(/\s+/g, ' ');
    const tel = String(body.phone || '').replace(/[^\d+]/g, '');
    if (name.length > 40 || !/^[\p{L}\s'‘’ʻʼ`-]+$/u.test(name) || name.replace(/[^\p{L}]/gu, '').length < 2) throw new HttpError('Имя: только буквы, минимум 2');
    if (!/^\+998\d{9}$/.test(tel)) throw new HttpError('Номер в формате +998 (XX) XXX-XX-XX');
    if (!body.termsVersion) throw new HttpError('Примите условия оферты и политику конфиденциальности');
    const u = { ...me, full_name: name, phone: tel, institution: String(body.institution || ''), role: String(body.role || 'student') };
    await store.saveUser(u);
    meCache = Promise.resolve(u);
    return done({ user: publicUser(u) });
  }

  if (method === 'GET' && pathname === '/bookings') {
    return done((await rowsOf({ userId: me.tg_id, limit: 50 })).map((r) => toBooking(campuses, r)));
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
    if ((await rowsOf({ userId: me.tg_id, statuses: HOLDING, limit: 1 })).length) throw new HttpError('У вас уже есть активная бронь');
    const st = await seatStates(campuses, me.tg_id);
    if (st(f.campus, f.seat).busy) throw new HttpError('Это место только что заняли — выберите другое');
    const wallet = await walletFor(me.tg_id);
    if (wallet.blockedUntil) throw new HttpError('Бронь временно закрыта из-за неявок');
    const total = lines.reduce((s: number, l: { price: number; qty: number }) => s + l.price * l.qty, 0);
    const t = now();
    const r: Row = {
      id: crypto.randomUUID(), code: genCode(), user_id: me.tg_id, campus_id: f.campus.id, seat_id: f.seat.id,
      items: lines, total, bonus: Math.min(wallet.balance, total), status: 'pending_payment', order_status: 'new', created_at: t,
      pay_deadline: t + CFG.payWindowMinutes * MIN, paid_at: null, expires_at: null, checked_in_at: null, ends_at: null, finished_at: null,
    };
    await store.insertBooking(r);
    return done({ booking: toBooking(campuses, r), invoiceUrl: null, demo: true });
  }

  if (method === 'GET' && seg[0] === 'bookings' && seg.length === 2) return done(toBooking(campuses, await own(seg[1])));

  if (method === 'POST' && seg[0] === 'bookings' && seg.length === 3) {
    const r = await own(seg[1]);
    const t = now();
    let patch: Partial<Row>;
    switch (seg[2]) {
      case 'pay-demo':
        if (r.status !== 'pending_payment') throw new HttpError('Бронь уже не ожидает оплаты');
        patch = { status: 'confirmed', paid_at: t, expires_at: t + CFG.holdMinutes * MIN };
        await store.patchBooking(r.id, patch);
        return done({ booking: toBooking(campuses, { ...r, ...patch }) });
      case 'cancel':
        if (!['pending_payment', 'confirmed'].includes(r.status)) throw new HttpError('Эту бронь нельзя отменить');
        patch = { status: 'cancelled', finished_at: t };
        break;
      case 'finish':
        if (r.status !== 'checked_in') throw new HttpError('Сессия не активна');
        patch = { status: 'completed', finished_at: t };
        break;
      case 'demo-checkin':
        if (r.status !== 'confirmed') throw new HttpError('Бронь уже не ожидает прихода');
        patch = { status: 'checked_in', checked_in_at: t, ends_at: t + CFG.sessionHours * 60 * MIN, order_status: 'preparing' };
        break;
      case 'demo-expire': // только демо: «гость не пришёл», чтобы не ждать 30 минут
        if (r.status !== 'confirmed') throw new HttpError('Бронь уже не ожидает прихода');
        patch = { status: 'expired', expires_at: t, finished_at: t };
        break;
      default:
        throw new HttpError('Ошибка сети');
    }
    await store.patchBooking(r.id, patch);
    return done(toBooking(campuses, { ...r, ...patch }));
  }

  throw new HttpError('Ошибка сети');
}
