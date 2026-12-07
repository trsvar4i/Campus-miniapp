import { useEffect, useMemo, useRef, useState } from 'react';
import { Drawer } from 'vaul';
import { STATIC_DEMO, img, sum } from '../api';
import { useStore } from '../store';
import { haptic } from '../tg';
import type { MenuCategory, MenuItem } from '../types';
import { toggleFav, useFavs } from '../favs';
import { BottomBar, Icon, Money, ProductImg, Spinner, Stepper } from '../components/ui';
import { t } from '../i18n';

export default function MenuScreen() {
  const { menu, cart, setQty, draft, push } = useStore();
  const [cat, setCat] = useState<string>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<MenuItem | null>(null);
  // держим последний товар, пока шторка уезжает вниз
  const lastOpen = useRef<MenuItem | null>(null);
  if (open) lastOpen.current = open;
  const shown = open ?? lastOpen.current;
  const chipsRef = useRef<HTMLDivElement>(null);
  const favs = useFavs();

  // Группы приходят с сервера в порядке как в Яндекс Еде; «Избранное» — первым, если есть
  const cats = useMemo(() => {
    let list: MenuCategory[] = menu;
    if (favs.length) {
      const all = menu.flatMap((c) => c.items);
      const items = favs.map((id) => all.find((i) => i.id === id)).filter((i): i is MenuItem => !!i);
      if (items.length) list = [{ id: '__fav', name: t('Избранное'), icon: null, items }, ...list];
    }
    return list;
  }, [menu, favs]);

  useEffect(() => {
    if (cats.length && !cats.some((c) => c.id === cat)) setCat(cats.find((c) => c.id !== '__fav')?.id ?? cats[0].id);
  }, [cats, cat]);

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

  // Подзаголовки внутри группы (Торты → Круглые, Прямоугольные…), как разделы в Яндекс Еде
  const sections = useMemo(() => {
    if (q.trim() || cat === '__fav') return [{ title: '', items }];
    const out: { title: string; items: MenuItem[] }[] = [];
    for (const i of items) {
      const t = i.sub ?? '';
      if (out.at(-1)?.title !== t) out.push({ title: t, items: [] });
      out.at(-1)!.items.push(i);
    }
    return out.length > 1 ? out : [{ title: '', items }];
  }, [items, q, cat]);

  const { count, total } = useMemo(() => {
    const all = new Map(menu.flatMap((c) => c.items.map((i) => [i.id, i])));
    return Object.entries(cart).reduce((a, [id, n]) => ({ count: a.count + n, total: a.total + (all.get(id)?.price ?? 0) * n }), { count: 0, total: 0 });
  }, [cart, menu]);

  if (!menu.length) return <div className="page"><Spinner /></div>;

  return (
    <div className="page has-bottom menu-page">
      <div className="sticky-head">
        {!STATIC_DEMO && <button className="btn btn-ghost btn-sm" onClick={() => push({ name: 'assistant' })}>{t('Ассистент SAFIA')}</button>}
        <h1 className="title">{t('Залог за место {seat}', { seat: draft?.seatId ?? '' })}</h1>
        <p className="muted small">{t('Выберите блюдо или напиток — заказ будет ждать вас на кассе при чек-ине.')}</p>
        <div className="search">
          <Icon name="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Поиск по меню SAFIA')} />
        </div>
        {!q && (
          <div className="cat-chips" ref={chipsRef}>
            {cats.map((c) => (
              <button key={c.id} data-cat={c.id} className={`cat-chip ${c.id === cat ? 'on' : ''}`} onClick={() => { haptic.tap(); setCat(c.id); window.scrollTo({ top: 0 }); }}>
                {c.id === '__fav' ? <span className="cat-fav"><Icon name="heart" size={16} /></span> : c.icon && <img src={img(c.icon, 64)} alt="" />}
                <span>{t(c.name)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {sections.map((sec) => (
        <section key={sec.title || 'all'} className="menu-section">
          {sec.title && <h2 className="menu-sub">{t(sec.title)}</h2>}
          <div className="product-grid">
            {sec.items.map((i) => {
              const n = cart[i.id] || 0;
              return (
                <div key={i.id} className={`product ${n ? 'in' : ''}`} onClick={() => setOpen(i)}>
                  <div className="product-img">
                    <ProductImg src={i.image} alt={i.name} />
                    <button className={`fav ${favs.includes(i.id) ? 'on' : ''}`} aria-label={favs.includes(i.id) ? t('Убрать из избранного') : t('В избранное')} aria-pressed={favs.includes(i.id)}
                      onClick={(e) => { e.stopPropagation(); haptic.tap(); toggleFav(i.id); }}>
                      <Icon name="heart" size={16} />
                    </button>
                  </div>
                  <div className="product-body">
                    <div className="product-name">{i.name}</div>
                    <div className="product-foot">
                      <b>{sum(i.price)}</b>
                      {n ? (
                        <Stepper value={n} onChange={(v) => { haptic.tap(); setQty(i.id, v); }} />
                      ) : (
                        <button className="add" aria-label={t('Добавить')} onClick={(e) => { e.stopPropagation(); haptic.impact(); setQty(i.id, 1); }}>+</button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {!items.length && <p className="muted center">{t('Ничего не нашлось')}</p>}

      {/* Шторка товара на vaul (app-interface/drawer из библиотеки): тянется пальцем и смахивается вниз */}
      <Drawer.Root open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }}>
        <Drawer.Portal>
          <Drawer.Overlay className="drawer-overlay" />
          <Drawer.Content className="sheet drawer-content" aria-describedby={undefined}>
            <div className="drawer-handle" aria-hidden="true" />
            {shown && (
              <>
                <div className="sheet-img"><ProductImg src={shown.image} alt={shown.name} w={640} /></div>
                <div className="row between">
                  <Drawer.Title asChild><h2>{shown.name}</h2></Drawer.Title>
                  <button className={`fav static ${favs.includes(shown.id) ? 'on' : ''}`} aria-label={t('Избранное')} aria-pressed={favs.includes(shown.id)} onClick={() => { haptic.tap(); toggleFav(shown.id); }}><Icon name="heart" size={18} /></button>
                </div>
                {shown.sub && <span className="sheet-sub">{t(shown.sub)}</span>}
                <p className="muted pre">{shown.description || t('Описание скоро появится.')}</p>
                <div className="row between">
                  <b className="price-lg"><Money value={shown.price * Math.max(1, cart[shown.id] || 1)} /></b>
                  {cart[shown.id] ? (
                    <Stepper value={cart[shown.id]} onChange={(v) => setQty(shown.id, v)} />
                  ) : (
                    <button className="btn btn-primary btn-sm" onClick={() => { haptic.impact(); setQty(shown.id, 1); setOpen(null); }}>{t('Добавить')}</button>
                  )}
                </div>
              </>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      <BottomBar>
        <button className="btn btn-primary btn-split" disabled={!count} onClick={() => { haptic.impact('medium'); push({ name: 'checkout' }); }}>
          <span>{count ? t('Далее · {n} шт.', { n: count }) : t('Добавьте позицию')}</span>
          {count > 0 && <b><Money value={total} /></b>}
        </button>
      </BottomBar>
    </div>
  );
}
