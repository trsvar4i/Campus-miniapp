import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { useStore } from '../store';
import { haptic, inTelegram, scanQr } from '../tg';
import { Clock, Icon, Money, Segmented, Spinner, useNow } from '../components/ui';
import { confirmDialog } from '../components/Dialog';
import { t } from '../i18n';
import type { Board, BoardSeatState, StaffBooking, StaffRole } from '../types';

/**
 * Панель кампуса — рабочее место кассира (планшет на кассе) и менеджера (все кампусы).
 * Вход по PIN. Данные обновляются каждые 4 секунды: новые брони появляются со звуком и подсветкой.
 */
type Session = { pin: string; role: StaffRole; campusId: string };
const KEY = 'safia-campus-panel';
const loadSession = (): Session | null => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
const saveSession = (s: Session | null) => { try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch { /* приватный режим */ } };

/** Короткий «дзынь» о новой брони (без файлов, через WebAudio) */
function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1318].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.14); o.stop(ctx.currentTime + i * 0.14 + 0.4);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch { /* звук недоступен */ }
}

export default function Panel() {
  const [session, setSession] = useState<Session | null>(loadSession);
  useEffect(() => { document.body.classList.add('panel-mode'); return () => document.body.classList.remove('panel-mode'); }, []);
  const set = (s: Session | null) => { saveSession(s); setSession(s); };
  if (!session) return <PinLogin onLogin={(pin, role) => set({ pin, role, campusId: role === 'manager' ? 'all' : '' })} />;
  if (!session.campusId) return <CampusPick onPick={(id) => set({ ...session, campusId: id })} onExit={() => set(null)} />;
  return <Workspace session={session} onChange={set} />;
}

// ---------- вход по PIN ----------
function PinLogin({ onLogin }: { onLogin: (pin: string, role: StaffRole) => void }) {
  const { toast } = useStore();
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(0);
  const press = async (d: string) => {
    haptic.tap();
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    try {
      const { role } = await api.staffLogin(next);
      haptic.success();
      onLogin(next, role);
    } catch (e) {
      haptic.error(); setShake((n) => n + 1); setPin('');
      toast((e as Error).message);
    }
  };
  return (
    <div className="pin-page">
      <div className="pin-card">
        <div className="pin-logo"><Icon name="lock" size={26} /></div>
        <h1>{t('Панель кампуса')}</h1>
        <p className="muted">{t('Для кассиров и менеджеров SAFIA Campus. Введите PIN.')}</p>
        <div key={shake} className={`pin-dots ${shake ? 'shake' : ''}`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div>
        <div className="pin-pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
          <span />
          <button onClick={() => press('0')}>0</button>
          <button aria-label={t('Стереть')} onClick={() => { haptic.tap(); setPin(pin.slice(0, -1)); }}><Icon name="back" size={22} /></button>
        </div>
        <p className="pin-hint">{t('Демо: кассир — 1234, менеджер — 0000')}</p>
      </div>
    </div>
  );
}

// ---------- кассир выбирает свой кампус ----------
function CampusPick({ onPick, onExit }: { onPick: (id: string) => void; onExit: () => void }) {
  const [list, setList] = useState<{ id: string; name: string; kind: string }[] | null>(null);
  useEffect(() => { api.campuses().then(setList).catch(() => setList([])); }, []);
  return (
    <div className="pin-page">
      <div className="pin-card wide">
        <h1>{t('Ваш кампус')}</h1>
        <p className="muted">{t('Выберите точку, где вы сегодня на смене.')}</p>
        {!list ? <Spinner /> : (
          <div className="campus-pick">
            {list.map((c) => <button key={c.id} onClick={() => { haptic.tap(); onPick(c.id); }}><b>{c.name}</b><span>{t(c.kind === 'Лицей' ? 'Лицей' : 'Университет')}</span></button>)}
          </div>
        )}
        <button className="link" onClick={onExit}>{t('Выйти')}</button>
      </div>
    </div>
  );
}

// ---------- рабочее место ----------
type Col = 'waiting' | 'preparing' | 'seated';
const colOf = (b: StaffBooking): Col => (b.status === 'confirmed' ? 'waiting' : b.orderStatus === 'served' ? 'seated' : 'preparing');

function Workspace({ session, onChange }: { session: Session; onChange: (s: Session | null) => void }) {
  const { toast } = useStore();
  const [board, setBoard] = useState<Board | null>(null);
  const [updated, setUpdated] = useState(0);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [code, setCode] = useState('');
  const [tab, setTab] = useState<'orders' | 'hall' | 'day'>('orders');
  const [campuses, setCampuses] = useState<{ id: string; name: string }[]>([]);
  const known = useRef<Set<string> | null>(null);
  const now = useNow();

  useEffect(() => { api.campuses().then((l) => setCampuses(l.map((c) => ({ id: c.id, name: c.name })))).catch(() => {}); }, []);

  const load = useCallback(async () => {
    try {
      const b = await api.board(session.pin, session.campusId);
      // новые оплаченные брони — звук и подсветка (кроме самой первой загрузки)
      const ids = new Set(b.bookings.map((x) => x.id));
      if (known.current) {
        const added = b.bookings.filter((x) => !known.current!.has(x.id) && x.status === 'confirmed');
        if (added.length) {
          chime(); haptic.success();
          setFresh((s) => new Set([...s, ...added.map((x) => x.id)]));
          added.forEach((x) => toast(t('Новая бронь: {seat} · {campus}', { seat: x.seat.id, campus: x.campus.name }), 'info'));
          setTimeout(() => setFresh((s) => { const n = new Set(s); added.forEach((x) => n.delete(x.id)); return n; }), 6000);
        }
      }
      known.current = ids;
      setBoard(b); setUpdated(Date.now());
    } catch (e) {
      if ((e as Error).message.includes('ключ')) onChange(null);
    }
  }, [session.pin, session.campusId, toast, onChange]);

  useEffect(() => {
    known.current = null;
    setBoard(null);
    load();
    const id = window.setInterval(load, 4000);
    return () => window.clearInterval(id);
  }, [load]);

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); haptic.success(); if (ok) toast(ok, 'success'); await load(); }
    catch (e) { haptic.error(); toast((e as Error).message); }
  };
  const checkinCode = async (raw: string) => {
    const c = raw.trim().toUpperCase().replace(/^SAFIA:/, '');
    if (c.length < 4) return;
    await act(async () => { const b = await api.staffCheckin(session.pin, c); toast(t('{seat}: гость пришёл — заказ готовим', { seat: b.seat.id }), 'success'); });
    setCode('');
  };

  const cols = useMemo(() => {
    const out: Record<Col, StaffBooking[]> = { waiting: [], preparing: [], seated: [] };
    for (const b of board?.bookings ?? []) out[colOf(b)].push(b);
    out.waiting.sort((a, b) => (a.expiresAt ?? 0) - (b.expiresAt ?? 0)); // кто сгорит раньше — выше
    return out;
  }, [board]);

  const storageLabel = board?.storage === 'cloud' ? t('Облако · все устройства') : board?.storage === 'server' ? t('Сервер') : t('Только это устройство');

  return (
    <div className="panel">
      <header className="panel-top">
        <div className="panel-brand">
          <b>SAFIA Campus</b>
          <span>{t('Панель')} · {session.role === 'manager' ? t('менеджер') : t('кассир')}</span>
        </div>
        <select className="panel-select" value={session.campusId} onChange={(e) => onChange({ ...session, campusId: e.target.value })} aria-label={t('Кампус')}>
          {session.role === 'manager' && <option value="all">{t('Все кампусы')}</option>}
          {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <form className="panel-code" onSubmit={(e) => { e.preventDefault(); checkinCode(code); }}>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={t('Код брони')} maxLength={12} autoCapitalize="characters" />
          <button className="btn btn-primary btn-sm" disabled={code.trim().length < 4}>{t('Чек-ин')}</button>
          {inTelegram && <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { const d = await scanQr(t('Наведите на QR гостя')); if (d) checkinCode(d); }} aria-label={t('Сканировать QR гостя')}><Icon name="camera" size={18} /></button>}
        </form>
        <div className="panel-live" title={storageLabel}>
          <i className={board ? 'on' : ''} />
          <span>{board ? t('Обновлено {s} с назад', { s: Math.max(0, Math.round((now - updated) / 1000)) }) : t('Загрузка…')}</span>
          <em>{storageLabel}</em>
        </div>
        <button className="link panel-exit" onClick={() => onChange(null)}>{t('Выйти')}</button>
      </header>

      {board && (
        <div className="panel-stats">
          <div><b>{board.stats.bookings}</b><span>{t('броней сегодня')}</span></div>
          <div><b>{board.stats.arrived}</b><span>{t('пришли')}</span></div>
          <div className={board.stats.expired ? 'warn' : ''}><b>{board.stats.expired}</b><span>{t('сгорели')}</span></div>
          <div><b><Money value={board.stats.deposits} /></b><span>{t('залоги за день')}</span></div>
        </div>
      )}

      <div className="panel-tabs">
        <Segmented value={tab} onChange={setTab} options={[['orders', t('Заявки')], ['hall', t('Зал')], ['day', t('Итоги')]] as const} />
      </div>

      {!board ? <Spinner /> : (
        <div className={`panel-body tab-${tab}`}>
          <section className="kanban">
            <Column title={t('Ждём гостя')} hint={t('Оплачено, гость в пути')} tone="gold" list={cols.waiting} render={(b) => (
              <Card key={b.id} b={b} fresh={fresh.has(b.id)} now={now} showCampus={session.campusId === 'all'}
                action={<button className="btn btn-primary btn-sm" onClick={() => act(() => api.checkinById(session.pin, b.id), t('{seat}: гость пришёл — заказ готовим', { seat: b.seat.id }))}><Icon name="check" size={16} /> {t('Гость пришёл')}</button>} />
            )} />
            <Column title={t('Готовим заказ')} hint={t('Гость на месте, ждёт заказ')} tone="amber" list={cols.preparing} render={(b) => (
              <Card key={b.id} b={b} now={now} showCampus={session.campusId === 'all'}
                action={<button className="btn btn-primary btn-sm" onClick={() => act(() => api.setOrder(session.pin, b.id, 'served'), t('{seat}: заказ выдан', { seat: b.seat.id }))}><Icon name="cup" size={16} /> {t('Заказ выдан')}</button>} />
            )} />
            <Column title={t('Сидят')} hint={t('Заказ выдан, идёт сессия')} tone="green" list={cols.seated} render={(b) => (
              <Card key={b.id} b={b} now={now} showCampus={session.campusId === 'all'} />
            )} />
          </section>

          <section className="hall">
            <div className="hall-head">
              <h3>{t('Зал')}</h3>
              <div className="hall-legend">
                {(['free', 'waiting', 'seated', 'walkin', 'blocked'] as BoardSeatState[]).map((s) => <span key={s}><i className={`hs ${s}`} />{t(STATE_LABEL[s])}</span>)}
              </div>
            </div>
            <p className="muted small">{t('Нажмите на свободное место, чтобы закрыть его (например, не работает розетка).')}</p>
            {board.campuses.map((c) => (
              <div key={c.id} className="hall-campus">
                {board.campuses.length > 1 && <h4>{c.name}</h4>}
                {c.zones.map((z) => (
                  <div key={z.key} className="hall-zone">
                    <span>{t(z.name)}</span>
                    <div className="hall-grid" style={{ gridTemplateColumns: `repeat(${z.cols ?? 6}, minmax(0, 46px))` }}>
                      {z.seats.map((s) => (
                        <button key={s.id} className={`hs ${s.state}`} title={s.code ? `${s.id} · ${s.code}` : s.id}
                          disabled={s.state === 'waiting' || s.state === 'seated'}
                          onClick={async () => {
                            const blocking = s.state !== 'blocked';
                            if (s.state === 'walkin' && !(await confirmDialog({ title: t('Закрыть место {seat}?', { seat: s.id }), message: t('Сейчас там гость без брони. Место станет недоступным для брони.'), ok: t('Закрыть'), icon: 'lock' }))) return;
                            act(() => api.blockSeat(session.pin, c.id, s.id, blocking), blocking ? t('Место {seat} закрыто', { seat: s.id }) : t('Место {seat} снова доступно', { seat: s.id }));
                          }}>
                          {s.id}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </section>

          <section className="day">
            <h3>{t('Завершённые сегодня')}</h3>
            {!board.recent.length && <p className="muted small">{t('Пока пусто')}</p>}
            {board.recent.map((b) => (
              <div key={b.id} className="day-row">
                <span className="seat-big sm">{b.seat.id}</span>
                <div className="grow"><b>{b.guest.name || '—'}</b><span className="muted small">{b.campus.name} · <Money value={b.total} /></span></div>
                <span className={`status-tag s-${b.status}`}>{t(b.status === 'expired' ? 'Сгорела' : b.status === 'cancelled' ? 'Отменена' : 'Завершена')}</span>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}

const STATE_LABEL: Record<BoardSeatState, string> = { free: 'свободно', waiting: 'ждём', seated: 'сидят', walkin: 'без брони', blocked: 'закрыто' };

function Column({ title, hint, tone, list, render }: { title: string; hint: string; tone: string; list: StaffBooking[]; render: (b: StaffBooking) => React.ReactNode }) {
  return (
    <div className={`kcol ${tone}`}>
      <div className="kcol-head"><b>{title}</b><em>{list.length}</em></div>
      <span className="kcol-hint">{hint}</span>
      <div className="kcol-list">
        {list.map(render)}
        {!list.length && <div className="kcol-empty">{t('Пусто')}</div>}
      </div>
    </div>
  );
}

function Card({ b, now, action, fresh, showCampus }: { b: StaffBooking; now: number; action?: React.ReactNode; fresh?: boolean; showCampus?: boolean }) {
  const waiting = b.status === 'confirmed';
  const left = (waiting ? b.expiresAt! : b.endsAt!) - now;
  const urgent = waiting && left < 5 * 60_000;
  return (
    <article className={`kcard ${fresh ? 'fresh' : ''} ${urgent ? 'urgent' : ''}`}>
      <div className="kcard-top">
        <span className="seat-big sm">{b.seat.id}</span>
        <div className="grow">
          <b>{b.guest.name || t('Гость')}</b>
          <span className="muted small">{showCampus ? `${b.campus.name} · ` : ''}{t(b.seat.zone)} · {b.code}</span>
        </div>
        <span className={`kcard-time ${urgent ? 'urgent' : ''}`}><Icon name="timer" size={14} /> <Clock ms={left} /></span>
      </div>
      <ul className="kcard-items">
        {b.items.map((i) => <li key={i.id}><span>{i.qty}×</span> {i.name}</li>)}
      </ul>
      <div className="kcard-foot">
        <span className="muted small"><Money value={b.total} /></span>
        {action}
      </div>
    </article>
  );
}
