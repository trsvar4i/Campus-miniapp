import { tg } from './tg';
import type { AssistantMessage, Board, Booking, Campus, Config, MenuCategory, OrderStatus, StaffRole, User, Wallet } from './types';
import { t } from './i18n';

// Dev-режим: ?dev=2 в адресе — войти другим тестовым пользователем
const DEV_ID = Number(new URLSearchParams(location.search).get('dev')) || 1;

// Статическое демо (GitHub Pages): «сервер» работает прямо в браузере, см. demo/backend.ts
export const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === '1';

async function req<T>(path: string, init: RequestInit & { staffKey?: string } = {}): Promise<T> {
  if (STATIC_DEMO) return (await import('./demo/backend')).demoRequest<T>(path, init);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (tg?.initData) headers.Authorization = `tma ${tg.initData}`;
  else headers['x-dev-user'] = encodeURIComponent(JSON.stringify({ id: DEV_ID, first_name: 'Гость' })); // локальная разработка
  if (init.staffKey) headers['x-staff-key'] = init.staffKey;
  // no-cache: браузер всегда сверяется с сервером (ETag), устаревшее меню из кеша не покажется
  const res = await fetch(`/api${path}`, { cache: 'no-cache', ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Ошибка сети');
  return data as T;
}
const post = <T>(path: string, body?: unknown, staffKey?: string) =>
  req<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}), staffKey });

export const api = {
  config: () => req<Config>('/config'),
  menu: () => req<MenuCategory[]>('/menu'),
  assistantChat: () => req<{ messages: AssistantMessage[]; available: boolean }>('/assistant/chat'),
  assistantSend: (text: string, lang: string) => post<{ messages: AssistantMessage[] }>('/assistant/chat', { text, lang }),
  assistantReset: () => req<{ ok: true }>('/assistant/chat', { method: 'DELETE' }),
  campuses: () => req<Campus[]>('/campuses'),
  campus: (id: string) => req<Campus>(`/campuses/${id}`),
  me: () => req<{ user: User; active: Booking | null; wallet: Wallet }>('/me'),
  register: (b: { fullName: string; phone: string; institution: string; role: string; termsVersion: string }) => post<{ user: User }>('/register', b),
  bookings: () => req<Booking[]>('/bookings'),
  booking: (id: string) => req<Booking>(`/bookings/${id}`),
  createBooking: (b: { campusId: string; seatId: string; items: { id: string; qty: number }[] }) =>
    post<{ booking: Booking; invoiceUrl: string | null; demo: boolean }>('/bookings', b),
  payDemo: (id: string) => post<{ booking: Booking }>(`/bookings/${id}/pay-demo`),
  demoCheckin: (id: string) => post<Booking>(`/bookings/${id}/demo-checkin`),
  demoExpire: (id: string) => post<Booking>(`/bookings/${id}/demo-expire`),
  cancel: (id: string) => post<Booking>(`/bookings/${id}/cancel`),
  finish: (id: string) => post<Booking>(`/bookings/${id}/finish`),
  staffBookings: (key: string, campusId?: string) =>
    req<(Booking & { guest: { name: string; phone: string } })[]>(`/staff/bookings${campusId ? `?campusId=${campusId}` : ''}`, { staffKey: key }),
  staffCheckin: (key: string, code: string) => post<Booking>('/staff/checkin', { code }, key),
  // панель кампуса
  staffLogin: (pin: string) => post<{ role: StaffRole }>('/staff/login', { pin }),
  board: (pin: string, campusId: string) => req<Board>(`/staff/board?campusId=${encodeURIComponent(campusId)}`, { staffKey: pin }),
  checkinById: (pin: string, id: string) => post<Booking>('/staff/checkin', { id }, pin),
  setOrder: (pin: string, id: string, status: OrderStatus) => post<Booking>(`/staff/bookings/${id}/order`, { status }, pin),
  blockSeat: (pin: string, campusId: string, seatId: string, blocked: boolean) => post<{ ok: true }>('/staff/seats/block', { campusId, seatId, blocked }, pin),
};

// Картинки SAFIA отдаём через их же оптимизатор Next.js (webp, нужный размер)
// Фото меню лежат у нас (/menu/<id>.webp, их готовит server/build-images.mjs).
// Внешние ссылки остались только как запасной вариант: safiabakery.uz — через их оптимизатор, доставка — напрямую.
export const img = (src: string, w = 384) =>
  !src ? '' : src.startsWith('/') ? asset(src) : src.includes('cc.safiadelivery.com') ? src : `https://safiabakery.uz/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;

/** Путь к файлу из web/public с учётом base (на GitHub Pages приложение живёт в /Campus-miniapp/) */
export const asset = (p: string) => `${import.meta.env.BASE_URL}${p.replace(/^\//, '')}`;

export const sum = (n: number) => `${n.toLocaleString('ru-RU').replace(/,/g, ' ')} ${t('сум')}`;
