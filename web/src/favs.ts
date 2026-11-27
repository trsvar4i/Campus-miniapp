import { useSyncExternalStore } from 'react';

// Избранные позиции меню — хранятся на устройстве (localStorage), без сервера
const KEY = 'safia-campus-favs';
const listeners = new Set<() => void>();

let favs: string[] = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
})();

export function toggleFav(id: string) {
  favs = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id];
  try { localStorage.setItem(KEY, JSON.stringify(favs)); } catch { /* приватный режим */ }
  listeners.forEach((l) => l());
}

export function useFavs() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => favs,
  );
}
