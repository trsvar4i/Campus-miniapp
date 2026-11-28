import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, X, Play } from 'lucide-react'
import { useStore, usePlan } from '../store'
import { CASE, DEPTS, MONTHS, PEAK_SPLIT, fmtN, fmtPct, fmtUZS } from '../engine/case'
import { requiredByMonth, leveling, seasonalSimplified, mobilityFlows, summerShowcaseMonth } from '../engine/analytics'
import { isMultiSkilled, skillCoverage } from '../engine/synthetic'
import { solvePlan, totalCost, LEVERS_ALL, type PlanResult } from '../engine/plan'
import { Chart, useColors, baseOption, axis, Slider, SolverStatus } from '../ui/kit'

const TITLES = ['Парадокс штата', 'Workforce Genome', 'Декабрьский кризис', 'Оптимизация', 'Летняя трансформация', 'Экономика', 'Стресс-тест', 'Экосистема']

export default function Present() {
  const go = useStore((s) => s.go)
  const [i, setI] = useState(0)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input')) return
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') setI((x) => Math.min(TITLES.length - 1, x + 1))
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') setI((x) => Math.max(0, x - 1))
      if (e.key === 'Escape') go('/app/overview')
      if (/^[1-8]$/.test(e.key)) setI(+e.key - 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [go])
  const Scene = [S1, S2, S3, S4, S5, S6, S7, S8][i]
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <div className="row between" style={{ padding: '14px 28px', borderBottom: '1px solid var(--line)' }}>
        <div className="row" style={{ gap: 18 }}>
          <b style={{ letterSpacing: '0.06em', fontSize: 12 }}>SAFIA WORKFORCE OS</b>
          <div className="row" style={{ gap: 4 }}>
            {TITLES.map((t, k) => <button key={t} onClick={() => setI(k)} title={t} style={{ width: k === i ? 28 : 10, height: 4, border: 0, borderRadius: 2, background: k <= i ? 'var(--accent)' : 'var(--line-strong)', cursor: 'pointer', transition: 'width .3s' }} />)}
          </div>
          <span className="muted small">{i + 1} / {TITLES.length} · {TITLES[i]}</span>
        </div>
        <div className="row">
          <span className="faint small hide-m">← → листать · 1–8 сцена · Esc выход</span>
          <button className="btn ghost" onClick={() => setI(Math.max(0, i - 1))} aria-label="Назад"><ChevronLeft /></button>
          <button className="btn ghost" onClick={() => setI(Math.min(TITLES.length - 1, i + 1))} aria-label="Вперёд"><ChevronRight /></button>
          <button className="btn ghost" onClick={() => go('/app/overview')} aria-label="Выход"><X /></button>
        </div>
      </div>
      <div key={i} className="fade-in" style={{ flex: 1, overflow: 'auto', padding: '4vh 5vw', display: 'flex', flexDirection: 'column' }}><Scene /></div>
    </div>
  )
}

function H({ eyebrow, children, sub }: { eyebrow: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div style={{ marginBottom: '3.5vh' }}>
      <div className="upper" style={{ color: 'var(--accent)', fontSize: 13 }}>{eyebrow}</div>
      <h1 className="serif" style={{ fontSize: 'clamp(34px, 4vw, 64px)', fontWeight: 400, margin: '10px 0 8px', lineHeight: 1.05, letterSpacing: '-0.02em', maxWidth: 1300 }}>{children}</h1>
      {sub && <div className="muted" style={{ fontSize: 'clamp(15px, 1.3vw, 20px)', maxWidth: 1100 }}>{sub}</div>}
    </div>
  )
}
function Big({ v, u, t, tone }: { v: ReactNode; u?: string; t: ReactNode; tone?: string }) {
  return (
    <div style={{ borderTop: '1px solid var(--line-strong)', paddingTop: 16 }}>
      <div className="num" style={{ fontSize: 'clamp(48px, 6vw, 104px)', fontWeight: 300, lineHeight: 1, letterSpacing: '-0.04em', color: tone }}>{v}<span style={{ fontSize: '0.3em', color: 'var(--text-3)', marginLeft: 6 }}>{u}</span></div>
      <div className="muted" style={{ fontSize: 'clamp(14px, 1.2vw, 18px)', marginTop: 10 }}>{t}</div>
    </div>
  )
}

function S1() {
  const c = useColors()
  const req = requiredByMonth()
  const option = useMemo(() => ({
    ...baseOption(c), grid: { left: 8, right: 8, top: 20, bottom: 4, containLabel: true },
    xAxis: { type: 'category', data: MONTHS, ...axis(c), axisLabel: { color: c.text2, fontSize: 14 } },
    yAxis: { type: 'value', ...axis(c), min: 200, axisLabel: { color: c.text3, fontSize: 13 } },
    series: [
      { type: 'bar', data: req.map((x) => ({ value: Math.round(x), itemStyle: { color: x > 420 ? c.crit : x < 420 ? c.train : c.gold } })), barWidth: '62%', label: { show: true, position: 'top', color: c.text2, fontSize: 13 } },
      { type: 'line', data: MONTHS.map(() => 420), symbol: 'none', lineStyle: { color: c.text, type: 'dashed', width: 2 }, markPoint: { data: [] } },
    ],
  }), [c, req])
  return (
    <>
      <H eyebrow="Сцена 1 · Парадокс" sub="Красный — людей не хватает, синий — люди без работы. Один и тот же штат.">Один штат — и дефицит, и простой.</H>
      <div className="grid g3" style={{ gap: '3vw', marginBottom: '3vh' }}>
        <Big v="420" u="чел." t="постоянный штат" />
        <Big v="600" u="FTE" t="нужно в декабре" tone="var(--crit)" />
        <Big v="300" u="FTE" t="нужно летом" tone="var(--train)" />
      </div>
      <Chart option={option as never} height={300} />
    </>
  )
}

function S2() {
  const emps = useStore((s) => s.employees)
  const multi = emps.filter(isMultiSkilled).length
  const cov = skillCoverage(emps, PEAK_SPLIT).filter((x) => x.op.tier === 'skilled').sort((a, b) => a.coverage - b.coverage)
  return (
    <>
      <H eyebrow="Сцена 2 · Workforce Genome" sub="Сезонные могут закрыть упаковку и подготовку. Декор, выпечку, горячий цех — нет.">Узкое место — не люди, а навыки.</H>
      <div className="grid" style={{ gridTemplateColumns: '1fr 2fr', gap: '4vw' }}>
        <Big v={fmtPct(multi / emps.length)} t={`многопрофильных: ${multi} из ${emps.length}`} />
        <div className="stack" style={{ gap: 14 }}>
          {cov.slice(0, 7).map((x) => (
            <div key={x.op.id}>
              <div className="row between" style={{ fontSize: 18 }}><span>{x.op.name}</span><span className="num">{x.qualified} / {Math.round(x.required)}</span></div>
              <div className="bar" style={{ height: 10 }}><i style={{ width: `${Math.min(100, x.coverage * 100)}%`, background: x.coverage < 0.75 ? 'var(--crit)' : 'var(--warn)' }} /></div>
            </div>
          ))}
          <div className="faint">Квалифицированные постоянные против пиковой потребности · синтетические данные</div>
        </div>
      </div>
    </>
  )
}

function S3() {
  const { plan: B } = usePlan('seasonal')
  return (
    <>
      <H eyebrow="Сцена 3 · Декабрь" sub="В декабре оба цеха на 100% — перевод между ними ничего не даёт.">180 FTE разрыва. И текучесть, о которой молчит таблица.</H>
      <div className="grid g3" style={{ gap: '3vw' }}>
        <Big v="180" u="FTE" t="разрыв в пик (кейс)" tone="var(--crit)" />
        <Big v={B ? B.totals.hires : '…'} u="наймов" t="в год при текучести 60% за 3 мес." />
        <Big v={B ? fmtUZS(B.costs.defects) : '…'} t="потери от брака новичков, UZS · 4,5% против 1,5%" />
      </div>
    </>
  )
}

function S4() {
  const { plan: cached } = usePlan('base')
  const { plan: B } = usePlan('seasonal')
  const a = useStore((s) => s.a)
  const emps = useStore((s) => s.employees)
  const [live, setLive] = useState<PlanResult | null>(null)
  const [busy, setBusy] = useState(false)
  const p = live ?? cached
  return (
    <>
      <H eyebrow="Сцена 4 · Оптимизация" sub={<>Смешанно-целочисленная модель: {p?.size.vars ?? '…'} переменных, решатель HiGHS прямо в браузере.</>}>Решатель, а не правило из таблицы.</H>
      <div className="row" style={{ marginBottom: '3vh', gap: 14 }}>
        <button className="btn primary" style={{ height: 44, fontSize: 15, padding: '0 20px' }} disabled={busy} onClick={async () => { setBusy(true); setLive(await solvePlan({ demandIndex: [...CASE.demandIndex], a, levers: LEVERS_ALL, employees: emps })); setBusy(false) }}><Play /> {busy ? 'Решаю…' : 'Запустить решатель вживую'}</button>
        {p && <SolverStatus status={p.status} ms={p.ms} valid={p.valid} />}
        {p && !live && <span className="badge">результат кэширован при открытии — решён HiGHS</span>}
      </div>
      {p && B && (
        <div className="grid g4" style={{ gap: '3vw' }}>
          <Big v={`${B.totals.hires}→${p.totals.hires}`} t="новых наймов в год" tone="var(--ok)" />
          <Big v={p.totals.reservePool} u="чел." t="гибкий резерв возвращающихся" />
          <Big v={p.totals.trained} t="квалификаций летом" />
          <Big v={fmtUZS(totalCost(B) - totalCost(p))} t="экономия против сезонного найма, UZS" tone="var(--accent)" />
        </div>
      )}
    </>
  )
}

function S5() {
  const { plan } = usePlan('base')
  const a = useStore((s) => s.a)
  const c = useColors()
  const option = useMemo(() => {
    if (!plan?.ok) return null
    const f = mobilityFlows(plan, summerShowcaseMonth(plan), a)
    const nodes = [...new Set(f.flows.flatMap((x) => [x.source, x.target]))].map((n) => ({ name: n }))
    return { ...baseOption(c), color: [c.goldDeep, c.cream, c.gold, c.train, c.ok, c.muted, c.rose], series: [{ type: 'sankey', left: 0, right: 290, nodeWidth: 14, nodeGap: 18, data: nodes, links: f.flows.map((x) => ({ ...x, value: +x.value.toFixed(1) })), lineStyle: { color: 'gradient', opacity: 0.4, curveness: 0.5 }, label: { color: c.text, fontSize: 15, formatter: (p: { name: string; value: number }) => `${p.name}  ${fmtN(p.value)}` } }] }
  }, [plan, a, c])
  return (
    <>
      <H eyebrow={`Сцена 5 · ${plan?.ok ? ['', '', '', '', '', 'Июнь', 'Июль', 'Август'][summerShowcaseMonth(plan)] : 'Лето'}`} sub="Каждый человеко-час учтён: сумма слева равна сумме справа.">Летние часы — в квалификации к пику.</H>
      {option && <Chart option={option as never} height={460} />}
    </>
  )
}

function S6() {
  const { plan: C } = usePlan('base')
  const { plan: B } = usePlan('seasonal')
  const rows: [string, number, string][] = [
    ['A · Выравнивание до 600', leveling().total, 'var(--muted)'],
    ['B · Сезонный найм, как в кейсе', seasonalSimplified().total, 'var(--rose)'],
    ['B · Сезонный найм с текучестью', B ? totalCost(B) : 0, 'var(--crit)'],
    ['C · Shojinka', C ? totalCost(C) : 0, 'var(--accent)'],
  ]
  return (
    <>
      <H eyebrow="Сцена 6 · Экономика" sub="ФОТ 420 × 4,5 млн × 12 = 22,68 млрд — одинаковый во всех вариантах с постоянным штатом 420.">Годовые затраты на персонал.</H>
      <div className="stack" style={{ gap: 26, maxWidth: 1300 }}>
        {rows.map(([n, v, col]) => (
          <div key={n}>
            <div className="row between" style={{ fontSize: 'clamp(16px, 1.5vw, 24px)' }}><span>{n}</span><b className="num">{v ? `${fmtUZS(v, 2)} UZS` : '…'}</b></div>
            <div className="bar" style={{ height: 14, marginTop: 8 }}><i style={{ width: `${((v - 20e9) / 14e9) * 100}%`, background: col }} /></div>
          </div>
        ))}
        <div className="faint">Шкала начинается с 20 млрд. Брак и адаптация оценены по допущениям — см. «Методология».</div>
      </div>
    </>
  )
}

function S7() {
  const a = useStore((s) => s.a)
  const emps = useStore((s) => s.employees)
  const [shock, setShock] = useState(20)
  const [loss, setLoss] = useState(10)
  const [p, setP] = useState<PlanResult | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    setP(await solvePlan({ demandIndex: CASE.demandIndex.map((x) => x * (1 + shock / 100)), a, levers: LEVERS_ALL, employees: emps, skillLoss: { conf: loss } }))
    setBusy(false)
  }
  return (
    <>
      <H eyebrow="Сцена 7 · Стресс-тест жюри" sub="Измените спрос и уберите квалифицированных — модель пересчитает план честно, включая невыполненный спрос.">Ваш сценарий.</H>
      <div className="grid g3" style={{ gap: '3vw', alignItems: 'end', marginBottom: '4vh' }}>
        <Slider label={<span style={{ fontSize: 16 }}>Спрос, весь год</span>} value={shock} min={-20} max={40} onChange={setShock} fmt={(v) => `${v > 0 ? '+' : ''}${v}%`} />
        <Slider label={<span style={{ fontSize: 16 }}>Минус квалифицированных (конд.)</span>} value={loss} min={0} max={40} onChange={setLoss} />
        <button className="btn primary" style={{ height: 44, fontSize: 15 }} onClick={run} disabled={busy}><Play /> {busy ? 'Решаю…' : 'Пересчитать'}</button>
      </div>
      {p && (
        <div className="grid g4" style={{ gap: '3vw' }}>
          <Big v={fmtPct(p.totals.fulfillment, 1)} t="выполнение спроса" tone={p.totals.fulfillment < 0.99 ? 'var(--crit)' : 'var(--ok)'} />
          <Big v={p.totals.peakSeasonal} t="пик сезонных и резерва" />
          <Big v={fmtN(p.totals.overtimeFTEMonths)} u="FTE-мес" t="сверхурочных" />
          <Big v={fmtUZS(totalCost(p))} t={<>затраты, UZS · <SolverStatus status={p.status} valid={p.valid} /></>} />
        </div>
      )}
    </>
  )
}

function S8() {
  const go = useStore((s) => s.go)
  return (
    <>
      <H eyebrow="Сцена 8 · Экосистема" sub="Один движок — три интерфейса. Веб готов; Telegram-бот и Mini App используют тот же расчёт и ту же модель прав.">Руководитель, начальник цеха, сотрудник.</H>
      <div className="grid g3" style={{ gap: '3vw' }}>
        {[
          ['Руководитель', 'Экономика, сценарии, утверждение планов', '/app/overview', 'готово'],
          ['Начальник цеха', 'Расписание, валидация, обучение, переводы', '/app/schedule', 'готово'],
          ['Сотрудник', 'Мои смены, паспорт навыков, задачи, отгулы', '/app/me', 'веб готов · Mini App — следующий этап'],
        ].map(([t, d, r, s]) => (
          <button key={t} className="panel" onClick={() => go(r)} style={{ padding: 28, textAlign: 'left', cursor: 'pointer' }}>
            <div className="serif" style={{ fontSize: 30 }}>{t}</div>
            <div className="muted" style={{ fontSize: 17, margin: '10px 0 18px' }}>{d}</div>
            <span className="badge">{s}</span>
          </button>
        ))}
      </div>
      <div className="serif" style={{ fontSize: 'clamp(24px, 2.4vw, 40px)', marginTop: '6vh', color: 'var(--accent)' }}>Нужные люди. Нужные навыки. В нужный момент.</div>
      <div className="muted" style={{ marginTop: 10 }}>{DEPTS.length} цеха · {CASE.permanent} сотрудников · 19 операций · 3 оптимизационные модели</div>
    </>
  )
}
