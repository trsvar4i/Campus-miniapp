import { useEffect, useState } from 'react';
import { api, asset } from '../api';
import { useStore } from '../store';
import { haptic, openMap } from '../tg';
import type { Campus, Seat, Zone } from '../types';
import { BottomBar, Count, FeatureIcon, Icon, Spinner } from '../components/ui';
import { t } from '../i18n';
import { STATIC_DEMO } from '../api';

export default function CampusScreen({ id, seatId }: { id: string; seatId?: string }) {
  const { config, active, setDraft, push, toast, user, askRegistration } = useStore();
  const [campus, setCampus] = useState<Campus | null>(null);
  const [zoneKey, setZoneKey] = useState<string>('');
  const [seat, setSeat] = useState<Seat | null>(null);
  const [denied, setDenied] = useState<{ id: string; n: number } | null>(null);
  useEffect(() => {
    if (!denied) return;
    const t = window.setTimeout(() => setDenied(null), 2400);
    return () => window.clearTimeout(t);
  }, [denied]);

  useEffect(() => {
    const load = () => api.campus(id).then((c) => {
      setCampus(c);
      const preset = seatId ? c.zones.find((z) => z.seats!.some((x) => x.id === seatId)) : undefined;
      setZoneKey((k) => k || preset?.key || c.zones[0].key);
      setSeat((s) => {
        const all = c.zones.flatMap((z) => z.seats!);
        if (s) return all.find((x) => x.id === s.id)?.busy ? null : s;
        const want = seatId && all.find((x) => x.id === seatId);
        return want && !want.busy ? want : null; // прошлое место, если свободно
      });
    }).catch((e) => toast(e.message));
    load();
    const t = window.setInterval(load, 10_000);
    return () => window.clearInterval(t);
  }, [id, seatId, toast]);

  if (!campus) return <div className="page"><Spinner /></div>;
  const zone = campus.zones.find((z) => z.key === zoneKey) as Zone;
  const freeIn = (z: Zone) => z.seats!.filter((s) => !s.busy).length;

  const pick = (s: Seat) => {
    if (s.busy && !s.mine) {
      haptic.error();
      setDenied((d) => ({ id: s.id, n: (d?.n ?? 0) + 1 })); // n — чтобы анимация перезапускалась при повторном нажатии
      return;
    }
    setDenied(null);
    haptic.tap();
    setSeat(seat?.id === s.id ? null : s);
  };

  const next = () => {
    if (!seat) return;
    if (active) { toast(t('У вас уже есть активная бронь'), 'warning'); return; }
    haptic.impact('medium');
    const go = () => {
      setDraft({ campusId: campus.id, seatId: seat.id, zone: zone.name, features: seat.features });
      push({ name: 'menu' });
    };
    // регистрация — только сейчас, когда человек уже выбрал место; после неё сразу идём дальше
    if (!user?.registered) askRegistration(() => {
      go();
      if (!STATIC_DEMO) push({ name: 'assistant' }); // в статическом демо чата нет — сразу меню
    }); else go();
  };

  return (
    <div className="page has-bottom campus-page">
      <section className="campus-hero" style={{ backgroundImage: `linear-gradient(180deg, rgba(20,17,12,.35), rgba(20,17,12,.85)), url(${asset(`/campuses/${campus.id}.jpg`)}), url(${asset('/img/campus-space.jpg')})` }}>
        <h1>{campus.name}</h1>
        <p>{campus.fullName}</p>
        <div className="hero-meta">
          <span><Icon name="pin" size={15} /> {campus.address}</span>
          <span><Icon name="clock" size={15} /> {campus.hours}</span>
        </div>
        <div className="hero-actions">
          <div className="hero-stat"><b><Count value={campus.free} /></b><span>{t('свободно')}</span></div>
          <div className="hero-stat"><b>{campus.total}</b><span>{t('всего мест')}</span></div>
          <button className="btn btn-glass btn-sm" onClick={() => openMap(campus.lat, campus.lng)}>{t('Маршрут')}</button>
        </div>
      </section>

      <div className="chips scroll">
        {campus.zones.map((z) => (
          <button key={z.key} className={`chip ${z.key === zoneKey ? 'on' : ''}`} onClick={() => { haptic.tap(); setZoneKey(z.key); setSeat(null); }}>
            <Icon name={z.key} size={16} /> {t(z.name)} <em>{freeIn(z)}</em>
          </button>
        ))}
      </div>

      <section className="card">
        <div className="row between">
          <div>
            <b>{t(zone.name)}</b>
            <div className="muted small">{zone.desc && t(zone.desc)}</div>
          </div>
          <div className="legend">
            <span><i className="seat-dot free" />{t('свободно')}</span>
            <span><i className="seat-dot busy" />{t('занято')}</span>
          </div>
        </div>

        <div className="floor">
          <div className="floor-label">SAFIA · {t('касса')}</div>
          <div className="seat-grid" style={{ gridTemplateColumns: `repeat(${zone.cols}, 1fr)` }}>
            {zone.seats!.map((s) => (
              <button
                key={denied?.id === s.id ? `${s.id}-${denied.n}` : s.id}
                className={`seat ${s.busy ? (s.mine ? 'mine' : 'busy') : 'free'} ${seat?.id === s.id ? 'sel' : ''} ${denied?.id === s.id ? 'denied' : ''} z-${zone.key}`}
                onClick={() => pick(s)}
                aria-label={`${t('Место {seat}', { seat: s.id })}${s.busy ? `, ${t('занято')}` : ''}`}
              >
                {s.id}
                {s.busy && !s.mine && <i className="seat-lock"><Icon name="lock" size={12} /></i>}
                {s.features.includes('hdmi') && <i className="seat-badge"><Icon name="hdmi" size={11} /></i>}
              </button>
            ))}
          </div>
          <div className="floor-label bottom">{zone.key === 'window' ? t('окна') : t('вход')}</div>
          {denied && (
            <div key={denied.n} className="seat-denied" role="status" aria-live="polite">
              <Icon name="lock" size={16} />
              <span>{t('Место')} <b>{denied.id}</b> {t('уже занято — выберите свободное')}</span>
            </div>
          )}
        </div>
      </section>

      <section className="card rules-mini good">
        <div><Icon name="chair" size={24} /></div>
        <p>{t('Даже при минимальном заказе место ваше')} <b>{t('на {n} часа', { n: config?.sessionHours ?? 3 })}</b>{t(' — с розетками и всеми входами.')}</p>
      </section>

      <section className="card rules-mini">
        <div><Icon name="timer" size={24} /></div>
        <p>{t('После оплаты залога у вас')} <b>{t('{n} минут', { n: config?.holdMinutes ?? 30 })}</b>{t(', чтобы прийти. Не успеете — место освободится, а деньги останутся на вашем балансе SAFIA.')}</p>
      </section>

      <BottomBar>
        {seat ? (
          <div className="seat-sheet">
            <div className="seat-sheet-head">
              <div className="seat-big">{seat.id}</div>
              <div>
                <b>{t('Место {seat}', { seat: seat.id })}</b>
                <div className="muted small">{t(zone.name)}</div>
              </div>
            </div>
            <div className="features">
              {seat.features.map((f) => (
                <span key={f} className="feature"><FeatureIcon name={f} /> {t(config?.features[f] ?? f)}</span>
              ))}
            </div>
            <button className="btn btn-primary" onClick={next}>{t('Выбрать залог из меню')}</button>
          </div>
        ) : (
          <button className="btn btn-primary" disabled>{t('Выберите место на схеме')}</button>
        )}
      </BottomBar>
    </div>
  );
}
