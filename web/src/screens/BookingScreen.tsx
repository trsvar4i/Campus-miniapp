import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { api, sum } from '../api';
import { useStore } from '../store';
import { haptic, openMap } from '../tg';
import { confirmDialog } from '../components/Dialog';
// decrypted-text тянет motion (~90 КБ) — грузим отдельным чанком, только на экране брони
const DecryptedText = lazy(() => import('../components/lib/decrypted-text').then((m) => ({ default: m.DecryptedText })));
import type { Booking } from '../types';
import { Clock, FeatureIcon, Icon, ProductImg, QR, Ring, Spinner, hhmm, useNow } from '../components/ui';
import { LOCALE, dayMonth, t } from '../i18n';
import { BALANCE_DAYS } from '../../../server/src/wallet.js';
import { getLang } from '../prefs';

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Ожидает оплаты',
  confirmed: 'Ждём вас',
  checked_in: 'Вы на месте',
  completed: 'Завершена',
  expired: 'Не пришли',
  cancelled: 'Отменена',
  payment_expired: 'Не оплачена',
  payment_failed: 'Ошибка оплаты',
};

// Этапы брони: оплата → приход → на месте → завершено
const STEPS = ['Оплачено', 'Пришли', 'На месте', 'Готово'] as const;
function Progress({ status }: { status: Booking['status'] }) {
  const reached = { pending_payment: -1, confirmed: 0, checked_in: 2, completed: 3, expired: 0, cancelled: 0, payment_expired: -1, payment_failed: -1 }[status];
  const broken = status === 'expired' || status === 'cancelled';
  if (reached < 0 && !broken) return null;
  return (
    <div className="progress" role="list" aria-label={t('Этапы брони')}>
      {STEPS.map((s, i) => {
        const state = i <= reached ? 'on' : broken && i === reached + 1 ? 'fail' : '';
        return (
          <div key={s} className={`progress-step ${state}`} role="listitem">
            <i />
            <span>{broken && i === reached + 1 ? (status === 'expired' ? t('Не пришли') : t('Отменена')) : t(s)}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function BookingScreen({ id }: { id: string }) {
  const { config, refreshMe, reset, toast, repeat, active } = useStore();
  const [b, setB] = useState<Booking | null>(null);
  const now = useNow();

  const load = useCallback(() => api.booking(id).then(setB).catch((e) => toast(e.message)), [id, toast]);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 5000);
    return () => window.clearInterval(t);
  }, [load]);

  if (!b) return <div className="page"><Spinner /></div>;

  const cancel = async () => {
    haptic.warning();
    const ok = await confirmDialog({
      title: t('Отменить бронь {seat}?', { seat: b.seat.id }),
      message: b.status === 'confirmed' ? t('{sum} перейдут на ваш баланс SAFIA на {days} дней, а место сразу станет свободным.', { sum: sum(b.total), days: BALANCE_DAYS }) : undefined,
      ok: t('Отменить бронь'), cancel: t('Оставить'), danger: true, icon: 'flame',
    });
    if (!ok) return;
    const ok2 = await api.cancel(b.id).then((x) => { setB(x); return true; }).catch((e) => { toast(e.message); return false; });
    if (ok2) toast(b.status === 'confirmed' ? t('Бронь отменена — {sum} на балансе SAFIA', { sum: sum(b.total) }) : t('Бронь {seat} отменена, место свободно', { seat: b.seat.id }), 'info');
    haptic.warning();
    refreshMe();
  };

  // Только демо: имитируем чек-ин на кассе, чтобы не ждать
  const skipWait = async () => {
    haptic.impact('medium');
    const ok2 = await api.demoCheckin(b.id).then((x) => { setB(x); return true; }).catch((e) => { toast(e.message); return false; });
    if (ok2) { haptic.success(); toast(t('Чек-ин выполнен — место {seat} ваше', { seat: b.seat.id }), 'success'); refreshMe(); }
  };

  // Только демо: показать правило неявки, не дожидаясь конца таймера
  const skipAsNoShow = async () => {
    haptic.warning();
    const ok2 = await api.demoExpire(b.id).then((x) => { setB(x); return true; }).catch((e) => { toast(e.message); return false; });
    if (ok2) refreshMe();
  };

  const finish = async () => {
    const ok = await confirmDialog({
      title: t('Освободить место?'), message: t('Сессия на месте {seat} завершится, место станет свободным.', { seat: b.seat.id }),
      ok: t('Освободить'), cancel: t('Остаться'), icon: 'chair',
    });
    if (!ok) return;
    const ok2 = await api.finish(b.id).then((x) => { setB(x); return true; }).catch((e) => { toast(e.message); return false; });
    if (ok2) toast(t('Спасибо, что были в SAFIA Campus!'), 'success');
    haptic.success();
    refreshMe();
  };

  const hold = (config?.holdMinutes ?? 30) * 60_000;
  const confirmed = b.status === 'confirmed';
  const checked = b.status === 'checked_in';
  const leftHold = b.expiresAt ? b.expiresAt - now : 0;
  const leftSession = b.endsAt ? b.endsAt - now : 0;
  const sessionLen = b.endsAt && b.checkedInAt ? b.endsAt - b.checkedInAt : 1;
  const urgent = confirmed && leftHold < 5 * 60_000;

  return (
    <div className="page">
      <div className={`status-pill s-${b.status}`}>{t(STATUS_LABEL[b.status])}</div>
      <Progress status={b.status} />

      {confirmed && (
        <section className="timer-card">
          <Ring progress={leftHold / hold} tone={urgent ? 'red' : 'gold'}>
            <div className="ring-label">{t('осталось')}</div>
            <div className={`ring-time ${urgent ? 'urgent' : ''}`}><Clock ms={leftHold} /></div>
            <div className="ring-label">{t('до {time}', { time: hhmm(b.expiresAt!) })}</div>
          </Ring>
          <p className="center">{t('Придите в')} <b>SAFIA · {b.campus.name}</b> {t('и покажите QR на кассе — получите заказ и займёте место')} <b>{b.seat.id}</b>.</p>
        </section>
      )}

      {checked && (
        <section className="timer-card ok">
          <Ring progress={leftSession / sessionLen} tone="green">
            <div className="ring-label">{t('место ваше ещё')}</div>
            <div className="ring-time long"><Clock ms={leftSession} /></div>
            <div className="ring-label">{t('до {time}', { time: hhmm(b.endsAt!) })}</div>
          </Ring>
          <p className={`order-state ${b.orderStatus === 'served' ? 'served' : ''}`}>
            <Icon name={b.orderStatus === 'served' ? 'check' : 'cup'} size={18} />
            {b.orderStatus === 'served' ? t('Заказ выдан — приятной учёбы!') : t('Ваш заказ готовится — кассир позовёт, когда будет готов.')}
          </p>
        </section>
      )}

      {b.status === 'expired' && (
        <section className="card burned">
          <div className="burned-icon"><Icon name="timer" size={40} /></div>
          <h2>{t('Место освободилось')}</h2>
          <p className="muted">{t('Вы не пришли за {min} минут. Деньги не пропали: {sum} на вашем балансе SAFIA до {date}.', { min: config?.holdMinutes ?? 30, sum: sum(b.total), date: dayMonth((b.finishedAt ?? now) + BALANCE_DAYS * 86_400_000) })}</p>
        </section>
      )}

      {confirmed && config && !config.paymentsLive && (
        <section className="demo-skip">
          <div className="demo-skip-text">
            <span className="demo-badge">{t('Демо')}</span>
            <p>{t('В настоящем приложении этой кнопки нет: приход отмечает кассир, сканируя ваш QR.')}</p>
          </div>
          <button className="btn btn-sm demo-skip-btn" onClick={skipWait}>
            <Icon name="timer" size={16} /> {t('Пропустить ожидание')}
          </button>
          <button className="btn btn-sm btn-ghost" onClick={skipAsNoShow}>{t('Показать неявку')}</button>
        </section>
      )}

      {(confirmed || checked) && (
        <section className="card ticket">
          <div className="ticket-qr"><QR value={`SAFIA:${b.code}`} /></div>
          {/* код «расшифровывается» один раз при показе (decrypted-text из библиотеки) */}
          <div className="ticket-code"><Suspense fallback={b.code}><DecryptedText key={b.code} text={b.code} animateOn="view" sequential speed={45} characters="ABCDEFGHJKLMNPQRSTUVWXYZ0123456789" encryptedClassName="code-scramble" /></Suspense></div>
          <div className="muted small center">{t('Код брони для кассира')}</div>
        </section>
      )}

      <section className="card">
        <div className="row between">
          <div>
            <b>{b.campus.name} · {t('место {seat}', { seat: b.seat.id })}</b>
            <div className="muted small">{t(b.seat.zone)} · {b.campus.address}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => openMap(b.campus.lat, b.campus.lng)}>{t('Маршрут')}</button>
        </div>
        <div className="features compact">
          {b.seat.features.map((f) => <span key={f} className="feature"><FeatureIcon name={f} /> {t(config?.features[f] ?? f)}</span>)}
        </div>
      </section>

      <section className="card">
        <b>{t('Ваш заказ')}</b>
        <div className="lines">
          {b.items.map((i) => (
            <div key={i.id} className="line">
              <div className="line-img"><ProductImg src={i.image} alt={i.name} w={128} /></div>
              <div className="grow"><div className="line-name">{i.name}</div><div className="muted small">{i.qty} × {sum(i.price)}</div></div>
            </div>
          ))}
        </div>
        <div className="row between total"><span>{t('Оплачено')}</span><b>{b.paidAt ? sum(b.total) : '—'}</b></div>
        {b.paidAt && b.bonus ? <div className="muted small">{t('из них с баланса SAFIA — {sum}', { sum: sum(b.bonus) })}</div> : null}
        <div className="muted small">{t('Бронь создана {date}', { date: new Date(b.createdAt).toLocaleString(LOCALE[getLang()], { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}</div>
      </section>

      {confirmed && <button className="btn btn-danger-ghost" onClick={cancel}>{t('Отменить бронь')}</button>}
      {checked && <button className="btn btn-ghost" onClick={finish}>{t('Освободить место')}</button>}
      {!confirmed && !checked && b.status !== 'pending_payment' && (
        <>
          {!active && <button className="btn btn-primary" onClick={() => repeat(b)}>{t('Повторить')}: {b.campus.name} · {b.seat.id}</button>}
          <button className={`btn ${active ? 'btn-primary' : 'btn-ghost'}`} onClick={() => reset({ name: 'home' })}>{t('Выбрать другое место')}</button>
        </>
      )}
    </div>
  );
}
