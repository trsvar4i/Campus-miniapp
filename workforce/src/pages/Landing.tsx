import { useMemo } from 'react'
import { ArrowRight, Sun, Moon } from 'lucide-react'
import { useStore, usePlan } from '../store'
import { CASE, MONTHS, fmtN, fmtUZS } from '../engine/case'
import { requiredByMonth, leveling, seasonalSimplified } from '../engine/analytics'
import { totalCost } from '../engine/plan'
import { Chart, useColors, baseOption, axis } from '../ui/kit'
import { BrandMark } from '../App'

const wrap = { maxWidth: 1120, margin: '0 auto', padding: '0 32px' }

export default function Landing() {
  const go = useStore((s) => s.go)
  const theme = useStore((s) => s.theme)
  const set = useStore((s) => s.set)
  const { plan: C } = usePlan('base')
  const { plan: B } = usePlan('seasonal')

  const costs: [string, number, string][] = [
    ['Держать 600 человек весь год', leveling().total, 'var(--muted)'],
    ['Сезонный найм — расчёт кейса', seasonalSimplified().total, 'var(--rose)'],
    ['Сезонный найм с учётом текучести', B ? totalCost(B) : 0, 'var(--crit)'],
    ['Shojinka — план оптимизатора', C ? totalCost(C) : 0, 'var(--accent)'],
  ]

  return (
    <div style={{ height: '100%', overflowY: 'auto' }}>
      <header style={{ borderBottom: '1px solid var(--line)' }}>
        <div className="row between" style={{ ...wrap, height: 60 }}>
          <div className="row" style={{ gap: 10 }}>
            <div className="brand-mark"><BrandMark /></div>
            <b>Workforce OS</b>
            <span className="faint small hide-m">для кейса SAFIA</span>
          </div>
          <div className="row">
            <button className="btn ghost" onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })} aria-label="Сменить тему">{theme === 'dark' ? <Sun /> : <Moon />}</button>
            <button className="btn primary" onClick={() => go('/app/overview')}>Открыть систему <ArrowRight /></button>
          </div>
        </div>
      </header>

      <section style={{ ...wrap, paddingTop: 56, paddingBottom: 40 }}>
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 5fr) minmax(0, 6fr)', gap: 48, alignItems: 'center' }}>
          <div>
            <h1 className="landing-h1" style={{ fontSize: 40, lineHeight: 1.15, margin: '0 0 16px', letterSpacing: '-0.02em' }}>Планирование сезонного штата для фабрики SAFIA</h1>
            <p className="muted" style={{ fontSize: 16, margin: '0 0 24px', maxWidth: 460 }}>
              Зимой фабрике не хватает 180 человек, летом 120 сидят без работы. Система считает, кого нанять, кого обучить и куда направить свободные часы — и сколько это стоит.
            </p>
            <div className="row wrap">
              <button className="btn primary" style={{ height: 40, padding: '0 18px' }} onClick={() => go('/app/overview')}>Открыть систему <ArrowRight /></button>
              <button className="btn" style={{ height: 40, padding: '0 18px' }} onClick={() => go('/app/case')}>Ответы на вопросы кейса</button>
            </div>
          </div>
          <div className="panel" style={{ padding: '18px 18px 8px' }}>
            <div className="row between" style={{ marginBottom: 4 }}>
              <b className="small">Сколько людей нужно по месяцам</b>
              <span className="tiny faint">данные кейса</span>
            </div>
            <DemandChart />
          </div>
        </div>
      </section>

      <section style={{ ...wrap, paddingBottom: 48 }}>
        <div className="kpis">
          {[
            ['180', 'человек не хватает в декабре'],
            ['120', 'человек без работы летом'],
            ['60%', 'сезонных уходят за 3 месяца'],
            ['12%', 'сотрудников умеют 2+ операции'],
          ].map(([v, t]) => (
            <div key={t} className="kpi">
              <div className="k-val" style={{ fontSize: 30, marginTop: 0 }}>{v}</div>
              <div className="k-sub" style={{ fontSize: 13, color: 'var(--text-2)' }}>{t}</div>
            </div>
          ))}
        </div>
      </section>

      <section style={{ background: 'var(--surface)', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}>
        <div style={{ ...wrap, paddingTop: 48, paddingBottom: 48 }}>
          <div className="grid g2" style={{ gap: 48 }}>
            <div>
              <h2 style={{ fontSize: 22, margin: '0 0 16px' }}>Что делает система</h2>
              <div className="stack" style={{ gap: 16 }}>
                {[
                  ['Показывает навыки', 'Матрица 420 сотрудников по 19 операциям: кто что умеет, где не хватает людей и наставников.'],
                  ['Считает план на год', 'Оптимизатор подбирает самый дешёвый способ закрыть спрос: резерв, сезонные, сверхурочные, обучение.'],
                  ['Строит расписание', 'Недельный график смен с проверкой допусков, отдыха и лимита часов.'],
                  ['Планирует обучение', 'Кого и чему учить летом, чтобы к пику хватило людей на сложных операциях.'],
                ].map(([t, d]) => (
                  <div key={t}>
                    <div style={{ fontWeight: 650 }}>{t}</div>
                    <div className="muted small">{d}</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h2 style={{ fontSize: 22, margin: '0 0 16px' }}>Затраты на персонал за год</h2>
              <div className="stack" style={{ gap: 14 }}>
                {costs.map(([n, v, col]) => (
                  <div key={n}>
                    <div className="row between small" style={{ marginBottom: 6 }}><span>{n}</span><b className="num">{v ? `${fmtUZS(v)} UZS` : '…'}</b></div>
                    <div className="bar" style={{ height: 8 }}><i style={{ width: `${(v / 34e9) * 100}%`, background: col }} /></div>
                  </div>
                ))}
              </div>
              {B && C && (
                <p className="muted small" style={{ marginTop: 18 }}>
                  Shojinka дешевле сезонного найма на {fmtUZS(totalCost(B) - totalCost(C))} UZS в год и требует {C.totals.hires} наймов вместо {B.totals.hires}.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <footer style={{ ...wrap, paddingTop: 24, paddingBottom: 40 }} className="row between wrap small faint">
        <span>Учебный проект для кейса SAFIA Shojinka (Vericase). Не является системой SAFIA; сотрудники вымышленные.</span>
        <span className="row" style={{ gap: 16 }}>
          <a href="#/app/case/method">Методология</a>
          <a href="#/app/case/roadmap">План внедрения</a>
        </span>
      </footer>
    </div>
  )
}

function DemandChart() {
  const c = useColors()
  const req = requiredByMonth()
  const option = useMemo(() => ({
    ...baseOption(c),
    legend: { show: false },
    grid: { left: 4, right: 8, top: 12, bottom: 4, containLabel: true },
    tooltip: { ...baseOption(c).tooltip, trigger: 'axis', valueFormatter: (v: unknown) => `${fmtN(Number(v))} FTE` },
    xAxis: { type: 'category', data: MONTHS, ...axis(c) },
    yAxis: { type: 'value', ...axis(c), min: 200, max: 650 },
    series: [
      { name: 'Нужно людей', type: 'bar', data: req.map((x) => ({ value: +x.toFixed(0), itemStyle: { color: x > CASE.permanent ? c.crit : x < CASE.permanent - 1 ? c.train : c.neutral, borderRadius: [3, 3, 0, 0] } })), barWidth: '58%' },
      { name: 'Постоянный штат 420', type: 'line', data: MONTHS.map(() => 420), symbol: 'none', lineStyle: { color: c.text, type: 'dashed', width: 1.5 }, itemStyle: { color: c.text } },
    ],
  }), [c, req])
  return (
    <>
      <Chart option={option as never} height={260} />
      <div className="legend" style={{ padding: '0 0 8px' }}>
        <span><i style={{ background: 'var(--crit)' }} />людей не хватает</span>
        <span><i style={{ background: 'var(--train)' }} />люди без работы</span>
      </div>
    </>
  )
}
