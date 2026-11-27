import '@cloudlet/toast/styles.css';
import { CloudletProvider, Toaster, createCloudlet, type NotificationKind } from '@cloudlet/toast';
import { t } from './i18n';
import { usePrefs } from './prefs';

// Уведомления в стиле Dynamic Island (компонент app-interface/cloudlet-toaster из библиотеки).
// Один контроллер на сессию браузера: создаётся при загрузке модуля, живёт всё время работы приложения.
const cloudlet = createCloudlet();

export type ToastKind = Extract<NotificationKind, 'info' | 'success' | 'warning' | 'error'>;

export function notify(title: string, kind: ToastKind = 'info', description?: string) {
  cloudlet.show({ title, kind, duration: kind === 'error' ? 5000 : 3200, ...(description ? { description: { kind: 'text', text: description } } : {}) });
}

const labels = () => ({
  region: t('Уведомления'),
  island: t('Уведомления'),
  carousel: t('лента'),
  slide: t('уведомление'),
  close: t('Закрыть'),
  retry: t('Повторить'),
  cancel: t('Отмена'),
  cancellationRequested: t('Отменяем…'),
  acknowledgeOverflow: t('Понятно'),
  clearAll: t('Очистить'),
  clearAllConfirm: (n: number) => t('Удалить все ({n})', { n }),
  collapse: t('Esc — свернуть'),
  stackSummary: (title: string, count: number) => (count > 1 ? t('{title}, ещё {n}', { title, n: count - 1 }) : title),
  page: (i: number, total: number) => t('{i} из {total}', { i, total }),
  overflowCount: (n: number) => t('ещё {n}', { n }),
  draft: t('есть черновик'),
});

export function ToastHost() {
  const { resolved, lang } = usePrefs();
  return (
    <CloudletProvider controller={cloudlet}>
      <Toaster key={lang} position="top-center" theme={resolved} labels={labels()} />
    </CloudletProvider>
  );
}
