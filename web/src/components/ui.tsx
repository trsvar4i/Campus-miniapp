import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { img } from '../api';

export const FEATURE_ICONS: Record<string, string> = {
  power: '🔌', usbc: '⚡️', usba: '🔋', hdmi: '🖥', lamp: '💡', ethernet: '🌐',
};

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
