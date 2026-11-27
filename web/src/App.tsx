import { useEffect } from 'react';
import { useStore } from './store';
import { haptic, setBackButton } from './tg';
import { Spinner } from './components/ui';
import Onboarding from './screens/Onboarding';
import Home from './screens/Home';
import CampusScreen from './screens/CampusScreen';
import MenuScreen from './screens/MenuScreen';
import Checkout from './screens/Checkout';
import BookingScreen from './screens/BookingScreen';
import Bookings from './screens/Bookings';
import Profile from './screens/Profile';
import Staff from './screens/Staff';
import { LegalBody } from './legal';
import { DialogHost } from './components/Dialog';

const TABS = [
  { name: 'home', label: 'Кампусы', icon: 'M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z' },
  { name: 'bookings', label: 'Брони', icon: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 9 2 2 4-4' },
  { name: 'profile', label: 'Профиль', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0' },
] as const;

export default function App() {
  const { user, route, stack, back, reset, active, toastMsg, bootError, config } = useStore();

  useEffect(() => setBackButton(stack.length > 1 ? back : null), [stack.length, back]);

  if (!user) {
    return (
      <div className="splash">
        <img src="/safia-logo.png" alt="SAFIA" />
        {bootError
          ? <div className="center"><p className="muted">{bootError}</p><button className="btn btn-ghost btn-sm" style={{ margin: '12px auto 0' }} onClick={() => location.reload()}>Повторить</button></div>
          : <Spinner />}
      </div>
    );
  }
  if (!user.registered) return <><Onboarding />{toastMsg && <div className="toast">{toastMsg}</div>}</>;

  const isTab = stack.length === 1;
  let screen;
  switch (route.name) {
    case 'home': screen = <Home />; break;
    case 'bookings': screen = <Bookings />; break;
    case 'profile': screen = <Profile />; break;
    case 'campus': screen = <CampusScreen id={route.id} seatId={route.seatId} />; break;
    case 'menu': screen = <MenuScreen />; break;
    case 'checkout': screen = <Checkout />; break;
    case 'booking': screen = <BookingScreen id={route.id} />; break;
    case 'staff': screen = <Staff />; break;
    case 'legal': screen = <div className="page"><LegalBody id={route.doc} holdMinutes={config?.holdMinutes ?? 30} sessionHours={config?.sessionHours ?? 3} /></div>; break;
  }

  return (
    <>
      {!isTab && !(window as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData && (
        <button className="web-back" onClick={back} aria-label="Назад">‹</button>
      )}
      <main key={JSON.stringify(route)} className="screen">{screen}</main>
      {isTab && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <button key={t.name} className={route.name === t.name ? 'on' : ''} onClick={() => { haptic.tap(); reset({ name: t.name }); }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
              <span>{t.label}</span>
              {t.name === 'bookings' && active && active.status !== 'pending_payment' && <i className="tab-dot" />}
            </button>
          ))}
        </nav>
      )}
      {toastMsg && <div className="toast">{toastMsg}</div>}
      <DialogHost />
    </>
  );
}
