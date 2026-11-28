import { lazy, Suspense, useEffect, useState } from 'react';
import { useStore } from './store';
import { haptic, setBackButton } from './tg';
import { Spinner } from './components/ui';
import Intro, { introSeen } from './screens/Intro';
import { RegisterSheet } from './components/RegisterSheet';
import Home from './screens/Home';
import CampusScreen from './screens/CampusScreen';
import MenuScreen from './screens/MenuScreen';
import Checkout from './screens/Checkout';
import BookingScreen from './screens/BookingScreen';
import Bookings from './screens/Bookings';
import Profile from './screens/Profile';
import Panel from './screens/Panel';
import { LegalBody } from './legal';
import { DialogHost } from './components/Dialog';
import { ToastHost } from './toast';
import { t, t as tr } from './i18n';
import { useLang } from './i18n';
import { asset } from './api';

const Assistant = lazy(() => import('./screens/Assistant'));

const TABS = [
  { name: 'home', label: 'Кампусы' as const, icon: 'M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z' },
  { name: 'bookings', label: 'Брони' as const, icon: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 9 2 2 4-4' },
  { name: 'profile', label: 'Профиль' as const, icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0' },
] as const;

export default function App() {
  const { user, route, stack, back, reset, active, bootError, config } = useStore();
  useLang(); // смена языка перерисовывает всё приложение (t() читает текущий язык)
  const [intro, setIntro] = useState(introSeen);

  useEffect(() => setBackButton(stack.length > 1 ? back : null), [stack.length, back]);

  if (!user) {
    return (
      <div className="splash">
        <img src={asset('/safia-logo.png')} alt="SAFIA" />
        {bootError
          ? <div className="center"><p className="muted">{bootError}</p><button className="btn btn-ghost btn-sm" style={{ margin: '12px auto 0' }} onClick={() => location.reload()}>{t('Повторить')}</button></div>
          : <Spinner />}
      </div>
    );
  }
  if (!intro && route.name !== 'staff') return <><Intro onDone={() => setIntro(true)} /><ToastHost /></>;

  const isTab = stack.length === 1;
  let screen;
  switch (route.name) {
    case 'home': screen = <Home />; break;
    case 'bookings': screen = <Bookings />; break;
    case 'profile': screen = <Profile />; break;
    case 'campus': screen = <CampusScreen id={route.id} seatId={route.seatId} />; break;
    case 'menu': screen = <MenuScreen />; break;
    case 'assistant': screen = <Suspense fallback={<Spinner />}><Assistant /></Suspense>; break;
    case 'checkout': screen = <Checkout />; break;
    case 'booking': screen = <BookingScreen id={route.id} />; break;
    case 'staff': screen = <Panel />; break;
    case 'legal': screen = <div className="page"><LegalBody id={route.doc} holdMinutes={config?.holdMinutes ?? 30} sessionHours={config?.sessionHours ?? 3} /></div>; break;
  }

  return (
    <>
      {!isTab && route.name !== 'staff' && !(window as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData && (
        <button className="web-back" onClick={back} aria-label={t('Назад')}>‹</button>
      )}
      <main key={JSON.stringify(route)} className="screen">{screen}</main>
      {isTab && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <button key={t.name} className={route.name === t.name ? 'on' : ''} onClick={() => { haptic.tap(); reset({ name: t.name }); }}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
              <span>{tr(t.label)}</span>
              {t.name === 'bookings' && active && active.status !== 'pending_payment' && <i className="tab-dot" />}
            </button>
          ))}
        </nav>
      )}
      <RegisterSheet />
      <ToastHost />
      <DialogHost />
    </>
  );
}
