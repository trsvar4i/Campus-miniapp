import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useStore } from '../store';
import { haptic } from '../tg';
import type { Campus } from '../types';
import { Monogram, Spinner, mmss, useNow } from '../components/ui';

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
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
        <b>{checked ? 'Вы на месте' : 'Место ждёт вас'} · {active.seat.id}</b>
        <span>{active.campus.name} · {checked ? 'сессия ещё' : 'придите за'} {mmss(left)}</span>
      </div>
      <span className="code-pill">{active.code}</span>
    </button>
  );
}

export default function Home() {
  const { user, push } = useStore();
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
    return l;
  }, [campuses, filter, q, pos]);

  const totalFree = campuses?.reduce((n, c) => n + c.free, 0) ?? 0;

  return (
    <div className="page with-tabs">
      <header className="home-head">
        <div className="brand">
          <img src="/safia-logo.png" alt="SAFIA" />
          <div>
            <b>SAFIA Campus</b>
            <span>Привет, {user?.fullName?.split(' ')[0] || user?.firstName || 'друг'} 👋</span>
          </div>
        </div>
      </header>

      <section className="hero-card">
        <div>
          <h1>Найди место<br />для учёбы</h1>
          <p>{campuses ? `${totalFree} свободных мест в ${campuses.length} кампусах` : 'Загружаем кампусы…'}</p>
        </div>
        <div className="hero-art">☕️</div>
      </section>

      <ActiveBanner />

      <div className="search">
        <span>🔍</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Университет или район" />
      </div>

      <div className="chips">
        {([['all', 'Все'], ['uni', 'Университеты'], ['lyceum', 'Лицеи']] as const).map(([k, l]) => (
          <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => { haptic.tap(); setFilter(k); }}>{l}</button>
        ))}
      </div>

      {!campuses && <Spinner />}

      <div className="campus-list">
        {list.map((c) => {
          const ratio = c.free / c.total;
          return (
            <button key={c.id} className="campus-card" onClick={() => { haptic.impact(); push({ name: 'campus', id: c.id }); }}>
              <Monogram name={c.name} color={c.color} />
              <div className="campus-info">
                <div className="campus-kind">{c.kind}{pos && ` · ${distanceKm(pos, c).toFixed(1)} км`}</div>
                <b>{c.name}</b>
                <span className="muted small">{c.address}</span>
                <div className="zone-icons">{c.zones.map((z) => <span key={z.key} title={z.name}>{z.icon}</span>)}</div>
              </div>
              <div className={`free-badge ${ratio < 0.15 ? 'low' : ratio < 0.4 ? 'mid' : ''}`}>
                <b>{c.free}</b>
                <span>из {c.total}</span>
              </div>
            </button>
          );
        })}
        {campuses && !list.length && <p className="muted center">Ничего не найдено</p>}
      </div>
    </div>
  );
}
