import { useEffect, useMemo, useState } from 'react';
import { STATIC_DEMO, api, asset } from '../api';
import { useStore } from '../store';
import { haptic } from '../tg';
import type { Booking, Campus } from '../types';
import { Count, Icon, Segmented, Spinner, mmss, useNow } from '../components/ui';
import { t } from '../i18n';
import { PrefsMenu } from '../components/PrefsMenu';
import { findCampus } from '../components/RegisterSheet';

const FILTERS = () => [['all', t('Все')], ['uni', t('Университеты')], ['lyceum', t('Лицеи')]] as const;

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Часы работы вида «08:00 – 23:00» → открыт ли сейчас и до/с какого времени */
function openState(hours: string, now: Date) {
  const m = hours.match(/(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const from = +m[1] * 60 + +m[2], to = +m[3] * 60 + +m[4];
  const cur = now.getHours() * 60 + now.getMinutes();
  const open = to > from ? cur >= from && cur < to : cur >= from || cur < to;
  return { open, label: open ? t('Открыто до {time}', { time: `${m[3].padStart(2, '0')}:${m[4]}` }) : t('Закрыто · откроется в {time}', { time: `${m[1].padStart(2, '0')}:${m[2]}` }) };
}

function CampusLogo({ campus }: { campus: Campus }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="campus-logo-panel" style={{ color: campus.color[0] }} aria-hidden="true">
      <div className={`campus-logo${campus.id === 'wiut' && !failed ? ' campus-logo-dark' : ''}`}>
        {failed ? <span>{campus.name}</span> : (
          <img src={asset(`/campuses/${campus.id}-logo.webp`)} alt="" loading="lazy" onError={() => setFailed(true)} />
        )}
      </div>
    </div>
  );
}

export function ActiveBanner() {
  const { active, push } = useStore();
  const now = useNow();
  if (!active || active.status === 'pending_payment') return null;
  const checked = active.status === 'checked_in';
  const left = (checked ? active.endsAt! : active.expiresAt!) - now;
  return (
    <button className={`active-banner ${checked ? 'ok' : ''}`} onClick={() => push({ name: 'booking', id: active.id })}>
      <div className="active-pulse" />
      <div className="grow">
        <b>{checked ? t('Вы на месте') : t('Место ждёт вас')} · {active.seat.id}</b>
        <span>{active.campus.name} · {checked ? t('сессия ещё') : t('придите за')} {mmss(left)}</span>
      </div>
      <span className="code-pill">{active.code}</span>
    </button>
  );
}

export default function Home() {
  const { user, push, active, repeat } = useStore();
  const [last, setLast] = useState<Booking | null>(null);
  useEffect(() => {
    if (active) return;
    api.bookings().then((l) => setLast(l.find((b) => b.paidAt && b.items.length) ?? null)).catch(() => {});
  }, [active]);
  const now = useNow(60_000);
  const [campuses, setCampuses] = useState<Campus[] | null>(null);
  const [filter, setFilter] = useState<'all' | 'uni' | 'lyceum'>('all');
  const [q, setQ] = useState('');
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    const load = () => api.campuses().then(setCampuses).catch(() => {});
    load();
    const t = window.setInterval(load, 20_000);
    navigator.geolocation?.getCurrentPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { timeout: 5000 });
    return () => window.clearInterval(t);
  }, []);

  const list = useMemo(() => {
    let l = campuses || [];
    if (filter === 'uni') l = l.filter((c) => c.kind === 'Университет');
    if (filter === 'lyceum') l = l.filter((c) => c.kind === 'Лицей');
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      l = l.filter((c) => (c.name + c.fullName + c.address).toLowerCase().includes(s));
    }
    if (pos) l = [...l].sort((a, b) => distanceKm(pos, a) - distanceKm(pos, b));
    // кампус, где человек учится, — всегда первым
    const mine = findCampus(l, user?.institution ?? null);
    if (mine) l = [mine, ...l.filter((c) => c !== mine)];
    return l;
  }, [campuses, filter, q, pos, user?.institution]);

  const totalFree = campuses?.reduce((n, c) => n + c.free, 0) ?? 0;

  return (
    <div className="page with-tabs">
      <header className="home-head">
        <div className="brand">
          <img src={asset('/safia-logo.png')} alt="SAFIA" />
          <div>
            <b>SAFIA Campus</b>
            <span>{t('Привет, {name}', { name: user?.fullName?.split(' ')[0] || user?.firstName || t('друг') })}</span>
          </div>
        </div>
        <PrefsMenu />
      </header>

      <section className="hero-card" style={{ backgroundImage: `linear-gradient(90deg, rgba(26,22,16,.82), rgba(26,22,16,.45) 60%, rgba(26,22,16,.1)), url(${asset('/img/campus-space.jpg')})` }}>
        <div>
          <h1>{t('Найди место')}<br />{t('для учёбы')}</h1>
          <p>{campuses ? <><Count value={totalFree} /> {t('свободных мест в {n} кампусах', { n: campuses.length })}</> : t('Загружаем кампусы…')}</p>
        </div>
      </section>

      <ActiveBanner />
      {!STATIC_DEMO && user?.registered && <button className="btn btn-ghost" onClick={() => push({ name: 'assistant' })}>{t('Ассистент SAFIA')}</button>}

      {!active && last && (
        <button className="repeat-card" onClick={() => repeat(last)}>
          <div className="seat-big sm">{last.seat.id}</div>
          <div className="grow">
            <b>{t('Как в прошлый раз')}</b>
            <span>{last.campus.name} · {last.items.map((i) => i.name).join(', ')}</span>
          </div>
          <em>{t('Повторить')}</em>
        </button>
      )}

      <div className="search">
        <Icon name="search" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Университет или район')} />
      </div>

      <Segmented options={FILTERS()} value={filter} onChange={(k) => { haptic.tap(); setFilter(k); }} />

      {!campuses && <Spinner />}

      {/* key = фильтр: при смене карточки заново въезжают лесенкой */}
      <div className="campus-list" key={filter}>
        {list.map((c) => {
          const ratio = c.free / c.total;
          const st = openState(c.hours, new Date(now));
          const level = c.free === 0 ? 'none' : ratio < 0.15 ? 'low' : ratio < 0.4 ? 'mid' : 'ok';
          return (
            <button key={c.id} className="campus-card" onClick={() => { haptic.impact(); push({ name: 'campus', id: c.id }); }}>
              <CampusLogo campus={c} />
              {findCampus([c], user?.institution ?? null) && <span className="mine-badge"><Icon name="star" size={13} /> {t('Ваш кампус')}</span>}
              <div className="campus-body">
                <div className="campus-title">
                  <b>{c.name}</b>
                  <span className={`avail avail-${level}`}>{c.free === 0 ? t('Мест нет') : <><Count value={c.free} /> {t('свободно')}</>}</span>
                </div>
                <div className="campus-addr">
                  {c.address}{pos && ` · ${distanceKm(pos, c).toFixed(1).replace('.', ',')} ${t('км')}`}
                </div>
                {st && <div className={`campus-hours ${st.open ? 'open' : 'closed'}`}>{st.label}</div>}
              </div>
            </button>
          );
        })}
        {campuses && !list.length && <p className="muted center">{t('Ничего не найдено')}</p>}
      </div>
    </div>
  );
}
