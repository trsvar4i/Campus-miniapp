import { useSyncExternalStore } from 'react';
import { inTelegram, tg } from './tg';

// Настройки интерфейса: тема и язык. Хранятся на устройстве.
export type ThemePref = 'system' | 'light' | 'dark';
export type Lang = 'ru' | 'uz' | 'en';
type Prefs = { theme: ThemePref; lang: Lang; resolved: 'light' | 'dark' };

const KEY = 'safia-campus-prefs';
const listeners = new Set<() => void>();
const media = window.matchMedia?.('(prefers-color-scheme: dark)');

function initialLang(): Lang {
  const code: string = tg?.initDataUnsafe?.user?.language_code || navigator.language || 'ru';
  if (code.startsWith('uz')) return 'uz';
  if (code.startsWith('en')) return 'en';
  return 'ru';
}

const saved: Partial<Prefs> = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
})();

// «Как в системе»: внутри Telegram — тема Telegram, в браузере — тема ОС
const systemTheme = (): 'light' | 'dark' =>
  inTelegram && tg?.colorScheme ? tg.colorScheme : media?.matches ? 'dark' : 'light';

let prefs: Prefs = { theme: saved.theme ?? 'system', lang: saved.lang ?? initialLang(), resolved: 'light' };

function apply() {
  const resolved = prefs.theme === 'system' ? systemTheme() : prefs.theme;
  if (resolved !== prefs.resolved) prefs = { ...prefs, resolved };
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.lang = prefs.lang;
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim() || (resolved === 'dark' ? '#121110' : '#f9f8f6');
  const card = getComputedStyle(root).getPropertyValue('--card').trim() || '#ffffff';
  try {
    tg?.setHeaderColor?.(bg);
    tg?.setBackgroundColor?.(bg);
    tg?.setBottomBarColor?.(card);
  } catch { /* старые клиенты Telegram */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

function update(next: Partial<Prefs>) {
  prefs = { ...prefs, ...next };
  try { localStorage.setItem(KEY, JSON.stringify({ theme: prefs.theme, lang: prefs.lang })); } catch { /* приватный режим */ }
  apply();
  listeners.forEach((l) => l());
}

export const setTheme = (theme: ThemePref) => update({ theme });
export const setLang = (lang: Lang) => update({ lang });
export const getLang = () => prefs.lang;

export function usePrefs() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => prefs);
}

// Следим за сменой системной темы и темы Telegram
const onSystemChange = () => { if (prefs.theme === 'system') { apply(); listeners.forEach((l) => l()); } };
media?.addEventListener?.('change', onSystemChange);
tg?.onEvent?.('themeChanged', onSystemChange);
apply();
