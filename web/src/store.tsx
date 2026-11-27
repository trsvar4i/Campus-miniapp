import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from './api';
import type { Booking, Cart, Config, Draft, MenuCategory, MenuItem, User } from './types';

export type Route =
  | { name: 'home' }
  | { name: 'bookings' }
  | { name: 'profile' }
  | { name: 'campus'; id: string }
  | { name: 'menu' }
  | { name: 'checkout' }
  | { name: 'booking'; id: string }
  | { name: 'staff' }
  | { name: 'legal'; doc: 'offer' | 'privacy' };

type Store = {
  config: Config | null;
  user: User | null;
  setUser: (u: User) => void;
  active: Booking | null;
  refreshMe: () => Promise<void>;
  menu: MenuCategory[];
  itemById: Map<string, MenuItem>;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  cart: Cart;
  setQty: (id: string, qty: number) => void;
  clearCart: () => void;
  route: Route;
  stack: Route[];
  push: (r: Route) => void;
  back: () => void;
  reset: (r: Route) => void;
  toast: (msg: string) => void;
  toastMsg: string | null;
  bootError: string | null;
};

const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [active, setActive] = useState<Booking | null>(null);
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cart, setCart] = useState<Cart>({});
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [toastMsg, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number>(0);

  const refreshMe = useCallback(async () => {
    const me = await api.me();
    setUser(me.user);
    setActive(me.active);
  }, []);

  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    api.config().then(setConfig).catch(() => {});
    api.menu().then(setMenu).catch(() => {});
    refreshMe().catch((e) => setBootError((e as Error).message));
    const t = window.setInterval(() => refreshMe().catch(() => {}), 15_000);
    return () => window.clearInterval(t);
  }, [refreshMe]);

  const itemById = useMemo(() => new Map(menu.flatMap((c) => c.items.map((i) => [i.id, i]))), [menu]);

  const toast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const value: Store = {
    config, user, setUser, active, refreshMe, menu, itemById,
    draft, setDraft, cart,
    setQty: (id, qty) => setCart((c) => {
      const n = { ...c };
      if (qty <= 0) delete n[id]; else n[id] = Math.min(qty, 10);
      return n;
    }),
    clearCart: () => setCart({}),
    route: stack[stack.length - 1], stack,
    push: (r) => { setStack((s) => [...s, r]); window.scrollTo(0, 0); },
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    reset: (r) => { setStack([r]); window.scrollTo(0, 0); },
    toast, toastMsg, bootError,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
