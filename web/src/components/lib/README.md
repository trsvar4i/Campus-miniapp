# Компоненты из библиотеки aliakseych/components

Скопированы как есть (copy-in), чтобы их можно было подстроить под приложение.

| Папка | Откуда | Где используется |
|---|---|---|
| `lattice-loader/` | `components/ai-chat/lattice-loader` | экран оплаты залога: точки → галочка |
| `decrypted-text/` | `components/hero-page/decrypted-text` (React Bits) | код брони «расшифровывается» при показе |

Из той же библиотеки, как npm-пакеты (без Tailwind/shadcn-обёрток):
- `@cloudlet/toast` — `app-interface/cloudlet-toaster`, уведомления в стиле Dynamic Island (`web/src/toast.tsx`);
- `@number-flow/react` — анимированные цифры, как в `marketing/pricing`;
- `vaul` — `app-interface/drawer`, шторка товара, которую можно смахнуть вниз.

React Bits распространяется по MIT + Commons Clause: использовать в продукте можно, продавать сам компонент — нет.
