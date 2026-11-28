// Тонкая обёртка над Telegram WebApp SDK с безопасными заглушками для обычного браузера.
/* eslint-disable @typescript-eslint/no-explicit-any */
const W: any = (window as any).Telegram?.WebApp;

export const tg = W;
export const inTelegram = Boolean(W?.initData);

export function initTelegram() {
  if (!W) return;
  W.ready();
  W.expand();
  try {
    // цвета шапки и фона Telegram выставляет prefs.ts под текущую тему
    W.disableVerticalSwipes?.();
  } catch { /* старые клиенты */ }
}

export const haptic = {
  tap: () => W?.HapticFeedback?.selectionChanged?.(),
  impact: (s: 'light' | 'medium' | 'heavy' = 'light') => W?.HapticFeedback?.impactOccurred?.(s),
  success: () => W?.HapticFeedback?.notificationOccurred?.('success'),
  error: () => W?.HapticFeedback?.notificationOccurred?.('error'),
  warning: () => W?.HapticFeedback?.notificationOccurred?.('warning'),
};

export function setBackButton(handler: (() => void) | null) {
  const bb = W?.BackButton;
  if (!bb) return () => {};
  if (!handler) { bb.hide(); return () => {}; }
  bb.onClick(handler);
  bb.show();
  return () => { bb.offClick(handler); bb.hide(); };
}

export function setMainButton(text: string, handler: () => void) {
  const button = inTelegram ? W?.MainButton : null;
  if (!button) return;
  button.setText(text);
  button.onClick(handler);
  button.show();
  return () => { button.offClick(handler); button.hide(); };
}

export function openInvoice(url: string): Promise<'paid' | 'cancelled' | 'failed' | 'pending'> {
  return new Promise((resolve) => {
    if (!W?.openInvoice) { window.open(url, '_blank'); resolve('pending'); return; }
    W.openInvoice(url, (status: any) => resolve(status));
  });
}

export function requestPhone(): Promise<string | null> {
  return new Promise((resolve) => {
    if (!W?.requestContact || !inTelegram) { resolve(null); return; }
    W.requestContact((ok: boolean, res: any) => {
      resolve(ok ? res?.responseUnsafe?.contact?.phone_number ?? null : null);
    });
  });
}

export function scanQr(text: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (!W?.showScanQrPopup || !inTelegram) { resolve(null); return; }
    W.showScanQrPopup({ text }, (data: string) => { resolve(data); return true; });
  });
}

export function openMap(lat: number, lng: number) {
  const url = `https://yandex.uz/maps/?rtext=~${lat},${lng}&rtt=auto`;
  if (W?.openLink) W.openLink(url); else window.open(url, '_blank');
}

export const tgUser = () => W?.initDataUnsafe?.user as { id: number; first_name: string; username?: string } | undefined;
