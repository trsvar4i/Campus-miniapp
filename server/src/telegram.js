import crypto from 'node:crypto';

const TOKEN = process.env.BOT_TOKEN || '';
const API = `https://api.telegram.org/bot${TOKEN}`;

export const botEnabled = () => Boolean(TOKEN);

export async function tg(method, body) {
  if (!TOKEN) return null;
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) console.warn(`[tg] ${method} failed:`, json.description);
  return json.result;
}

export const sendMessage = (chat_id, text, extra = {}) =>
  tg('sendMessage', { chat_id, text, parse_mode: 'HTML', ...extra }).catch((e) => console.warn('[tg]', e.message));

/**
 * Проверка подписи initData Telegram Mini App.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function verifyInitData(initData, maxAgeSec = 24 * 3600) {
  if (!TOKEN || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  if (calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) return null;
  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null;
  try {
    return JSON.parse(params.get('user'));
  } catch {
    return null;
  }
}

/** Long polling, если вебхук не настроен (удобно для локальной разработки). */
export async function startPolling(onUpdate) {
  if (!TOKEN) return;
  await tg('deleteWebhook', {});
  let offset = 0;
  console.log('[tg] polling started');
  for (;;) {
    try {
      const updates = await tg('getUpdates', {
        offset, timeout: 30,
        allowed_updates: ['message', 'pre_checkout_query'],
      });
      for (const u of updates || []) {
        offset = u.update_id + 1;
        await onUpdate(u).catch((e) => console.error('[tg] update error', e));
      }
    } catch (e) {
      console.warn('[tg] polling error', e.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
