import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from './api';
import type { Booking, Cart, Config, Draft, MenuCategory, MenuItem, User, Wallet } from './types';
import { haptic } from './tg';
import { notify, type ToastKind } from './toast';
import { t } from './i18n';

export type Route =
  | { name: 'home' }
  | { name: 'bookings' }
  | { name: 'profile' }
  | { name: 'campus'; id: string; seatId?: string }
  | { name: 'menu' }
  | { name: 'assistant' }
  | { name: 'checkout' }
  | { name: 'booking'; id: string }
  | { name: 'staff' }
  | { name: 'legal'; doc: 'offer' | 'privacy' };

type Store = {
  config: Config | null;
  user: User | null;
  setUser: (u: User) => void;
  active: Booking | null;
  wallet: Wallet | null;
  refreshMe: () => Promise<void>;
  menu: MenuCategory[];
  itemById: Map<string, MenuItem>;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  cart: Cart;
  setQty: (id: string, qty: number) => void;
  addItems: (ids: string[]) => boolean;
  clearCart: () => void;
  route: Route;
  stack: Route[];
  push: (r: Route) => void;
  back: () => void;
  reset: (r: Route) => void;
  toast: (msg: string, kind?: ToastKind) => void;
  repeat: (b: Booking) => void;
  registration: { open: boolean; hasNext: boolean };
  /** Открыть регистрацию; then — что сделать после (например, продолжить бронь) */
  askRegistration: (then?: () => void) => void;
  closeRegistration: (done: boolean, openAssistant?: boolean) => void;
  bootError: string | null;
};

const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [active, setActive] = useState<Booking | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cart, setCart] = useState<Cart>({});
  // Панель кампуса сразу: ?panel в адресе (планшет) или ссылка из бота t.me/<бот>/<app>?startapp=panel
  const [stack, setStack] = useState<Route[]>(() => {
    const q = new URLSearchParams(location.search);
    const start = (window as { Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: string } } } }).Telegram?.WebApp?.initDataUnsafe?.start_param
      ?? q.get('tgWebAppStartParam');
    return q.has('panel') || start === 'panel' ? [{ name: 'home' }, { name: 'staff' }] : [{ name: 'home' }];
  });

  const refreshMe = useCallback(async () => {
    const me = await api.me();
    setUser(me.user);
    setActive(me.active);
    setWallet(me.wallet);
  }, []);

  const [registration, setRegistration] = useState({ open: false, hasNext: false });
  const regThen = useRef<(() => void) | null>(null);

  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    api.config().then(setConfig).catch(() => {});
    api.menu().then(setMenu).catch(() => {});
    refreshMe().catch((e) => setBootError((e as Error).message));
    const t = window.setInterval(() => refreshMe().catch(() => {}), 15_000);
    return () => window.clearInterval(t);
  }, [refreshMe]);

  const itemById = useMemo(() => new Map(menu.flatMap((c) => c.items.map((i) => [i.id, i]))), [menu]);

  // По умолчанию — ошибка: почти все вызовы показывают сообщение сервера из catch
  const toast = useCallback((msg: string, kind: ToastKind = 'error') => notify(t(msg), kind), []); // t(): переводим и сообщения сервера

  const value: Store = {
    config, user, setUser, active, wallet, refreshMe, menu, itemById,
    draft, setDraft, cart,
    setQty: (id, qty) => setCart((c) => {
      const n = { ...c };
      if (qty <= 0) delete n[id]; else n[id] = Math.min(qty, 10);
      return n;
    }),
    addItems: (ids) => {
      if (new Set(ids).size !== ids.length) return false;
      const canAdd = (current: Cart) => ids.every((id) =>
        itemById.has(id) && itemById.get(id)?.inStock !== false && (current[id] ?? 0) < 10);
      if (!ids.length || !canAdd(cart)) return false;
      setCart((current) => {
        if (!canAdd(current)) return current;
        const updated = { ...current };
        for (const id of ids) updated[id] = (updated[id] ?? 0) + 1;
        return updated;
      });
      return true;
    },
    clearCart: () => setCart({}),
    route: stack[stack.length - 1], stack,
    push: (r) => { setStack((s) => [...s, r]); window.scrollTo(0, 0); },
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    reset: (r) => { setStack([r]); window.scrollTo(0, 0); },
    toast, bootError,
    registration,
    askRegistration: (then) => { regThen.current = then ?? null; setRegistration({ open: true, hasNext: Boolean(then) }); },
    closeRegistration: (done, openAssistant) => {
      const next = regThen.current;
      regThen.current = null;
      setRegistration({ open: false, hasNext: false });
      if (done && next) setTimeout(next, 280); // даём шторке уехать вниз
      if (done && openAssistant && !next) setStack((s) => [...s, { name: 'assistant' }]);
    },
    // «Повторить»: тот же заказ в корзину и тот же кампус с выбранным местом (если оно свободно)
    repeat: (b) => {
      const next: Cart = {};
      for (const i of b.items) if (itemById.has(i.id)) next[i.id] = i.qty;
      setCart(next);
      haptic.impact();
      const missing = b.items.length - Object.keys(next).length;
      if (missing) toast(missing === b.items.length ? t('Этих позиций больше нет в меню') : t('Часть позиций больше нет в меню'), 'warning');
      setStack((s) => [...s, { name: 'campus', id: b.campus.id, seatId: b.seat.id }]);
      window.scrollTo(0, 0);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
