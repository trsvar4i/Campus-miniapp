import { useEffect, useMemo, useState } from 'react';
import { Drawer } from 'vaul';
import { STATIC_DEMO, api } from '../api';
import { useStore } from '../store';
import { haptic, inTelegram, requestPhone, tgUser } from '../tg';
import { Checkbox, Icon } from './ui';
import { LegalBody, TERMS_VERSION, type LegalDocId } from '../legal';
import { t } from '../i18n';
import type { Campus } from '../types';

// Имя: буквы (кириллица/латиница, включая узбекские o‘ g‘), пробел, дефис, апостроф
const NAME_MAX = 40;
const cleanName = (v: string) => v.replace(/[^\p{L}\s'‘’ʻʼ`-]/gu, '').replace(/\s{2,}/g, ' ').replace(/^\s+/, '').slice(0, NAME_MAX);
const nameOk = (v: string) => v.replace(/[^\p{L}]/gu, '').length >= 2;

// Телефон: +998 (XX) XXX-XX-XX — храним только 9 цифр после кода страны
const phoneDigits = (v: string) => {
  let d = v.replace(/\D/g, '');
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
  return d.slice(0, 9);
};
const formatPhone = (d: string) => {
  if (!d) return '';
  let out = '(' + d.slice(0, 2);
  if (d.length > 2) out += ') ' + d.slice(2, 5);
  if (d.length > 5) out += '-' + d.slice(5, 7);
  if (d.length > 7) out += '-' + d.slice(7, 9);
  return out;
};
export const prettyPhone = (p: string | null) => (p ? `+998 ${formatPhone(phoneDigits(p))}` : '');

/** Место учёбы хранится как id кампуса (или 'guest'); старые записи — названием, поэтому сверяем оба */
export const findCampus = (campuses: Campus[] | null, institution: string | null) =>
  institution ? campuses?.find((c) => c.id === institution || c.name === institution) ?? null : null;

/**
 * Регистрация одной шторкой — открывается, когда человек бронирует (или из профиля, чтобы изменить данные).
 * Обязательны только имя (подставлено из Telegram) и телефон (в Telegram — одной кнопкой). Место учёбы — по желанию.
 */
export function RegisterSheet() {
  const { user, setUser, toast, config, registration, closeRegistration } = useStore();
  const open = registration.open;
  const editing = Boolean(user?.registered);
  const tgu = tgUser() as { first_name?: string; last_name?: string } | undefined;

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [manualPhone, setManualPhone] = useState(!inTelegram);
  const [place, setPlace] = useState<string>(''); // id кампуса | 'guest' | ''
  const [teacher, setTeacher] = useState(false);
  const [agree, setAgree] = useState(false);
  const [doc, setDoc] = useState<LegalDocId | null>(null);
  const [busy, setBusy] = useState(false);
  const [campuses, setCampuses] = useState<Campus[] | null>(null);

  // при каждом открытии — заново заполняем тем, что уже знаем
  useEffect(() => {
    if (!open) return;
    api.campuses().then(setCampuses).catch(() => {});
    setFullName(cleanName(user?.fullName || [tgu?.first_name, tgu?.last_name].filter(Boolean).join(' ') || ''));
    setPhone(phoneDigits(user?.phone || ''));
    setManualPhone(!inTelegram || Boolean(user?.phone));
    setTeacher(user?.role === 'staff');
    setAgree(editing);
    setDoc(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open || !campuses) return;
    const c = findCampus(campuses, user?.institution ?? null);
    setPlace(c ? c.id : user?.role === 'guest' ? 'guest' : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, campuses]);

  const sorted = useMemo(() => [...(campuses ?? [])].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'Университет' ? -1 : 1)), [campuses]);
  const chosen = campuses?.find((c) => c.id === place);
  // роль выводится из места: вуз → студент, лицей → ученик; «я преподаватель» — отдельной галочкой
  const role = place === 'guest' ? 'guest' : teacher ? 'staff' : chosen?.kind === 'Лицей' ? 'pupil' : chosen ? 'student' : 'guest';

  // кнопка сама говорит, чего не хватает
  const missing = !nameOk(fullName) ? t('Укажите имя') : phone.length !== 9 ? t('Укажите телефон') : !agree ? t('Примите условия') : '';

  const sharePhone = async () => {
    haptic.tap();
    const p = await requestPhone();
    if (p) { setPhone(phoneDigits(p)); haptic.success(); }
    else setManualPhone(true);
  };

  const submit = async () => {
    if (missing) return;
    setBusy(true);
    try {
      const res = await api.register({ fullName: fullName.trim(), phone: `+998${phone}`, institution: place === 'guest' ? '' : place, role, termsVersion: TERMS_VERSION });
      haptic.success();
      setUser(res.user);
      toast(editing ? t('Данные сохранены') : t('Готово, {name}! Теперь можно бронировать', { name: res.user.fullName?.split(' ')[0] ?? '' }), 'success');
      closeRegistration(true, !editing && !STATIC_DEMO); // ассистенту нужен сервер — в статическом демо не открываем
    } catch (e) {
      haptic.error();
      toast((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <Drawer.Root open={open} onOpenChange={(o) => { if (!o) closeRegistration(false); }} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="drawer-overlay" />
        <Drawer.Content className="sheet drawer-content reg-sheet" aria-describedby={undefined}>
          <div className="drawer-handle" aria-hidden="true" />
          {doc ? (
            <div className="reg-doc">
              <button className="link reg-back" onClick={() => setDoc(null)}>‹ {t('Назад')}</button>
              <LegalBody id={doc} holdMinutes={config?.holdMinutes ?? 30} sessionHours={config?.sessionHours ?? 3} />
              <button className="btn btn-primary" onClick={() => { setAgree(true); setDoc(null); }}>{t('Принимаю')}</button>
            </div>
          ) : (
            <>
              <div className="reg-head">
                <Drawer.Title asChild><h2>{editing ? t('Ваши данные') : t('Почти готово')}</h2></Drawer.Title>
                <p className="muted small">{editing ? t('Их видит кассир, когда вы приходите по брони.') : t('Два шага — и место ваше. Это нужно один раз.')}</p>
              </div>

              <label className="field">
                <span>{t('Как к вам обращаться')}</span>
                <input value={fullName} onChange={(e) => setFullName(cleanName(e.target.value))} maxLength={NAME_MAX}
                  placeholder="Азиз Каримов" autoComplete="name" autoCapitalize="words" />
                {tgu?.first_name && !editing && <small className="field-hint">{t('Взяли из Telegram — можно поправить')}</small>}
              </label>

              <div className="field">
                <span>{t('Телефон')}</span>
                {phone.length === 9 && !manualPhone ? (
                  <div className="phone-done">
                    <Icon name="check" size={18} />
                    <b>{prettyPhone(phone)}</b>
                    <button className="link" onClick={() => setManualPhone(true)}>{t('Изменить')}</button>
                  </div>
                ) : manualPhone ? (
                  <div className="phone-input">
                    <span className="phone-code">+998</span>
                    <input value={formatPhone(phone)} onChange={(e) => setPhone(phoneDigits(e.target.value))} maxLength={14}
                      inputMode="numeric" type="tel" placeholder="(90) 123-45-67" autoComplete="tel-national" />
                  </div>
                ) : (
                  <>
                    <button className="btn btn-primary reg-share" onClick={sharePhone}>
                      <Icon name="phone" size={18} /> {t('Поделиться номером из Telegram')}
                    </button>
                    <button className="link reg-manual" onClick={() => setManualPhone(true)}>{t('Ввести вручную')}</button>
                  </>
                )}
                <small className="field-hint">{t('Чтобы кассир нашёл вашу бронь, даже если у вас пропадёт интернет.')}</small>
              </div>

              <div className="field">
                <span>{t('Где учитесь или работаете')} <em className="optional">{t('по желанию')}</em></span>
                <div className="chips wrap">
                  {sorted.map((c) => (
                    <button key={c.id} className={`chip ${place === c.id ? 'on' : ''}`} onClick={() => { haptic.tap(); setPlace(place === c.id ? '' : c.id); }}>{c.name}</button>
                  ))}
                  <button className={`chip ${place === 'guest' ? 'on' : ''}`} onClick={() => { haptic.tap(); setPlace(place === 'guest' ? '' : 'guest'); setTeacher(false); }}>{t('Не учусь здесь')}</button>
                </div>
                {chosen && (
                  <label className="reg-toggle">
                    <input type="checkbox" checked={teacher} onChange={(e) => setTeacher(e.target.checked)} />
                    <span>{t('Я преподаю или работаю в {place}', { place: chosen.name })}</span>
                  </label>
                )}
                {chosen && <small className="field-hint">{t('Кампус {place} будет первым на главной.', { place: chosen.name })}</small>}
              </div>

              {!editing && (
                <Checkbox checked={agree} onChange={setAgree}>
                  {t('Согласен с')}{' '}
                  <button type="button" className="link" onClick={(e) => { e.preventDefault(); setDoc('offer'); }}>{t('офертой')}</button>
                  {' '}{t('и')}{' '}
                  <button type="button" className="link" onClick={(e) => { e.preventDefault(); setDoc('privacy'); }}>{t('обработкой данных')}</button>
                </Checkbox>
              )}

              <button className="btn btn-primary reg-submit" disabled={busy || Boolean(missing)} onClick={submit}>
                {busy ? t('Сохраняем…') : missing || (registration.hasNext ? t('Продолжить бронь') : t('Сохранить'))}
              </button>
            </>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
