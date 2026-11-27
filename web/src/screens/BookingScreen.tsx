import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { api, sum } from '../api';
import { useStore } from '../store';
import { haptic, openMap } from '../tg';
import { confirmDialog } from '../components/Dialog';
// decrypted-text тянет motion (~90 КБ) — грузим отдельным чанком, только на экране брони
const DecryptedText = lazy(() => import('../components/lib/decrypted-text').then((m) => ({ default: m.DecryptedText })));
import type { Booking } from '../types';
import { Clock, FeatureIcon, Icon, ProductImg, QR, Ring, Spinner, hhmm, useNow } from '../components/ui';

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Ожидает оплаты',
  confirmed: 'Ждём вас',
  checked_in: 'Вы на месте',
  completed: 'Завершена',
  expired: 'Сгорела',
  cancelled: 'Отменена',
  payment_expired: 'Не оплачена',
  payment_failed: 'Ошибка оплаты',
};

// Этапы брони: оплата → приход → на месте → завершено
const STEPS = ['Оплачено', 'Пришли', 'На месте', 'Готово'];
function Progress({ status }: { status: Booking['status'] }) {
  const reached = { pending_payment: -1, confirmed: 0, checked_in: 2, completed: 3, expired: 0, cancelled: 0, payment_expired: -1, payment_failed: -1 }[status];
  const broken = status === 'expired' || status === 'cancelled';
  if (reached < 0 && !broken) return null;
  return (
    <div className="progress" role="list" aria-label="Этапы брони">
      {STEPS.map((s, i) => {
        const state = i <= reached ? 'on' : broken && i === reached + 1 ? 'fail' : '';
        return (
          <div key={s} className={`progress-step ${state}`} role="listitem">
            <i />
            <span>{broken && i === reached + 1 ? (status === 'expired' ? 'Сгорела' : 'Отменена') : s}</span>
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
      title: `Отменить бронь ${b.seat.id}?`,
      message: b.status === 'confirmed' ? `Залог ${sum(b.total)} не вернётся, а место сразу станет свободным для других.` : undefined,
      ok: 'Отменить бронь', cancel: 'Оставить', danger: true, icon: 'flame',
    });
    if (!ok) return;
    const ok2 = await api.cancel(b.id).then((x) => { setB(x); return true; }).catch((e) => { toast(e.message); return false; });
    if (ok2) toast(`Бронь ${b.seat.id} отменена, место свободно`, 'info');
    haptic.warning();
    refreshMe();
  };

  const finish = async () => {
    const ok = await confirmDialog({
      title: 'Освободить место?', message: `Сессия на месте ${b.seat.id} завершится, место станет свободным.`,
      ok: 'Освободить', cancel: 'Остаться', icon: 'chair',
    });
    if (!ok) return;
    const ok2 = await api.finish(b.id).then((x) => { setB(x); return true; }).catch((e) => { toast(e.message); return false; });
    if (ok2) toast('Спасибо, что были в SAFIA Campus!', 'success');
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
      <div className={`status-pill s-${b.status}`}>{STATUS_LABEL[b.status]}</div>
      <Progress status={b.status} />

      {confirmed && (
        <section className="timer-card">
          <Ring progress={leftHold / hold} tone={urgent ? 'red' : 'gold'}>
            <div className="ring-label">осталось</div>
            <div className={`ring-time ${urgent ? 'urgent' : ''}`}><Clock ms={leftHold} /></div>
            <div className="ring-label">до {hhmm(b.expiresAt!)}</div>
          </Ring>
          <p className="center">Придите в <b>SAFIA · {b.campus.name}</b> и покажите QR на кассе — получите заказ и займёте место <b>{b.seat.id}</b>.</p>
        </section>
      )}

      {checked && (
        <section className="timer-card ok">
          <Ring progress={leftSession / sessionLen} tone="green">
            <div className="ring-label">место ваше ещё</div>
            <div className="ring-time long"><Clock ms={leftSession} /></div>
            <div className="ring-label">до {hhmm(b.endsAt!)}</div>
          </Ring>
          <p className="center">Приятной учёбы. Ваш заказ готовится.</p>
        </section>
      )}

      {b.status === 'expired' && (
        <section className="card burned">
          <div className="burned-icon"><Icon name="flame" size={40} /></div>
          <h2>Бронь сгорела</h2>
          <p className="muted">Вы не пришли в течение {config?.holdMinutes ?? 30} минут после бронирования. По правилам кампуса залог {sum(b.total)} не возвращается.</p>
        </section>
      )}

      {(confirmed || checked) && (
        <section className="card ticket">
          <div className="ticket-qr"><QR value={`SAFIA:${b.code}`} /></div>
          {/* код «расшифровывается» один раз при показе (decrypted-text из библиотеки) */}
          <div className="ticket-code"><Suspense fallback={b.code}><DecryptedText key={b.code} text={b.code} animateOn="view" sequential speed={45} characters="ABCDEFGHJKLMNPQRSTUVWXYZ0123456789" encryptedClassName="code-scramble" /></Suspense></div>
          <div className="muted small center">Код брони для кассира</div>
        </section>
      )}

      <section className="card">
        <div className="row between">
          <div>
            <b>{b.campus.name} · место {b.seat.id}</b>
            <div className="muted small">{b.seat.zone} · {b.campus.address}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => openMap(b.campus.lat, b.campus.lng)}>Маршрут</button>
        </div>
        <div className="features compact">
          {b.seat.features.map((f) => <span key={f} className="feature"><FeatureIcon name={f} /> {config?.features[f]}</span>)}
        </div>
      </section>

      <section className="card">
        <b>Ваш заказ</b>
        <div className="lines">
          {b.items.map((i) => (
            <div key={i.id} className="line">
              <div className="line-img"><ProductImg src={i.image} alt={i.name} w={128} /></div>
              <div className="grow"><div className="line-name">{i.name}</div><div className="muted small">{i.qty} × {sum(i.price)}</div></div>
            </div>
          ))}
        </div>
        <div className="row between total"><span>Оплачено</span><b>{b.paidAt ? sum(b.total) : '—'}</b></div>
        <div className="muted small">Бронь создана {new Date(b.createdAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</div>
      </section>

      {confirmed && <button className="btn btn-danger-ghost" onClick={cancel}>Отменить бронь</button>}
      {checked && <button className="btn btn-ghost" onClick={finish}>Освободить место</button>}
      {!confirmed && !checked && b.status !== 'pending_payment' && (
        <>
          {!active && <button className="btn btn-primary" onClick={() => repeat(b)}>Повторить: {b.campus.name} · {b.seat.id}</button>}
          <button className={`btn ${active ? 'btn-primary' : 'btn-ghost'}`} onClick={() => reset({ name: 'home' })}>Выбрать другое место</button>
        </>
      )}
    </div>
  );
}
