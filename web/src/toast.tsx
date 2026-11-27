import '@cloudlet/toast/styles.css';
import { CloudletProvider, Toaster, createCloudlet, type NotificationKind } from '@cloudlet/toast';

// Уведомления в стиле Dynamic Island (компонент app-interface/cloudlet-toaster из библиотеки).
// Один контроллер на сессию браузера: создаётся при загрузке модуля, живёт всё время работы приложения.
const cloudlet = createCloudlet();

export type ToastKind = Extract<NotificationKind, 'info' | 'success' | 'warning' | 'error'>;

export function notify(title: string, kind: ToastKind = 'info', description?: string) {
  cloudlet.show({ title, kind, duration: kind === 'error' ? 5000 : 3200, ...(description ? { description: { kind: 'text', text: description } } : {}) });
}

const LABELS = {
  region: 'Уведомления',
  island: 'Уведомления',
  carousel: 'лента',
  slide: 'уведомление',
  close: 'Закрыть',
  retry: 'Повторить',
  cancel: 'Отмена',
  cancellationRequested: 'Отменяем…',
  acknowledgeOverflow: 'Понятно',
  clearAll: 'Очистить',
  clearAllConfirm: (n: number) => `Удалить все (${n})`,
  collapse: 'Esc — свернуть',
  stackSummary: (title: string, count: number) => (count > 1 ? `${title}, ещё ${count - 1}` : title),
  page: (i: number, total: number) => `${i} из ${total}`,
  overflowCount: (n: number) => `ещё ${n}`,
  draft: 'есть черновик',
};

export function ToastHost() {
  return (
    <CloudletProvider controller={cloudlet}>
      <Toaster position="top-center" theme="light" labels={LABELS} />
    </CloudletProvider>
  );
}
