import { useEffect, useRef, useState } from 'react';
import { setLang, setTheme, usePrefs, type Lang, type ThemePref } from '../prefs';
import { t } from '../i18n';
import { haptic } from '../tg';
import { Icon, Segmented } from './ui';

const LANG_SHORT: Record<Lang, string> = { ru: 'RU', uz: 'UZ', en: 'EN' };
const THEME_ICON: Record<ThemePref, string> = { system: 'auto', light: 'sun', dark: 'moon' };

/** Кнопка в шапке: язык + тема. Открывает небольшую панель с двумя переключателями. */
export function PrefsMenu() {
  const prefs = usePrefs();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div className="prefs" ref={ref}>
      <button
        className={`prefs-btn ${open ? 'on' : ''}`}
        aria-expanded={open}
        aria-label={t('Язык и тема')}
        onClick={() => { haptic.tap(); setOpen(!open); }}
      >
        <Icon name="globe" size={16} />
        <span>{LANG_SHORT[prefs.lang]}</span>
        <i className="prefs-sep" />
        <Icon name={THEME_ICON[prefs.theme]} size={16} />
      </button>
      {open && (
        <div className="prefs-panel" role="dialog" aria-label={t('Язык и тема')}>
          <div className="prefs-row">
            <span>{t('Язык')}</span>
            <Segmented
              className="sm"
              value={prefs.lang}
              onChange={(l) => { haptic.tap(); setLang(l); }}
              options={[['ru', 'Русский'], ['uz', "O'zbek"], ['en', 'English']] as const}
            />
          </div>
          <div className="prefs-row">
            <span>{t('Тема')}</span>
            <Segmented
              className="sm"
              value={prefs.theme}
              onChange={(th) => { haptic.tap(); setTheme(th); }}
              options={[
                ['system', <><Icon name="auto" size={15} /> {t('Как в системе')}</>],
                ['light', <><Icon name="sun" size={15} /> {t('Светлая')}</>],
                ['dark', <><Icon name="moon" size={15} /> {t('Тёмная')}</>],
              ] as const}
            />
          </div>
          {prefs.theme === 'system' && (
            <p className="prefs-note">{t('Сейчас: {theme} — как в системе. Меняется само, когда меняется тема телефона или Telegram.', { theme: prefs.resolved === 'dark' ? t('тёмная') : t('светлая') })}</p>
          )}
        </div>
      )}
    </div>
  );
}
