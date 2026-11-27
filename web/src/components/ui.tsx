import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import NumberFlow, { NumberFlowGroup } from '@number-flow/react';
import { img } from '../api';
import { t } from '../i18n';

// Линейные иконки 24×24, stroke — вместо эмодзи (одинаково выглядят на всех платформах)
const ICONS: Record<string, string> = {
  power: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  usbc: 'M13 3 5 14h6l-1 7 8-11h-6z',
  usba: 'M12 3v14M9 6l3-3 3 3M7 11v2l5 3 5-3v-3M12 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  hdmi: 'M3 5h18v11H3zM8 20h8M12 16v4',
  lamp: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z',
  ethernet: 'M5 9h14v8H5zM8 9V6h8v3M8 13v4M12 13v4M16 13v4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  pin: 'M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  timer: 'M10 2h4M12 14V9M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z',
  flame: 'M12 22c4 0 7-2.7 7-6.8 0-3.6-2.5-6.2-4.4-8.6-.4 2-1.4 3.2-2.6 3.8.2-3-1.2-5.9-4-8.4.3 3.7-3 6.2-3 10.6C5 19.3 8 22 12 22Z',
  chair: 'M7 3h10v9H7zM5 12h14M7 12v9M17 12v9',
  camera: 'M4 8h3l2-3h6l2 3h3v12H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  check: 'M5 12.5 10 17l9-10',
  cup: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2M12 3v2',
  quiet: 'M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6',
  cowork: 'M4 6h16v10H4zM2 19h20',
  window: 'M4 3h16v18H4zM12 3v18M4 12h16',
  group: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2 20a7 7 0 0 1 14 0M16 4a3.5 3.5 0 0 1 0 7M18 13.5a7 7 0 0 1 4 6.5',
  pods: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z',
  door: 'M5 21V4h10v17M15 6h4v15M11 12h.01M3 21h18',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z',
  back: 'M9 6h11a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-6-6zM12 10l4 4M16 10l-4 4',
  lock: 'M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  heart: 'M12 20s-7.5-4.6-9.2-9.3C1.6 7.4 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.6 3.4 4.4 6.7C19.5 15.4 12 20 12 20Z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  auto: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 3v18M12 7l5 5M12 12l6.5 6M12 3.5l8 8',
  one: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM10.5 9l2-1.5V16',
};

export function Icon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  const d = ICONS[name];
  if (!d) return null;
  return (
    <svg className={`icon ${className ?? ''}`} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Чекбокс с крупной зоной нажатия; ссылки внутри не переключают его */
export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className={`check ${checked ? 'on' : ''}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="check-box" aria-hidden="true"><Icon name="check" size={14} /></span>
      <span className="check-text">{children}</span>
    </label>
  );
}

/** Переключатель с «плывущей» подложкой: подложка переезжает и меняет ширину под выбранный пункт */
export function Segmented<K extends string>({ options, value, onChange, className = '' }: {
  options: readonly (readonly [K, ReactNode])[]; value: K; onChange: (k: K) => void; className?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = wrap.current?.querySelector<HTMLElement>(`[data-k="${value}"]`);
      if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure); // ширина меняется, когда догрузится шрифт или сменится язык
    return () => window.removeEventListener('resize', measure);
  }, [value, options]);
  return (
    <div ref={wrap} className={`segmented ${className}`} role="tablist">
      {pill && <span className="segmented-pill" style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} aria-hidden="true" />}
      {options.map(([k, label]) => (
        <button key={k} data-k={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => value !== k && onChange(k)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** Иконка удобства места (power, usbc…) */
export const FeatureIcon = ({ name }: { name: string }) => <Icon name={name} size={15} />;

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
};

// Анимированные цифры (@number-flow/react, как в marketing/pricing библиотеки): меняются «перекатом», а не скачком
const SUM_FMT = { useGrouping: true, maximumFractionDigits: 0 } as const;
/** Сумма в сумах: «23 000 сум» */
export const Money = ({ value }: { value: number }) => (
  <NumberFlow value={value} locales="ru-RU" format={SUM_FMT} suffix={` ${t('сум')}`} className="nf" />
);
/** Просто число, например свободные места */
export const Count = ({ value }: { value: number }) => <NumberFlow value={value} locales="ru-RU" className="nf" />;
/** Обратный отсчёт мм:сс (или ч:мм:сс) с перекатом цифр */
export function Clock({ ms }: { ms: number }) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = { minimumIntegerDigits: 2 } as const;
  return (
    <NumberFlowGroup>
      <span className="nf-clock">
        {h > 0 && <><NumberFlow value={h} trend={-1} className="nf" />:</>}
        <NumberFlow value={m} format={two} trend={-1} className="nf" />:
        <NumberFlow value={sec} format={two} trend={-1} digits={{ 1: { max: 5 } }} className="nf" />
      </span>
    </NumberFlowGroup>
  );
}

export const hhmm = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function Ring({ progress, size = 220, stroke = 12, children, tone = 'gold' }: {
  progress: number; size?: number; stroke?: number; children?: ReactNode; tone?: 'gold' | 'red' | 'green';
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2} cy={size / 2} r={r} className={`ring-bar ring-${tone}`} strokeWidth={stroke} fill="none"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-inner">{children}</div>
    </div>
  );
}

export function QR({ value, size = 180 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(value, { width: size * 2, margin: 1, color: { dark: '#1a1a1a', light: '#ffffff' } }).then(setSrc);
  }, [value, size]);
  return src ? <img src={src} width={size} height={size} alt="QR-код брони" className="qr" /> : <div style={{ width: size, height: size }} />;
}

export function ProductImg({ src, alt, w = 384 }: { src: string; alt: string; w?: number }) {
  const [failed, setFailed] = useState(false);
  // нет фото у позиции (≈20 штук в меню) — показываем аккуратную заглушку вместо пустого <img src="">
  if (!src) return <span className="img-ph" role="img" aria-label={alt}><Icon name="cup" size={28} /></span>;
  return (
    <img
      src={failed ? src : img(src, w)} alt={alt} loading="lazy" decoding="async"
      onError={() => !failed && setFailed(true)}
    />
  );
}

export function Stepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="stepper" onClick={(e) => e.stopPropagation()}>
      <button aria-label="Меньше" onClick={() => onChange(value - 1)}>−</button>
      <span>{value}</span>
      <button aria-label="Больше" onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export function BottomBar({ children }: { children: ReactNode }) {
  return <div className="bottom-bar"><div className="bottom-bar-inner">{children}</div></div>;
}

export function Spinner() {
  return <div className="spinner" aria-label="Загрузка" />;
}

export function Monogram({ name, color }: { name: string; color: [string, string] }) {
  const letters = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="monogram" style={{ background: `linear-gradient(135deg, ${color[0]}, ${color[1]})` }}>
      {letters}
    </div>
  );
}
