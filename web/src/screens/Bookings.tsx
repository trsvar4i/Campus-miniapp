import { useEffect, useState } from 'react';
import { api, sum } from '../api';
import { useStore } from '../store';
import type { Booking } from '../types';
import { Icon, Spinner } from '../components/ui';
import { STATUS_LABEL } from './BookingScreen';
import { ActiveBanner } from './Home';
import { LOCALE, t } from '../i18n';
import { getLang } from '../prefs';

export default function Bookings() {
  const { push, active } = useStore();
  const [list, setList] = useState<Booking[] | null>(null);
  useEffect(() => { api.bookings().then(setList).catch(() => setList([])); }, [active?.status]);

  const past = (list || []).filter((b) => b.id !== active?.id && b.status !== 'pending_payment');
  const visits = (list || []).filter((b) => ['checked_in', 'completed'].includes(b.status)).length;

  return (
    <div className="page with-tabs">
      <h1 className="title">{t('Мои брони')}</h1>
      <ActiveBanner />
      {list && (
        <div className="stats">
          <div><b>{visits}</b><span>{t('визитов')}</span></div>
          <div><b>{(list || []).filter((b) => b.status === 'expired').length}</b><span>{t('сгорело')}</span></div>
          <div><b>{new Set(list.filter((b) => b.paidAt).map((b) => b.campus.id)).size}</b><span>{t('кампусов')}</span></div>
        </div>
      )}
      {!list && <Spinner />}
      {list && !past.length && !active && (
        <div className="empty">
          <div><Icon name="chair" size={40} /></div>
          <p>{t('Здесь появятся ваши брони')}</p>
          <button className="btn btn-primary btn-sm" onClick={() => push({ name: 'home' })}>{t('Найти место')}</button>
        </div>
      )}
      <div className="history">
        {past.map((b) => (
          <button key={b.id} className="history-item" onClick={() => push({ name: 'booking', id: b.id })}>
            <div className="seat-big sm">{b.seat.id}</div>
            <div className="grow">
              <b>{b.campus.name}</b>
              <div className="muted small">{new Date(b.createdAt).toLocaleString(LOCALE[getLang()], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {sum(b.total)}</div>
            </div>
            <span className={`status-tag s-${b.status}`}>{t(STATUS_LABEL[b.status])}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
