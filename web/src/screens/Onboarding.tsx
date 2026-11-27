import { useState } from 'react';
import { api } from '../api';
import { useStore } from '../store';
import { haptic, inTelegram, requestPhone, tgUser } from '../tg';
import { BottomBar } from '../components/ui';

const SLIDES = [
  { emoji: '📚', title: 'Учись и работай\nв SAFIA Campus', text: 'Островки SAFIA прямо в университетах и лицеях Ташкента — с любимыми десертами и кофе.' },
  { emoji: '🔌', title: 'Всё нужное\nу каждого места', text: 'Розетки 220V, USB-C, USB-A, лампы, а в капсулах — монитор с HDMI.' },
  { emoji: '⏱', title: 'Бронь за 30 секунд,\nприйти — за 30 минут', text: 'Залог за место — ваш заказ из меню SAFIA. После оплаты место ждёт вас 30 минут, затем сгорает без возврата.' },
];

const INSTITUTIONS = ['Westminster', 'Inha', 'Interhouse', 'Webster', 'TEAM', 'Akfa', 'Millat Umidi', 'Amity', 'MDIS', 'CAU', 'British School', 'Другое'];

export default function Onboarding() {
  const { setUser, toast } = useStore();
  const [step, setStep] = useState(0);
  const u = tgUser();
  const [fullName, setFullName] = useState(u ? [u.first_name, (u as { last_name?: string }).last_name].filter(Boolean).join(' ') : '');
  const [phone, setPhone] = useState('+998 ');
  const [institution, setInstitution] = useState('');
  const [role, setRole] = useState('student');
  const [busy, setBusy] = useState(false);

  if (step < SLIDES.length) {
    const s = SLIDES[step];
    return (
      <div className="onboard">
        <div className="onboard-top">
          <img src="/safia-logo.png" className="logo-lg" alt="SAFIA" />
          <span className="brand-word">Campus</span>
        </div>
        <div className="onboard-slide" key={step}>
          <div className="onboard-emoji">{s.emoji}</div>
          <h1>{s.title}</h1>
          <p>{s.text}</p>
        </div>
        <div className="dots">{SLIDES.map((_, i) => <i key={i} className={i === step ? 'on' : ''} />)}</div>
        <BottomBar>
          <button className="btn btn-primary" onClick={() => { haptic.tap(); setStep(step + 1); }}>
            {step === SLIDES.length - 1 ? 'Зарегистрироваться' : 'Далее'}
          </button>
        </BottomBar>
      </div>
    );
  }

  const submit = async () => {
    setBusy(true);
    try {
      const { user } = await api.register({ fullName, phone, institution, role });
      haptic.success();
      setUser(user);
    } catch (e) {
      haptic.error();
      toast((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <h1 className="title">Регистрация</h1>
      <p className="muted">Нужна один раз — чтобы бронировать места и получать уведомления в Telegram.</p>

      <label className="field">
        <span>Имя и фамилия</span>
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Азиз Каримов" autoComplete="name" />
      </label>

      <label className="field">
        <span>Телефон</span>
        <div className="field-row">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="+998 90 123 45 67" autoComplete="tel" />
          {inTelegram && (
            <button className="btn btn-ghost btn-sm" type="button" onClick={async () => {
              const p = await requestPhone();
              if (p) setPhone(p.startsWith('+') ? p : `+${p}`);
            }}>Из Telegram</button>
          )}
        </div>
      </label>

      <div className="field">
        <span>Кто вы</span>
        <div className="seg">
          {[['student', 'Студент'], ['pupil', 'Ученик лицея'], ['staff', 'Преподаватель'], ['guest', 'Гость']].map(([k, l]) => (
            <button key={k} className={role === k ? 'on' : ''} onClick={() => { haptic.tap(); setRole(k); }}>{l}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>Где учитесь или работаете</span>
        <div className="chips wrap">
          {INSTITUTIONS.map((i) => (
            <button key={i} className={`chip ${institution === i ? 'on' : ''}`} onClick={() => { haptic.tap(); setInstitution(i); }}>{i}</button>
          ))}
        </div>
      </div>

      <BottomBar>
        <button className="btn btn-primary" disabled={busy || fullName.trim().length < 2 || phone.replace(/\D/g, '').length < 9} onClick={submit}>
          {busy ? 'Сохраняем…' : 'Готово'}
        </button>
      </BottomBar>
    </div>
  );
}
