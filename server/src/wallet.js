/**
 * Правило неявки: деньги гостя не сгорают, а переходят на баланс SAFIA.
 * Одна логика для настоящего сервера и браузерного демо (web/src/demo/backend.ts).
 * Баланс не хранится отдельным числом — он считается по истории броней:
 *  + оплаченная бронь, на которую гость не пришёл или которую отменил, даёт всю сумму на BALANCE_DAYS дней;
 *  − поле bonus оплаченной брони — сколько с баланса на неё потрачено (сначала самые старые начисления).
 */
export const BALANCE_DAYS = 14;
export const STRIKE_LIMIT = 3; // столько неявок…
export const STRIKE_DAYS = 30; // …за столько дней…
export const BLOCK_DAYS = 7; // …закрывают бронь на столько дней

const DAY = 24 * 60 * 60 * 1000;

export function walletOf(bookings, now = Date.now()) {
  const grants = bookings
    .filter((b) => b.paidAt && b.finishedAt && (b.status === 'expired' || b.status === 'cancelled'))
    .map((b) => ({ left: b.total, at: b.finishedAt, until: b.finishedAt + BALANCE_DAYS * DAY }))
    .sort((a, b) => a.at - b.at);

  for (const s of bookings.filter((b) => b.paidAt && b.bonus > 0).sort((a, b) => a.paidAt - b.paidAt)) {
    let need = s.bonus;
    for (const g of grants) {
      if (!need) break;
      if (g.at > s.paidAt || g.until <= s.paidAt) continue;
      const take = Math.min(g.left, need);
      g.left -= take;
      need -= take;
    }
  }

  const live = grants.filter((g) => g.left > 0 && g.until > now);
  const strikes = bookings
    .filter((b) => b.paidAt && b.status === 'expired' && b.finishedAt > now - STRIKE_DAYS * DAY)
    .map((b) => b.finishedAt)
    .sort((a, b) => a - b);
  const until = strikes.length >= STRIKE_LIMIT ? strikes[strikes.length - 1] + BLOCK_DAYS * DAY : 0;

  return {
    balance: live.reduce((s, g) => s + g.left, 0),
    balanceUntil: live.length ? live[0].until : null, // когда сгорит самая старая часть
    noShows: strikes.length,
    blockedUntil: until > now ? until : null,
  };
}
