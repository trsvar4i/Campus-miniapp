import { useCallback, useEffect, useState } from 'react';
import { api, sum } from '../api';
import { useStore } from '../store';
import { haptic, inTelegram, scanQr } from '../tg';
import type { Booking } from '../types';
import { hhmm, mmss, useNow } from '../components/ui';
import { STATUS_LABEL } from './BookingScreen';
import { t } from '../i18n';

type StaffBooking = Booking & { guest: { name: string; phone: string } };

export default function Staff() {
  const { toast } = useStore();
  const [key, setKey] = useState(() => localStorage.getItem('staffKey') || '');
  const [authed, setAuthed] = useState(false);
  const [code, setCode] = useState('');
  const [list, setList] = useState<StaffBooking[]>([]);
  const now = useNow();

  const load = useCallback(() => api.staffBookings(key).then((l) => { setList(l); setAuthed(true); localStorage.setItem('staffKey', key); }), [key]);
  useEffect(() => { if (key) load().catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!authed) return;
    const t = window.setInterval(() => load().catch(() => {}), 5000);
    return () => window.clearInterval(t);
  }, [authed, load]);

  const checkin = async (c: string) => {
    try {
      const b = await api.staffCheckin(key, c);
      haptic.success();
      toast(t('{seat}: чек-ин выполнен', { seat: b.seat.id }), 'success');
      setCode('');
      load();
    } catch (e) { haptic.error(); toast((e as Error).message); }
  };

  if (!authed) {
    return (
      <div className="page">
        <h1 className="title">{t('Режим сотрудника')}</h1>
        <p className="muted">{t('Для кассиров кампусов SAFIA: чек-ин гостей и выдача заказов.')}</p>
        <label className="field"><span>{t('Ключ сотрудника')}</span><input value={key} onChange={(e) => setKey(e.target.value)} type="password" /></label>
        <button className="btn btn-primary" onClick={() => load().catch((e) => toast(e.message))}>{t('Войти')}</button>
      </div>
    );
  }

  return (
    <div className="page">
      <h1 className="title">{t('Касса · чек-ин')}</h1>
      <section className="card">
        {inTelegram && (
          <button className="btn btn-primary" onClick={async () => { const d = await scanQr(t('Наведите на QR гостя')); if (d) checkin(d); }}>{t('Сканировать QR гостя')}</button>
        )}
        <div className="field-row" style={{ marginTop: 12 }}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('Код брони, напр. K7QX2M')} maxLength={12} />
          <button className="btn btn-ghost btn-sm" disabled={code.length < 4} onClick={() => checkin(code)}>{t('Чек-ин')}</button>
        </div>
      </section>

      <h3 className="section-title">{t('Активные брони')} · {list.length}</h3>
      <div className="history">
        {list.map((b) => (
          <div key={b.id} className="history-item staff">
            <div className="seat-big sm">{b.seat.id}</div>
            <div className="grow">
              <b>{b.guest.name} · {b.campus.name}</b>
              <div className="muted small">{b.items.map((i) => `${i.name} ×${i.qty}`).join(', ')} · {sum(b.total)}</div>
              <div className="small">
                {b.status === 'confirmed' ? t('Ждём до {time} ({left})', { time: hhmm(b.expiresAt!), left: mmss(b.expiresAt! - now) }) : t('На месте до {time}', { time: hhmm(b.endsAt!) })}
              </div>
            </div>
            {b.status === 'confirmed'
              ? <button className="btn btn-primary btn-sm" onClick={() => checkin(b.code)}>{b.code}</button>
              : <span className={`status-tag s-${b.status}`}>{STATUS_LABEL[b.status]}</span>}
          </div>
        ))}
        {!list.length && <p className="muted center">{t('Активных броней нет')}</p>}
      </div>
    </div>
  );
}
