/**
 * Хранилище демо-бэкенда.
 * - Если в сборке заданы VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY — данные в облаке Supabase (общие для всех устройств:
 *   гость бронирует с телефона, кассир видит бронь на планшете).
 * - Иначе — localStorage этого браузера (как раньше).
 * Supabase используется через его REST API (PostgREST) обычным fetch, без отдельной библиотеки.
 * Таблицы и политики доступа — в supabase/schema.sql.
 */
import type { Booking } from '../types';

export type OrderStatus = 'new' | 'preparing' | 'served';
export type Row = {
  id: string; code: string; user_id: number; campus_id: string; seat_id: string;
  items: Booking['items']; total: number; bonus?: number; status: Booking['status']; order_status: OrderStatus; created_at: number;
  pay_deadline: number | null; paid_at: number | null; expires_at: number | null;
  checked_in_at: number | null; ends_at: number | null; finished_at: number | null;
};
export type DbUser = {
  tg_id: number; first_name: string; username: string; full_name: string | null; phone: string | null;
  institution: string | null; role: string | null; created_at: number;
};
export type Block = { campus_id: string; seat_id: string };
export type Query = { id?: string; userId?: number; campusId?: string; statuses?: string[]; code?: string; since?: number; limit?: number };

export interface Store {
  readonly kind: 'cloud' | 'local';
  getUser(id: number): Promise<DbUser | null>;
  saveUser(u: DbUser): Promise<void>;
  usersByIds(ids: number[]): Promise<DbUser[]>;
  bookings(q: Query): Promise<Row[]>;
  insertBooking(r: Row): Promise<void>;
  patchBooking(id: string, patch: Partial<Row>): Promise<void>;
  blocks(campusId?: string): Promise<Block[]>;
  setBlock(campusId: string, seatId: string, blocked: boolean): Promise<void>;
}

// ---------- браузер ----------
type LocalDb = { users: Record<string, DbUser>; bookings: Row[]; blocks: Block[] };
const KEY = 'safia-campus-demo-db';

class LocalStore implements Store {
  readonly kind = 'local' as const;
  private read(): LocalDb {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || '') as Partial<LocalDb>;
      return { users: d.users ?? {}, bookings: (d.bookings ?? []).map((b) => ({ ...b, order_status: b.order_status ?? 'new' })), blocks: d.blocks ?? [] };
    } catch { return { users: {}, bookings: [], blocks: [] }; }
  }
  private write(d: LocalDb) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* приватный режим */ } }

  async getUser(id: number) { return this.read().users[String(id)] ?? null; }
  async saveUser(u: DbUser) { const d = this.read(); d.users[String(u.tg_id)] = u; this.write(d); }
  async usersByIds(ids: number[]) { const d = this.read(); return ids.map((i) => d.users[String(i)]).filter(Boolean); }
  async bookings(q: Query) {
    let l = this.read().bookings;
    if (q.id) l = l.filter((b) => b.id === q.id);
    if (q.userId != null) l = l.filter((b) => b.user_id === q.userId);
    if (q.campusId) l = l.filter((b) => b.campus_id === q.campusId);
    if (q.statuses) l = l.filter((b) => q.statuses!.includes(b.status));
    if (q.code) l = l.filter((b) => b.code === q.code);
    if (q.since) l = l.filter((b) => b.created_at >= q.since!);
    l = [...l].sort((a, b) => b.created_at - a.created_at);
    return q.limit ? l.slice(0, q.limit) : l;
  }
  async insertBooking(r: Row) { const d = this.read(); d.bookings.push(r); this.write(d); }
  async patchBooking(id: string, patch: Partial<Row>) {
    const d = this.read();
    const r = d.bookings.find((b) => b.id === id);
    if (r) Object.assign(r, patch);
    this.write(d);
  }
  async blocks(campusId?: string) { const l = this.read().blocks; return campusId ? l.filter((b) => b.campus_id === campusId) : l; }
  async setBlock(campusId: string, seatId: string, blocked: boolean) {
    const d = this.read();
    d.blocks = d.blocks.filter((b) => !(b.campus_id === campusId && b.seat_id === seatId));
    if (blocked) d.blocks.push({ campus_id: campusId, seat_id: seatId });
    this.write(d);
  }
}

// ---------- облако: Supabase (PostgREST) ----------
class CloudStore implements Store {
  readonly kind = 'cloud' as const;
  constructor(private url: string, private key: string) {}

  private async call(path: string, init: RequestInit = {}) {
    const res = await fetch(`${this.url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: this.key, Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
    if (!res.ok) throw new Error('Ошибка сети');
    return res.status === 204 ? null : res.json().catch(() => null);
  }
  private enc = (v: string | number) => encodeURIComponent(String(v));

  async getUser(id: number) { const r = await this.call(`users?tg_id=eq.${id}&select=*`); return (r?.[0] as DbUser) ?? null; }
  async saveUser(u: DbUser) {
    await this.call('users?on_conflict=tg_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(u) });
  }
  async usersByIds(ids: number[]) {
    if (!ids.length) return [];
    return (await this.call(`users?tg_id=in.(${[...new Set(ids)].join(',')})&select=*`)) as DbUser[];
  }
  async bookings(q: Query) {
    const f: string[] = ['select=*', 'order=created_at.desc'];
    if (q.id) f.push(`id=eq.${this.enc(q.id)}`);
    if (q.userId != null) f.push(`user_id=eq.${q.userId}`);
    if (q.campusId) f.push(`campus_id=eq.${this.enc(q.campusId)}`);
    if (q.statuses) f.push(`status=in.(${q.statuses.join(',')})`);
    if (q.code) f.push(`code=eq.${this.enc(q.code)}`);
    if (q.since) f.push(`created_at=gte.${q.since}`);
    if (q.limit) f.push(`limit=${q.limit}`);
    return (await this.call(`bookings?${f.join('&')}`)) as Row[];
  }
  async insertBooking(r: Row) { await this.call('bookings', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(r) }); }
  async patchBooking(id: string, patch: Partial<Row>) {
    await this.call(`bookings?id=eq.${this.enc(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
  }
  async blocks(campusId?: string) { return (await this.call(`seat_blocks?select=campus_id,seat_id${campusId ? `&campus_id=eq.${this.enc(campusId)}` : ''}`)) as Block[]; }
  async setBlock(campusId: string, seatId: string, blocked: boolean) {
    if (blocked) await this.call('seat_blocks?on_conflict=campus_id,seat_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ campus_id: campusId, seat_id: seatId }) });
    else await this.call(`seat_blocks?campus_id=eq.${this.enc(campusId)}&seat_id=eq.${this.enc(seatId)}`, { method: 'DELETE' });
  }
}

// ---------- облако: Cloudflare Worker + D1 (worker/) — не засыпает, и через него же работает бот заявок ----------
class WorkerStore implements Store {
  readonly kind = 'cloud' as const;
  constructor(private api: string) {}
  private async call(path: string, init: RequestInit = {}) {
    const res = await fetch(`${this.api}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
    if (!res.ok) throw new Error('Ошибка сети');
    return res.json().catch(() => null);
  }
  private qs = (o: Record<string, string | number | undefined>) =>
    Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

  async getUser(id: number) { return (await this.call(`/users/${id}`)) as DbUser | null; }
  async saveUser(u: DbUser) { await this.call('/users', { method: 'PUT', body: JSON.stringify(u) }); }
  async usersByIds(ids: number[]) { return ids.length ? ((await this.call(`/users?ids=${[...new Set(ids)].join(',')}`)) as DbUser[]) : []; }
  async bookings(q: Query) {
    return (await this.call(`/bookings?${this.qs({ id: q.id, userId: q.userId, campusId: q.campusId, statuses: q.statuses?.join(','), code: q.code, since: q.since, limit: q.limit })}`)) as Row[];
  }
  async insertBooking(r: Row) { await this.call('/bookings', { method: 'POST', body: JSON.stringify(r) }); }
  async patchBooking(id: string, patch: Partial<Row>) { await this.call(`/bookings/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }); }
  async blocks(campusId?: string) { return (await this.call(`/blocks${campusId ? `?campusId=${encodeURIComponent(campusId)}` : ''}`)) as Block[]; }
  async setBlock(campusId: string, seatId: string, blocked: boolean) {
    await this.call('/blocks', { method: 'PUT', body: JSON.stringify({ campus_id: campusId, seat_id: seatId, blocked }) });
  }
}

// Порядок выбора: Cloudflare Worker → Supabase → только этот браузер
const API_ = import.meta.env.VITE_API_URL as string | undefined;
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const store: Store = API_
  ? new WorkerStore(API_.replace(/\/$/, ''))
  : URL_ && KEY_ ? new CloudStore(URL_.replace(/\/$/, ''), KEY_) : new LocalStore();
