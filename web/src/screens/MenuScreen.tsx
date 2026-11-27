import { useEffect, useMemo, useRef, useState } from 'react';
import { img, sum } from '../api';
import { useStore } from '../store';
import { haptic } from '../tg';
import type { MenuItem } from '../types';
import { BottomBar, Icon, ProductImg, Spinner, Stepper } from '../components/ui';

// Категории, которые логичнее показывать первыми для залога «посидеть с ноутбуком»
const PRIORITY = ['Кофе', 'Grab&Go', 'Мини кухня', 'Сытная выпечка', 'Слоенная выпечка', 'Сладкая выпечка', 'Пирожные', 'Пирожное', 'Чизкейки', 'Печенье'];

export default function MenuScreen() {
  const { menu, cart, setQty, draft, push } = useStore();
  const [cat, setCat] = useState<string>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<MenuItem | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);

  const cats = useMemo(() => {
    const rank = (n: string) => { const i = PRIORITY.indexOf(n); return i < 0 ? 99 : i; };
    return [...menu].sort((a, b) => rank(a.name) - rank(b.name));
  }, [menu]);

  useEffect(() => { if (!cat && cats.length) setCat(cats[0].id); }, [cats, cat]);

  // Выбранная категория всегда по центру ленты — соседние видны с обеих сторон
  useEffect(() => {
    // Своя анимация вместо behavior: 'smooth' — тот в WebView Telegram срабатывает через раз
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const row = chipsRef.current;
      const chip = row?.querySelector<HTMLElement>(`[data-cat="${CSS.escape(cat)}"]`);
      if (!row || !chip) return;
      const offset = chip.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
      const max = row.scrollWidth - row.clientWidth;
      const target = Math.min(max, Math.max(0, offset - (row.clientWidth - chip.offsetWidth) / 2));
      const k = Math.min(1, (t - start) / 260);
      const ease = 1 - (1 - k) ** 3;
      row.scrollLeft += (target - row.scrollLeft) * (k >= 1 ? 1 : ease * 0.5 + 0.12);
      if (k < 1 && Math.abs(target - row.scrollLeft) > 0.5) raf = requestAnimationFrame(step);
      else row.scrollLeft = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cat, q]);

  const items = useMemo(() => {
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      return menu.flatMap((c) => c.items).filter((i) => i.name.toLowerCase().includes(s));
    }
    return cats.find((c) => c.id === cat)?.items ?? [];
  }, [menu, cats, cat, q]);

  const { count, total } = useMemo(() => {
    const all = new Map(menu.flatMap((c) => c.items.map((i) => [i.id, i])));
    return Object.entries(cart).reduce((a, [id, n]) => ({ count: a.count + n, total: a.total + (all.get(id)?.price ?? 0) * n }), { count: 0, total: 0 });
  }, [cart, menu]);

  if (!menu.length) return <div className="page"><Spinner /></div>;

  return (
    <div className="page has-bottom menu-page">
      <div className="sticky-head">
        <h1 className="title">Залог за место {draft?.seatId}</h1>
        <p className="muted small">Выберите блюдо или напиток — заказ будет ждать вас на кассе при чек-ине.</p>
        <div className="search">
          <Icon name="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по меню SAFIA" />
        </div>
        {!q && (
          <div className="cat-chips" ref={chipsRef}>
            {cats.map((c) => (
              <button key={c.id} data-cat={c.id} className={`cat-chip ${c.id === cat ? 'on' : ''}`} onClick={() => { haptic.tap(); setCat(c.id); window.scrollTo({ top: 0 }); }}>
                {c.icon && <img src={img(c.icon, 64)} alt="" />}
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="product-grid">
        {items.map((i) => {
          const n = cart[i.id] || 0;
          return (
            <div key={i.id} className={`product ${n ? 'in' : ''}`} onClick={() => setOpen(i)}>
              <div className="product-img"><ProductImg src={i.image} alt={i.name} /></div>
              <div className="product-body">
                <div className="product-name">{i.name}</div>
                <div className="product-foot">
                  <b>{sum(i.price)}</b>
                  {n ? (
                    <Stepper value={n} onChange={(v) => { haptic.tap(); setQty(i.id, v); }} />
                  ) : (
                    <button className="add" aria-label="Добавить" onClick={(e) => { e.stopPropagation(); haptic.impact(); setQty(i.id, 1); }}>+</button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {!items.length && <p className="muted center">Ничего не нашлось</p>}

      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-img"><ProductImg src={open.image} alt={open.name} w={640} /></div>
            <h2>{open.name}</h2>
            <p className="muted pre">{open.description || 'Описание скоро появится.'}</p>
            <div className="row between">
              <b className="price-lg">{sum(open.price)}</b>
              {cart[open.id] ? (
                <Stepper value={cart[open.id]} onChange={(v) => setQty(open.id, v)} />
              ) : (
                <button className="btn btn-primary btn-sm" onClick={() => { haptic.impact(); setQty(open.id, 1); setOpen(null); }}>Добавить</button>
              )}
            </div>
          </div>
        </div>
      )}

      <BottomBar>
        <button className="btn btn-primary btn-split" disabled={!count} onClick={() => { haptic.impact('medium'); push({ name: 'checkout' }); }}>
          <span>{count ? `Далее · ${count} шт.` : 'Добавьте позицию'}</span>
          {count > 0 && <b>{sum(total)}</b>}
        </button>
      </BottomBar>
    </div>
  );
}
