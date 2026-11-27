import { useState } from 'react';
import { api } from '../api';
import { useStore } from '../store';
import { haptic, inTelegram, requestPhone, tgUser } from '../tg';
import { BottomBar, Checkbox, Icon } from '../components/ui';
import { LegalBody, TERMS_VERSION, type LegalDocId } from '../legal';
import { t } from '../i18n';
import { PrefsMenu } from '../components/PrefsMenu';
import { asset } from '../api';

const SLIDES = [
  { icon: 'cowork', title: 'Учись и работай\nв SAFIA Campus', text: 'Островки SAFIA прямо в университетах и лицеях Ташкента — с любимыми десертами и кофе.' },
  { icon: 'power', title: 'Всё нужное\nу каждого места', text: 'Розетки 220V, USB-C, USB-A, лампы, а в капсулах — монитор с HDMI.' },
  { icon: 'timer', title: 'Бронь за 30 секунд,\nприйти — за 30 минут', text: 'Залог за место — ваш заказ из меню SAFIA. После оплаты место ждёт вас 30 минут, затем сгорает без возврата.' },
];

// Имя: буквы (кириллица/латиница, включая узбекские o‘ g‘), пробел, дефис, апостроф
const NAME_MAX = 40;
const cleanName = (v: string) => v.replace(/[^\p{L}\s'‘’ʻʼ`-]/gu, '').replace(/\s{2,}/g, ' ').replace(/^\s+/, '').slice(0, NAME_MAX);
const nameError = (v: string) => {
  const letters = v.replace(/[^\p{L}]/gu, '');
  if (!v.trim()) return '';
  if (letters.length < 2) return t('Минимум 2 буквы');
  return '';
};

// Телефон: +998 (XX) XXX-XX-XX — храним только 9 цифр после кода страны
const phoneDigits = (v: string) => {
  let d = v.replace(/\D/g, '');
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
  return d.slice(0, 9);
};
const formatPhone = (d: string) => {
  if (!d) return '';
  // разделители добавляем только перед следующей цифрой — тогда Backspace не «застревает»
  let out = '(' + d.slice(0, 2);
  if (d.length > 2) out += ') ' + d.slice(2, 5);
  if (d.length > 5) out += '-' + d.slice(5, 7);
  if (d.length > 7) out += '-' + d.slice(7, 9);
  return out;
};

const INSTITUTIONS = ['Westminster', 'Inha', 'Interhouse', 'Webster', 'TEAM', 'Akfa', 'Millat Umidi', 'Amity', 'MDIS', 'CAU', 'British School', 'Другое'];

export default function Onboarding() {
  const { setUser, toast, config } = useStore();
  const [step, setStep] = useState(0);
  const u = tgUser();
  const [fullName, setFullName] = useState(u ? cleanName([u.first_name, (u as { last_name?: string }).last_name].filter(Boolean).join(' ')) : '');
  const [nameTouched, setNameTouched] = useState(false);
  const [phone, setPhone] = useState(''); // 9 цифр без +998
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [institution, setInstitution] = useState('');
  const [role, setRole] = useState('student');
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [doc, setDoc] = useState<LegalDocId | null>(null);

  if (step < SLIDES.length) {
    const s = SLIDES[step];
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
          <button className="btn btn-primary" onClick={() => { haptic.tap(); setStep(step + 1); }}>
            {step === SLIDES.length - 1 ? t('Зарегистрироваться') : t('Далее')}
          </button>
        </BottomBar>
      </div>
    );
  }

  const submit = async () => {
    setBusy(true);
    try {
      const { user } = await api.register({ fullName: fullName.trim(), phone: `+998${phone}`, institution, role, termsVersion: TERMS_VERSION });
      haptic.success();
      setUser(user);
    } catch (e) {
      haptic.error();
      toast((e as Error).message);
    } finally { setBusy(false); }
  };

  const nErr = nameError(fullName) || (fullName.trim() ? '' : t('Введите имя'));
  const pErr = phone.length === 9 ? '' : t('Введите номер полностью: 9 цифр');
  const valid = !nErr && !pErr && agree;

  return (
    <div className="page has-bottom">
      <h1 className="title">{t('Регистрация')}</h1>
      <p className="muted">{t('Нужна один раз — чтобы бронировать места и получать уведомления в Telegram.')}</p>

      <label className="field">
        <span>{t('Имя и фамилия')}</span>
        <input
          value={fullName}
          onChange={(e) => setFullName(cleanName(e.target.value))}
          onBlur={() => { setNameTouched(true); setFullName((v) => v.trim()); }}
          maxLength={NAME_MAX}
          placeholder="Азиз Каримов"
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="next"
          aria-invalid={nameTouched && !!nErr}
          className={nameTouched && nErr ? 'invalid' : ''}
        />
        {nameTouched && nErr ? <small className="field-err">{nErr}</small> : <small className="field-hint">{t('Только буквы, от 2 символов')}</small>}
      </label>

      <label className="field">
        <span>{t('Телефон')}</span>
        <div className="field-row">
          <div className={`phone-input ${phoneTouched && pErr ? 'invalid' : ''}`}>
            <span className="phone-code">+998</span>
            <input
              value={formatPhone(phone)}
              onChange={(e) => setPhone(phoneDigits(e.target.value))}
              onBlur={() => setPhoneTouched(true)}
              maxLength={14}
              inputMode="numeric"
              type="tel"
              placeholder="(90) 123-45-67"
              autoComplete="tel-national"
              aria-invalid={phoneTouched && !!pErr}
            />
          </div>
          {inTelegram && (
            <button className="btn btn-ghost btn-sm" type="button" onClick={async () => {
              const p = await requestPhone();
              if (p) { setPhone(phoneDigits(p)); setPhoneTouched(true); }
            }}>{t('Из Telegram')}</button>
          )}
        </div>
        {phoneTouched && pErr && <small className="field-err">{pErr}</small>}
      </label>

      <div className="field">
        <span>{t('Кто вы')}</span>
        <div className="seg">
          {[['student', t('Студент')], ['pupil', t('Ученик лицея')], ['staff', t('Преподаватель')], ['guest', t('Гость')]].map(([k, l]) => (
            <button key={k} className={role === k ? 'on' : ''} onClick={() => { haptic.tap(); setRole(k); }}>{l}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>{t('Где учитесь или работаете')}</span>
        <div className="chips wrap">
          {INSTITUTIONS.map((i) => (
            <button key={i} className={`chip ${institution === i ? 'on' : ''}`} onClick={() => { haptic.tap(); setInstitution(i); }}>{i === 'Другое' ? t('Другое') : i}</button>
          ))}
        </div>
      </div>

      <Checkbox checked={agree} onChange={setAgree}>
        {t('Принимаю условия')}{' '}
        <button type="button" className="link" onClick={(e) => { e.preventDefault(); setDoc('offer'); }}>{t('публичной оферты')}</button>
        {' '}{t('и даю согласие на обработку персональных данных по')}{' '}
        <button type="button" className="link" onClick={(e) => { e.preventDefault(); setDoc('privacy'); }}>{t('политике конфиденциальности')}</button>
      </Checkbox>

      {doc && (
        <div className="sheet-backdrop" onClick={() => setDoc(null)}>
          <div className="sheet legal-sheet" onClick={(e) => e.stopPropagation()}>
            <LegalBody id={doc} holdMinutes={config?.holdMinutes ?? 30} sessionHours={config?.sessionHours ?? 3} />
            <button className="btn btn-primary" onClick={() => { setAgree(true); setDoc(null); }}>{t('Принимаю')}</button>
          </div>
        </div>
      )}

      <BottomBar>
        <button className="btn btn-primary" disabled={busy || !valid} onClick={submit}>
          {busy ? t('Сохраняем…') : t('Готово')}
        </button>
      </BottomBar>
    </div>
  );
}
