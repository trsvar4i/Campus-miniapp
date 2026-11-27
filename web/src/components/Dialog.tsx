import { useEffect, useSyncExternalStore } from 'react';
import { Icon } from './ui';
import { t } from '../i18n';

// Свой диалог подтверждения вместо window.confirm / Telegram showPopup — выглядит одинаково везде
type Req = {
  title: string; message?: string; ok: string; cancel: string; danger: boolean; icon?: string;
  resolve: (v: boolean) => void;
};

let current: Req | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function confirmDialog(o: { title: string; message?: string; ok?: string; cancel?: string; danger?: boolean; icon?: string }): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ok: t('Да'), cancel: t('Отмена'), danger: false, ...o, resolve };
    emit();
  });
}

function close(v: boolean) {
  const r = current;
  current = null;
  emit();
  r?.resolve(v);
}

export function DialogHost() {
  const d = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);

  useEffect(() => {
    if (!d) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [d]);

  if (!d) return null;
  return (
    <div className="dialog-backdrop" onClick={() => close(false)}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" onClick={(e) => e.stopPropagation()}>
        {d.icon && <div className={`dialog-icon ${d.danger ? 'danger' : ''}`}><Icon name={d.icon} size={26} /></div>}
        <h3 id="dlg-title">{d.title}</h3>
        {d.message && <p>{d.message}</p>}
        <div className="dialog-actions">
          <button className="btn btn-ghost" onClick={() => close(false)} autoFocus>{d.cancel}</button>
          <button className={`btn ${d.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>{d.ok}</button>
        </div>
      </div>
    </div>
  );
}
