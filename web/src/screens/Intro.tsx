import { useState } from 'react';
import { asset } from '../api';
import { haptic } from '../tg';
import { BottomBar, Icon } from '../components/ui';
import { PrefsMenu } from '../components/PrefsMenu';
import { t } from '../i18n';

const SLIDES = [
  { icon: 'cowork', title: 'Учись и работай\nв SAFIA Campus', text: 'Островки SAFIA прямо в университетах и лицеях Ташкента — с любимыми десертами и кофе.' },
  { icon: 'power', title: 'Всё нужное\nу каждого места', text: 'Розетки 220V, USB-C, USB-A, лампы, а в капсулах — монитор с HDMI.' },
  { icon: 'timer', title: 'Бронь за 30 секунд,\nприйти — за 30 минут', text: 'Залог — любой заказ из меню SAFIA, даже минимальный, и место ваше на 3 часа. После оплаты у вас 30 минут, чтобы прийти. Не успеете — деньги останутся на балансе SAFIA.' },
];

const KEY = 'safia-campus-intro-seen';
export const introSeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

/** Знакомство: показывается один раз, можно пропустить. Регистрации здесь нет — она появится при первой брони. */
export default function Intro({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const finish = () => { try { localStorage.setItem(KEY, '1'); } catch { /* приватный режим */ } onDone(); };
  const s = SLIDES[step];
  const last = step === SLIDES.length - 1;
  return (
    <div className="onboard">
      <div className="onboard-top">
        <img src={asset('/safia-logo.png')} className="logo-lg" alt="SAFIA" />
        <span className="brand-word">Campus</span>
        <PrefsMenu />
      </div>
      <div className="onboard-slide" key={step}>
        <div className="onboard-emoji"><Icon name={s.icon} size={56} /></div>
        <h1>{t(s.title)}</h1>
        <p>{t(s.text)}</p>
      </div>
      <div className="dots">{SLIDES.map((_, i) => <i key={i} className={i === step ? 'on' : ''} />)}</div>
      <BottomBar>
        <div className="intro-actions">
          {!last && <button className="btn btn-ghost intro-skip" onClick={() => { haptic.tap(); finish(); }}>{t('Пропустить')}</button>}
          <button className="btn btn-primary" onClick={() => { haptic.tap(); if (last) finish(); else setStep(step + 1); }}>
            {last ? t('Смотреть кампусы') : t('Далее')}
          </button>
        </div>
      </BottomBar>
    </div>
  );
}
