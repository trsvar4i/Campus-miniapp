/**
 * SAFIA Campus — облачный бэкенд демо (Cloudflare Worker + D1).
 *
 * 1. API хранилища для mini app (src/demo/storage.ts → WorkerStore): пользователи, брони, закрытые места.
 *    Логика брони остаётся в приложении; Worker хранит данные и реагирует на смену статусов.
 * 2. Telegram-бот заявок: на каждую оплаченную бронь админ получает ОДНО сообщение, которое обновляется
 *    (🟡 новая → 🟢 пришёл → сидит / ⚪️ сгорела), с кнопками «Гость пришёл», «Заказ выдан», «Отменить».
 * 3. Раз в минуту (cron): сгорание броней, напоминание «осталось 10 минут», итог дня в 23:00 по Ташкенту.
 *
 * Демо: API открыто без авторизации (как и прежний Supabase) — не для настоящих клиентов.
 */
// @ts-ignore — общий модуль кампусов (JS), esbuild соберёт его в Worker
import { CAMPUSES } from '../../server/src/campuses.js';

interface Env {
  DB: D1Database;
  BOT_TOKEN?: string;
  WEBAPP_URL: string;
  MANAGER_PIN: string;
}

type Row = {
  id: string; code: string; user_id: number; campus_id: string; seat_id: string;
  items: string; total: number; bonus: number; status: string; order_status: string; created_at: number;
  pay_deadline: number | null; paid_at: number | null; expires_at: number | null;
  checked_in_at: number | null; ends_at: number | null; finished_at: number | null; reminded: number;
};
type User = { tg_id: number; first_name: string; username: string; full_name: string | null; phone: string | null; institution: string | null; role: string | null; created_at: number };
type Campus = { id: string; name: string; zones: { name: string; seats: { id: string }[] }[] };

const MIN = 60_000;
const SESSION_HOURS = 3;
const TZ = 'Asia/Tashkent';
const BOOKING_FIELDS = ['status', 'order_status', 'paid_at', 'expires_at', 'checked_in_at', 'ends_at', 'finished_at'] as const;

// ---------- HTTP ----------
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS } });

const toClient = (r: Row) => ({ ...r, items: JSON.parse(r.items || '[]') });

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, '');
    try {
      if (p === '' || p === '/health') return json({ ok: true, bot: Boolean(env.BOT_TOKEN) });

      // --- Telegram ---
      if (p === '/tg' && req.method === 'POST') {
        if (!env.BOT_TOKEN || req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== (await webhookSecret(env))) return new Response('forbidden', { status: 403 });
        const update = (await req.json()) as Update;
        ctx.waitUntil(onUpdate(env, update).catch((e) => console.error('update', e)));
        return new Response('ok');
      }
      if (p === '/webhook-info') {
        if (url.searchParams.get('pin') !== env.MANAGER_PIN) return json({ error: 'pin' }, 403);
        return json(await tg(env, 'getWebhookInfo', {}));
      }
      if (p === '/setup') {
        if (url.searchParams.get('pin') !== env.MANAGER_PIN) return json({ error: 'pin' }, 403);
        return json(await setupBot(env, `${url.origin}/tg`));
      }

      // --- пользователи ---
      if (p === '/users' && req.method === 'GET') {
        const ids = (url.searchParams.get('ids') || '').split(',').map(Number).filter(Boolean).slice(0, 200);
        if (!ids.length) return json([]);
        const r = await env.DB.prepare(`SELECT * FROM users WHERE tg_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<User>();
        return json(r.results);
      }
      const mUser = p.match(/^\/users\/(\d+)$/);
      if (mUser && req.method === 'GET') return json(await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(Number(mUser[1])).first<User>());
      if (p === '/users' && req.method === 'PUT') {
        const u = (await req.json()) as User;
        await env.DB.prepare(`INSERT INTO users (tg_id, first_name, username, full_name, phone, institution, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(tg_id) DO UPDATE SET first_name=excluded.first_name, username=excluded.username, full_name=excluded.full_name,
          phone=excluded.phone, institution=excluded.institution, role=excluded.role`)
          .bind(u.tg_id, u.first_name ?? '', u.username ?? '', u.full_name, u.phone, u.institution, u.role, u.created_at ?? Date.now()).run();
        return json({ ok: true });
      }

      // --- брони ---
      if (p === '/bookings' && req.method === 'GET') {
        const q = url.searchParams;
        const where: string[] = []; const args: unknown[] = [];
        if (q.get('id')) { where.push('id = ?'); args.push(q.get('id')); }
        if (q.get('userId')) { where.push('user_id = ?'); args.push(Number(q.get('userId'))); }
        if (q.get('campusId')) { where.push('campus_id = ?'); args.push(q.get('campusId')); }
        if (q.get('code')) { where.push('code = ?'); args.push(q.get('code')); }
        if (q.get('since')) { where.push('created_at >= ?'); args.push(Number(q.get('since'))); }
        const st = (q.get('statuses') || '').split(',').filter(Boolean);
        if (st.length) { where.push(`status IN (${st.map(() => '?').join(',')})`); args.push(...st); }
        const limit = Math.min(500, Number(q.get('limit')) || 500);
        const r = await env.DB.prepare(`SELECT * FROM bookings ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT ${limit}`).bind(...args).all<Row>();
        return json(r.results.map(toClient));
      }
      if (p === '/bookings' && req.method === 'POST') {
        const b = (await req.json()) as Row & { items: unknown };
        await env.DB.prepare(`INSERT INTO bookings (id, code, user_id, campus_id, seat_id, items, total, bonus, status, order_status, created_at, pay_deadline, paid_at, expires_at, checked_in_at, ends_at, finished_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(b.id, b.code, b.user_id, b.campus_id, b.seat_id, JSON.stringify(b.items ?? []), b.total, b.bonus ?? 0, b.status, b.order_status ?? 'new',
            b.created_at, b.pay_deadline, b.paid_at, b.expires_at, b.checked_in_at, b.ends_at, b.finished_at).run();
        ctx.waitUntil(syncMessage(env, b.id).catch((e) => console.error('sync', e)));
        return json({ ok: true }, 201);
      }
      const mBooking = p.match(/^\/bookings\/([\w-]+)$/);
      if (mBooking && req.method === 'PATCH') {
        const patch = (await req.json()) as Partial<Row>;
        const keys = BOOKING_FIELDS.filter((k) => k in patch);
        if (keys.length) {
          await env.DB.prepare(`UPDATE bookings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => patch[k] ?? null), mBooking[1]).run();
          ctx.waitUntil(syncMessage(env, mBooking[1]).catch((e) => console.error('sync', e)));
        }
        return json({ ok: true });
      }

      // --- закрытые места ---
      if (p === '/blocks' && req.method === 'GET') {
        const c = url.searchParams.get('campusId');
        const r = c
          ? await env.DB.prepare('SELECT campus_id, seat_id FROM seat_blocks WHERE campus_id = ?').bind(c).all()
          : await env.DB.prepare('SELECT campus_id, seat_id FROM seat_blocks').all();
        return json(r.results);
      }
      if (p === '/blocks' && req.method === 'PUT') {
        const { campus_id, seat_id, blocked } = (await req.json()) as { campus_id: string; seat_id: string; blocked: boolean };
        if (blocked) await env.DB.prepare('INSERT OR IGNORE INTO seat_blocks (campus_id, seat_id) VALUES (?, ?)').bind(campus_id, seat_id).run();
        else await env.DB.prepare('DELETE FROM seat_blocks WHERE campus_id = ? AND seat_id = ?').bind(campus_id, seat_id).run();
        return json({ ok: true });
      }

      return json({ error: 'not found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'server error' }, 500);
    }
  },

  // Раз в минуту
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(tick(env).catch((e) => console.error('tick', e)));
  },
};

// ---------- жизненный цикл по времени ----------
async function tick(env: Env) {
  const t = Date.now();
  const changed = await env.DB.prepare(`SELECT id FROM bookings WHERE
      (status = 'pending_payment' AND pay_deadline < ?1) OR (status = 'confirmed' AND expires_at < ?1) OR (status = 'checked_in' AND ends_at < ?1)`).bind(t).all<{ id: string }>();
  await env.DB.batch([
    env.DB.prepare(`UPDATE bookings SET status = 'payment_expired', finished_at = ?1 WHERE status = 'pending_payment' AND pay_deadline < ?1`).bind(t),
    env.DB.prepare(`UPDATE bookings SET status = 'expired', finished_at = ?1 WHERE status = 'confirmed' AND expires_at < ?1`).bind(t),
    env.DB.prepare(`UPDATE bookings SET status = 'completed', finished_at = ?1 WHERE status = 'checked_in' AND ends_at < ?1`).bind(t),
  ]);
  for (const r of changed.results) await syncMessage(env, r.id);

  if (!env.BOT_TOKEN) return;
  // напоминание: до сгорания меньше 10 минут, гость ещё не пришёл
  const soon = await env.DB.prepare(`SELECT * FROM bookings WHERE status = 'confirmed' AND reminded = 0 AND expires_at - ? < ?`).bind(t, 10 * MIN).all<Row>();
  for (const r of soon.results) {
    await env.DB.prepare('UPDATE bookings SET reminded = 1 WHERE id = ?').bind(r.id).run();
    const msgs = await env.DB.prepare('SELECT chat_id, message_id FROM tg_messages WHERE booking_id = ?').bind(r.id).all<{ chat_id: number; message_id: number }>();
    for (const m of msgs.results) {
      await tg(env, 'sendMessage', { chat_id: m.chat_id, reply_to_message_id: m.message_id, text: `⏰ <b>${r.seat_id}</b>: осталось меньше 10 минут, гость ещё не пришёл`, parse_mode: 'HTML' });
    }
  }
  // итог дня — один раз, в 23:00 по Ташкенту
  const now = tashkent(t);
  if (now.hour === 23) {
    const sent = await env.DB.prepare(`SELECT value FROM meta WHERE key = 'summary_day'`).first<{ value: string }>();
    if (sent?.value !== now.day) {
      await env.DB.prepare(`INSERT INTO meta (key, value) VALUES ('summary_day', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(now.day).run();
      const text = await daySummary(env, t);
      for (const a of (await admins(env))) await tg(env, 'sendMessage', { chat_id: a, text, parse_mode: 'HTML' });
    }
  }
}

// ---------- сообщение о брони ----------
const campusOf = (id: string) => (CAMPUSES as Campus[]).find((c) => c.id === id);
const zoneOf = (campusId: string, seatId: string) => campusOf(campusId)?.zones.find((z) => z.seats.some((s) => s.id === seatId))?.name ?? '';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = (n: number) => `${n.toLocaleString('ru-RU').replace(/ |,/g, ' ')} сум`;
const hhmm = (t: number | null) => (t ? new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—');
const phone = (p: string | null) => {
  const d = (p || '').replace(/\D/g, '').replace(/^998/, '');
  return d.length === 9 ? `+998 ${d.slice(0, 2)} ${d.slice(2, 5)}-${d.slice(5, 7)}-${d.slice(7)}` : p || '—';
};
function tashkent(t: number) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}

function render(r: Row, u: User | null, panelUrl: string) {
  const items = JSON.parse(r.items || '[]') as { name: string; qty: number; price: number }[];
  const campus = campusOf(r.campus_id)?.name ?? r.campus_id;
  let head: string;
  let buttons: { text: string; callback_data?: string; url?: string }[][] = [];
  if (r.status === 'confirmed') {
    head = `🟡 <b>Новая бронь</b> · ${esc(campus)}`;
    buttons = [[{ text: '✅ Гость пришёл', callback_data: `in:${r.id}` }, { text: '✖️ Отменить', callback_data: `cx:${r.id}` }]];
  } else if (r.status === 'checked_in' && r.order_status !== 'served') {
    head = `🟢 <b>Гость пришёл</b> в ${hhmm(r.checked_in_at)} · готовим заказ · ${esc(campus)}`;
    buttons = [[{ text: '🍽 Заказ выдан', callback_data: `sv:${r.id}` }]];
  } else if (r.status === 'checked_in') {
    head = `🟢 <b>Сидит</b> до ${hhmm(r.ends_at)} · заказ выдан · ${esc(campus)}`;
  } else if (r.status === 'completed') {
    head = `⚪️ <b>Завершена</b> в ${hhmm(r.finished_at)} · ${esc(campus)}`;
  } else if (r.status === 'expired') {
    head = `⚪️ <b>Не пришёл</b> · место снято в ${hhmm(r.finished_at)} · ${money(r.total)} на балансе гостя · ${esc(campus)}`;
  } else if (r.status === 'cancelled') {
    head = `⚪️ <b>Отменена</b> в ${hhmm(r.finished_at)} · ${money(r.total)} на балансе гостя · ${esc(campus)}`;
  } else {
    head = `⚪️ ${esc(r.status)} · ${esc(campus)}`;
  }
  buttons.push([{ text: 'Открыть панель кампуса', url: panelUrl }]);
  const lines = [
    head,
    `Место <b>${esc(r.seat_id)}</b> · ${esc(zoneOf(r.campus_id, r.seat_id))}`,
    `Гость: ${esc(u?.full_name || u?.first_name || '—')}`,
    `Телефон: ${phone(u?.phone ?? null)}`,
    `Код: <code>${esc(r.code)}</code>`,
    '',
    '<b>Залог:</b>',
    ...items.map((i) => `• ${esc(i.name)} × ${i.qty} — ${money(i.price * i.qty)}`),
    `Итого: <b>${money(r.total)}</b>`,
    ...(r.bonus ? [`С баланса SAFIA: ${money(r.bonus)} · деньгами: ${money(r.total - r.bonus)}`] : []),
  ];
  if (r.status === 'confirmed') lines.push('', `Ждём до <b>${hhmm(r.expires_at)}</b> · после прихода место на ${SESSION_HOURS} часа`);
  return { text: lines.join('\n'), reply_markup: { inline_keyboard: buttons } };
}

/** Привести сообщения о брони у всех админов к её текущему состоянию: отправить новое или обновить старое */
async function syncMessage(env: Env, id: string) {
  if (!env.BOT_TOKEN) return;
  const r = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first<Row>();
  if (!r || !r.paid_at) return; // о неоплаченных бронях админа не беспокоим
  const u = await env.DB.prepare('SELECT * FROM users WHERE tg_id = ?').bind(r.user_id).first<User>();
  const msg = render(r, u, `${env.WEBAPP_URL}?panel`);
  const existing = await env.DB.prepare('SELECT chat_id, message_id FROM tg_messages WHERE booking_id = ?').bind(id).all<{ chat_id: number; message_id: number }>();
  const known = new Set(existing.results.map((m) => m.chat_id));
  for (const m of existing.results) {
    await tg(env, 'editMessageText', { chat_id: m.chat_id, message_id: m.message_id, ...msg, parse_mode: 'HTML' });
  }
  if (!['confirmed', 'checked_in'].includes(r.status)) return; // о старых бронях новых сообщений не шлём
  for (const chat of await admins(env)) {
    if (known.has(chat)) continue;
    const sent = await tg(env, 'sendMessage', { chat_id: chat, ...msg, parse_mode: 'HTML' });
    if (sent?.message_id) await env.DB.prepare('INSERT OR REPLACE INTO tg_messages (booking_id, chat_id, message_id) VALUES (?, ?, ?)').bind(id, chat, sent.message_id).run();
  }
}

async function daySummary(env: Env, t: number) {
  const day = tashkent(t).day;
  const since = t - 24 * 60 * MIN;
  const r = await env.DB.prepare('SELECT * FROM bookings WHERE paid_at IS NOT NULL AND created_at >= ?').bind(since).all<Row>();
  const today = r.results.filter((b) => tashkent(b.created_at).day === day);
  const byCampus = new Map<string, Row[]>();
  for (const b of today) byCampus.set(b.campus_id, [...(byCampus.get(b.campus_id) ?? []), b]);
  const items = new Map<string, number>();
  for (const b of today) for (const i of JSON.parse(b.items) as { name: string; qty: number }[]) items.set(i.name, (items.get(i.name) ?? 0) + i.qty);
  const top = [...items].sort((a, b) => b[1] - a[1])[0];
  const stat = (l: Row[]) => `брони ${l.length} · пришли ${l.filter((b) => b.checked_in_at).length} · не пришли ${l.filter((b) => b.status === 'expired').length} · ${money(l.reduce((s, b) => s + b.total, 0))}`;
  const date = new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: TZ });
  return [
    `📊 <b>Итоги дня</b> · ${date}`,
    today.length ? `Всего: ${stat(today)}` : 'Сегодня броней не было',
    ...[...byCampus].map(([c, l]) => `• ${esc(campusOf(c)?.name ?? c)}: ${stat(l)}`),
    top ? `Чаще всего берут: ${esc(top[0])} (${top[1]})` : '',
  ].filter(Boolean).join('\n');
}

// ---------- бот ----------
async function admins(env: Env) {
  return (await env.DB.prepare('SELECT chat_id FROM admins').all<{ chat_id: number }>()).results.map((a) => a.chat_id);
}

async function tg(env: Env, method: string, body: unknown) {
  if (!env.BOT_TOKEN) return null;
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as { ok: boolean; result?: { message_id?: number }; description?: string } | null;
  if (!data?.ok && !String(data?.description).includes('message is not modified')) console.warn(method, data?.description);
  return data?.ok ? data.result ?? null : null;
}

async function webhookSecret(env: Env) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`safia:${env.BOT_TOKEN}`));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}

async function setupBot(env: Env, hookUrl: string) {
  if (!env.BOT_TOKEN) return { ok: false, error: 'BOT_TOKEN не задан' };
  const me = await tg(env, 'getMe', {});
  const hook = await tg(env, 'setWebhook', { url: hookUrl, secret_token: await webhookSecret(env), allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
  await tg(env, 'setMyCommands', { commands: [{ command: 'start', description: 'Открыть SAFIA Campus' }, { command: 'today', description: 'Итоги дня (для админа)' }, { command: 'stop', description: 'Не получать заявки' }] });
  await tg(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Кампусы', web_app: { url: env.WEBAPP_URL } } });
  return { ok: Boolean(hook !== null), bot: me };
}

type Update = {
  message?: { chat: { id: number; type: string; first_name?: string; title?: string }; text?: string };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number } } };
};

async function onUpdate(env: Env, u: Update) {
  if (u.callback_query) return onButton(env, u.callback_query);
  const m = u.message;
  if (!m?.text) return;
  const chat = m.chat.id;
  const text = m.text.trim();
  const isAdmin = (await admins(env)).includes(chat);

  if (text === env.MANAGER_PIN) {
    await env.DB.prepare('INSERT OR IGNORE INTO admins (chat_id, name, created_at) VALUES (?, ?, ?)').bind(chat, m.chat.title || m.chat.first_name || '', Date.now()).run();
    await tg(env, 'sendMessage', { chat_id: chat, parse_mode: 'HTML', text: '✅ <b>Готово.</b> Сюда будут приходить заявки со всех кампусов SAFIA Campus.\n\nКаждая бронь — одно сообщение, которое обновляется: 🟡 новая → 🟢 гость пришёл → заказ выдан, или ⚪️ сгорела.\n/today — итоги дня, /stop — не получать заявки.' });
    return;
  }
  if (text.startsWith('/stop')) {
    await env.DB.prepare('DELETE FROM admins WHERE chat_id = ?').bind(chat).run();
    await tg(env, 'sendMessage', { chat_id: chat, text: 'Вы больше не получаете заявки. Чтобы вернуться — отправьте PIN менеджера.' });
    return;
  }
  if (text.startsWith('/today') && isAdmin) {
    await tg(env, 'sendMessage', { chat_id: chat, text: await daySummary(env, Date.now()), parse_mode: 'HTML' });
    return;
  }
  if (text.startsWith('/start') || !isAdmin) {
    const open = m.chat.type === 'private' ? { web_app: { url: env.WEBAPP_URL } } : { url: env.WEBAPP_URL };
    await tg(env, 'sendMessage', {
      chat_id: chat, parse_mode: 'HTML',
      text: isAdmin
        ? 'Вы получаете заявки кампусов. /today — итоги дня, /stop — отписаться.'
        : '<b>SAFIA Campus</b> — места для учёбы и работы в кампусах SAFIA при университетах Ташкента.\n\n🔌 Розетки и все нужные входы у каждого места\n☕️ Залог — любой заказ из меню SAFIA, и место ваше на 3 часа\n⏱ После оплаты у вас 30 минут, чтобы прийти\n\n<i>Сотрудник SAFIA? Отправьте PIN менеджера, чтобы получать заявки.</i>',
      reply_markup: { inline_keyboard: [[{ text: 'Забронировать место', ...open }]] },
    });
  }
}

async function onButton(env: Env, q: NonNullable<Update['callback_query']>) {
  const chat = q.message?.chat.id;
  if (!chat || !(await admins(env)).includes(chat)) {
    await tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: 'Нет доступа' });
    return;
  }
  const [action, id] = (q.data || '').split(':');
  const r = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first<Row>();
  const t = Date.now();
  let note = '';
  if (!r) note = 'Бронь не найдена';
  else if (action === 'in') {
    if (r.status !== 'confirmed') note = 'Бронь уже не ждёт гостя';
    else {
      await env.DB.prepare(`UPDATE bookings SET status = 'checked_in', checked_in_at = ?, ends_at = ?, order_status = 'preparing' WHERE id = ?`).bind(t, t + SESSION_HOURS * 60 * MIN, id).run();
      note = `${r.seat_id}: гость пришёл — готовим заказ`;
    }
  } else if (action === 'sv') {
    if (r.status !== 'checked_in') note = 'Гость ещё не на месте';
    else {
      await env.DB.prepare(`UPDATE bookings SET order_status = 'served' WHERE id = ?`).bind(id).run();
      note = `${r.seat_id}: заказ выдан`;
    }
  } else if (action === 'cx') {
    if (r.status !== 'confirmed') note = 'Эту бронь уже нельзя отменить';
    else {
      await env.DB.prepare(`UPDATE bookings SET status = 'cancelled', finished_at = ? WHERE id = ?`).bind(t, id).run();
      note = `${r.seat_id}: бронь отменена`;
    }
  }
  await tg(env, 'answerCallbackQuery', { callback_query_id: q.id, text: note });
  if (r) await syncMessage(env, id);
}
