import React, { useEffect, useRef, type ReactNode } from 'react'
import * as echarts from 'echarts'
import { PROVENANCE_LABEL, type Provenance } from '../engine/case'
import { STATUS_RU } from '../engine/lp'
import { useStore } from '../store'

export function Page({ title, lead, actions, children }: { eyebrow?: string; title: string; lead?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
        </div>
        {actions && <div className="row wrap">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

const SOURCE: Record<Provenance, string> = {
  official: 'Источник: данные кейса SAFIA',
  assumption: 'Источник: допущения модели (меняются в «Методологии»)',
  synthetic: 'Источник: синтетические сотрудники',
  target: 'Источник: целевые значения, требуют замера',
  simulated: 'Источник: расчёт модели',
  measured: 'Источник: замеры',
}

export function Panel({ title, right, children, className = '', pad = true, prov, style }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean; prov?: Provenance; style?: React.CSSProperties }) {
  return (
    <section className={`panel ${className}`} style={style}>
      {(title || right) && (
        <div className="panel-h">
          <h3>{title}</h3>
          {right && <div className="row wrap">{right}</div>}
        </div>
      )}
      <div className={pad ? 'panel-b' : ''}>{children}</div>
      {prov && <div className="panel-src" style={pad ? undefined : { paddingTop: 10 }}>{SOURCE[prov]}</div>}
    </section>
  )
}

export function Prov({ p }: { p: Provenance }) {
  return (
    <span className={`badge prov-${p}`}>
      <i />
      {PROVENANCE_LABEL[p]}
    </span>
  )
}

export function Kpi({ label, value, unit, sub, prov, tone }: { label: ReactNode; value: ReactNode; unit?: string; sub?: ReactNode; prov?: Provenance; tone?: 'up' | 'down' }) {
  return (
    <div className="kpi" title={prov ? PROVENANCE_LABEL[prov] : undefined}>
      <div className="k-label">{label}</div>
      <div className={`k-val ${tone ?? ''}`}>
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {sub && <div className="k-sub">{sub}</div>}
    </div>
  )
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; l: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={String(o.v)} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)} role="tab" aria-selected={o.v === value}>
          {o.l}
        </button>
      ))}
    </div>
  )
}

export function Slider({ label, value, min, max, step = 1, onChange, fmt }: { label: ReactNode; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="field">
      <div className="row between small">
        <span className="muted">{label}</span>
        <span>{fmt ? fmt(value) : value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </label>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="tr" />
      <span>{label}</span>
    </label>
  )
}

export function SolverStatus({ status, ms, size, valid }: { status: string; ms?: number; size?: { vars: number; ints: number; rows: number }; valid?: boolean }) {
  const color = status === 'Optimal' ? 'var(--ok)' : status === 'Time limit reached' ? 'var(--warn)' : 'var(--crit)'
  return (
    <span className="row small wrap" style={{ gap: 10 }}>
      <span className="status">
        <i style={{ background: color }} />
        {status === 'Optimal' ? 'Решено оптимально' : STATUS_RU[status] ?? status}
      </span>
      {ms !== undefined && <span className="faint num" title={size ? `${size.vars} переменных, ${size.ints} целочисленных, ${size.rows} ограничений` : undefined}>{(ms / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} с</span>}
      {valid !== undefined && (
        <span className={`badge ${valid ? 'tag-ok' : 'tag-crit'}`}>{valid ? 'Проверки пройдены' : 'Результат недействителен'}</span>
      )}
    </span>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="row muted small" style={{ padding: 24, justifyContent: 'center' }}>
      <div className="spin" />
      {label ?? 'Решатель HiGHS считает…'}
    </div>
  )
}

// ---------------- charts ----------------

export function useColors() {
  const theme = useStore((s) => s.theme)
  const dark = theme === 'dark'
  return {
    dark,
    text: dark ? '#f3ede3' : '#30251f',
    text2: dark ? '#b0a69b' : '#6a5c52',
    text3: dark ? '#80766c' : '#988b80',
    line: dark ? '#2e2823' : '#ebe4d7',
    surface: dark ? '#1b1815' : '#ffffff',
    surface2: dark ? '#24201c' : '#f5f0e6',
    neutral: dark ? '#3f3934' : '#d9d3c9',
    gold: '#cdaa69',
    goldDeep: '#b89556',
    cream: dark ? '#e9dcc4' : '#5b4a3d',
    rose: '#e8c1c7',
    ok: '#52866b',
    train: '#6486a0',
    warn: '#d4a04e',
    crit: '#c65f59',
    muted: '#918a83',
  }
}
export type Colors = ReturnType<typeof useColors>

export function baseOption(c: Colors): echarts.EChartsOption {
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: 'Manrope Variable, Inter, sans-serif', color: c.text2, fontSize: 12 },
    grid: { left: 4, right: 12, top: 16, bottom: 44, containLabel: true },
    tooltip: {
      backgroundColor: c.surface,
      borderColor: c.line,
      padding: [8, 10],
      textStyle: { color: c.text, fontSize: 12.5 },
      extraCssText: 'box-shadow: 0 8px 24px rgba(0,0,0,.18); border-radius: 8px;',
    },
    legend: { bottom: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, itemGap: 16, textStyle: { color: c.text2, fontSize: 12 } },
  }
}
export function axis(c: Colors, extra: Record<string, unknown> = {}) {
  return {
    axisLine: { lineStyle: { color: c.line } },
    axisTick: { show: false },
    axisLabel: { color: c.text3, fontSize: 11 },
    splitLine: { lineStyle: { color: c.line, type: 'dashed' as const } },
    nameTextStyle: { color: c.text3, fontSize: 11 },
    ...extra,
  }
}

export function Chart({ option, height = 300, onClick }: { option: echarts.EChartsOption; height?: number; onClick?: (p: unknown) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const inst = useRef<echarts.ECharts | null>(null)
  useEffect(() => {
    if (!ref.current) return
    const chart = echarts.init(ref.current, undefined, { renderer: 'canvas' })
    inst.current = chart
    const ro = new ResizeObserver(() => chart.resize())
    ro.observe(ref.current)
    return () => {
      ro.disconnect()
      chart.dispose()
    }
  }, [])
  useEffect(() => {
    inst.current?.setOption(option, true)
  }, [option])
  useEffect(() => {
    const chart = inst.current
    if (!chart || !onClick) return
    chart.on('click', onClick)
    return () => {
      chart.off('click', onClick)
    }
  }, [onClick])
  return <div ref={ref} style={{ height, width: '100%' }} />
}

export const tipNum = (v: unknown, d = 0) => (typeof v === 'number' ? v.toLocaleString('ru-RU', { maximumFractionDigits: d }) : String(v))
