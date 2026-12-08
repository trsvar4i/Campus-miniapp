import { getLang, usePrefs } from './prefs';
import { EN, UZ } from './i18n-dict';

/**
 * Перевод: ключ — сама русская строка, {name} — подстановки.
 * Нет перевода — показываем русский оригинал (так же переводятся и сообщения сервера).
 */
export function t(ru: string, vars?: Record<string, string | number>): string {
  const lang = getLang();
  const dict = lang === 'uz' ? UZ : lang === 'en' ? EN : null;
  let s = (dict && dict[ru]) || ru;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  return s;
}

/** Подписка на смену языка — компонент перерисуется */
export const useLang = () => usePrefs().lang;

export const LOCALE = { ru: 'ru-RU', uz: 'uz-UZ', en: 'en-GB' } as const;

/** «22 декабря» на языке приложения */
export const dayMonth = (ts: number) => new Date(ts).toLocaleDateString(LOCALE[getLang()], { day: 'numeric', month: 'long' });
