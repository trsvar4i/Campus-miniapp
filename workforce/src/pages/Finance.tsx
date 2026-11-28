import { useMemo, useState } from 'react'
import { usePlan, useStore } from '../store'
import { CASE, DEPTS, MONTHS, fmtN, fmtUZS } from '../engine/case'
import { leveling, seasonalSimplified, turnoverHidden } from '../engine/analytics'
import { totalCost, COST_NAME, type PlanResult, type CostKey } from '../engine/plan'
import { Page, Panel, Kpi, Chart, useColors, baseOption, axis, Spinner, Slider } from '../ui/kit'

export default function Finance() {
  const { plan: C } = usePlan('base')
  const { plan: B } = usePlan('seasonal')
  const A = leveling()
  const S = seasonalSimplified()
  const hidden = turnoverHidden()
  const c = useColors()
  const a = useStore((s) => s.a)
  const [impl, setImpl] = useState(450)
  const [kaizenProg, setKaizenProg] = useState(150)

  const waterfall = useMemo(() => {
    if (!B || !C) return null
    const keys = Object.keys(B.costs) as CostKey[]
    const steps = keys.map((k) => ({ n: COST_NAME[k], v: (C.costs[k] - B.costs[k]) / 1e9 })).filter((s) => Math.abs(s.v) > 0.001)
    const start = totalCost(B) / 1e9
    let run = start
    const base: number[] = [0], val: { value: number; itemStyle: { color: string } }[] = [{ value: +start.toFixed(3), itemStyle: { color: c.rose } }]
    for (const s of steps) {
      const next = run + s.v
      base.push(+Math.min(run, next).toFixed(3))
      val.push({ value: +Math.abs(s.v).toFixed(3), itemStyle: { color: s.v < 0 ? c.ok : c.crit } })
      run = next
    }
    base.push(0)
    val.push({ value: +run.toFixed(3), itemStyle: { color: c.gold } })
    const names = ['Сезонный найм', ...steps.map((s) => s.n), 'Shojinka']
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis', formatter: (p: { dataIndex: number }[]) => { const i = p[0].dataIndex; return i === 0 || i === names.length - 1 ? `${names[i]}: <b>${fmtN(val[i].value, 2)} млрд</b>` : `${names[i]}: <b>${steps[i - 1].v > 0 ? '+' : '−'}${fmtN(Math.abs(steps[i - 1].v), 3)} млрд</b>` } },
      grid: { left: 8, right: 12, top: 16, bottom: 4, containLabel: true },
      xAxis: { type: 'category', data: names, ...axis(c), axisLabel: { color: c.text3, fontSize: 10, interval: 0, width: 82, overflow: 'break' } },
      yAxis: { type: 'value', scale: true, min: Math.floor(run - 1), ...axis(c), name: 'млрд UZS' },
      series: [
        { type: 'bar', stack: 'w', data: base, itemStyle: { color: 'transparent' }, silent: true },
        { type: 'bar', stack: 'w', data: val, barWidth: '56%', label: { show: true, position: 'top', color: c.text2, fontSize: 10, formatter: (p: { value: number }) => fmtN(p.value, 2) } },
      ],
    }
  }, [B, C, c])

  const monthly = useMemo(() => {
    if (!B || !C) return null
    const pay = (p: PlanResult) => MONTHS.map((_, m) => +((CASE.permanent + DEPTS.reduce((s, d) => s + p.months[m].dept[d].recruits + p.months[m].dept[d].reserve, 0)) * CASE.salary / 1e9).toFixed(3))
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis', valueFormatter: (v: unknown) => `${fmtN(Number(v), 2)} млрд UZS` },
      xAxis: { type: 'category', data: MONTHS, ...axis(c) },
      yAxis: { type: 'value', ...axis(c), name: 'млрд UZS', scale: true },
      series: [
        { name: '600 человек весь год', type: 'line', data: MONTHS.map(() => +(600 * CASE.salary / 1e9).toFixed(3)), symbol: 'none', lineStyle: { color: c.muted, type: 'dashed' }, itemStyle: { color: c.muted } },
        { name: 'Сезонный найм', type: 'line', data: pay(B), symbol: 'circle', symbolSize: 5, lineStyle: { color: c.rose, width: 2 }, itemStyle: { color: c.rose } },
        { name: 'Shojinka', type: 'line', data: pay(C), symbol: 'circle', symbolSize: 5, lineStyle: { color: c.gold, width: 2.5 }, itemStyle: { color: c.gold }, areaStyle: { color: c.gold, opacity: 0.08 } },
      ],
    }
  }, [B, C, c])

  const benefit = B && C ? totalCost(B) - totalCost(C) : 0
  const implCost = (impl + kaizenProg) * 1e6
  const roi = implCost ? (benefit - implCost) / implCost : 0
  const payback = benefit > 0 ? implCost / (benefit / 12) : null

  return (
    <Page title="Три стратегии" lead="Годовые затраты: держать 600 человек круглый год, нанимать сезонных или Shojinka.">
      <div className="kpis" style={{ marginBottom: 16 }}>
        <Kpi label="Держать 600 человек весь год" value={fmtUZS(A.total)} unit="UZS" sub="летом половина без работы" prov="official" />
        <Kpi label="Сезонный найм, расчёт кейса" value={fmtUZS(S.total)} unit="UZS" sub="180 человек на 6 месяцев" prov="official" />
        <Kpi label="Сезонный найм с текучестью" value={B ? fmtUZS(totalCost(B)) : '…'} unit="UZS" sub={B ? `${B.totals.hires} наймов с учётом текучести` : ''} prov="simulated" />
        <Kpi label="Shojinka" value={C ? fmtUZS(totalCost(C)) : '…'} unit="UZS" sub={C && B ? <span className="up">−{fmtUZS(totalCost(B) - totalCost(C))} к B помесячно</span> : ''} prov="simulated" />
      </div>

      <Panel title="Как посчитано" pad={false}>
        <table className="tbl">
          <thead><tr><th>Статья</th><th>Формула</th><th className="r">Сумма, UZS</th></tr></thead>
          <tbody>
            <tr><td>ФОТ постоянного штата</td><td className="muted num">420 × 4 500 000 × 12</td><td className="r">{fmtN(CASE.permanent * CASE.salary * 12)}</td></tr>
            <tr><td>ФОТ при выравнивании до 600</td><td className="muted num">600 × 4 500 000 × 12</td><td className="r">{fmtN(A.payroll)}</td></tr>
            <tr><td>Найм и онбординг 180</td><td className="muted num">180 × (600 000 + 2 500 000)</td><td className="r">{fmtN(A.hiring)}</td></tr>
            <tr><td>Простой летом, штат 420 </td><td className="muted num">120 × 4 500 000 × 5</td><td className="r">{fmtN(S.representativeIdle)}</td></tr>
            <tr><td>Простой летом, штат 600 </td><td className="muted num">300 × 4 500 000 × 5</td><td className="r">{fmtN(A.representativeIdle)}</td></tr>
            <tr><td>Простой при 600 по месяцам</td><td className="muted num">Σ max(0, 600 − потребность) × 4,5 млн = {fmtN(A.idleFTEMonths)} FTE-мес</td><td className="r">{fmtN(A.idleCost)}</td></tr>
            <tr><td>Сезонный ФОТ (упрощённо)</td><td className="muted num">180 × 4 500 000 × 6</td><td className="r">{fmtN(S.seasonal)}</td></tr>
            <tr className="total"><td>Итого B упрощённо</td><td className="muted num">22,68 + 4,86 + 0,558 млрд</td><td className="r">{fmtN(S.total)}</td></tr>
            <tr><td>Скрыто: замена ушедших сезонных</td><td className="muted num">180 × {(hidden.monthlyRate * 100).toFixed(1)}%/мес × 5 мес = {fmtN(hidden.replacements)} наймов × 3,1 млн</td><td className="r">{fmtN(hidden.cost)}</td></tr>
            <tr><td>Скрыто: адаптация (3 нед. до нормы)</td><td className="muted num">{fmtN(180 + hidden.replacements)} новичков × 0,35 FTE-мес × 4,5 млн</td><td className="r">{fmtN(hidden.rampLoss)}</td></tr>
          </tbody>
        </table>
        <div className="small muted" style={{ padding: '12px 18px 16px', borderTop: '1px solid var(--line)' }}>
          В расчёт кейса (28,1 млрд) не входят: замена ушедших сезонных (60% за 3 месяца), 3 недели адаптации каждого новичка и брак новичков. С ними сезонный найм стоит {B ? fmtUZS(totalCost(B)) : '…'} UZS.
        </div>
      </Panel>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Panel title="Откуда экономия Shojinka, млрд UZS" prov="simulated">{waterfall ? <Chart option={waterfall as never} height={320} /> : <Spinner />}</Panel>
        <Panel title="Фонд оплаты труда по месяцам, млрд UZS" prov="simulated">{monthly ? <Chart option={monthly as never} height={320} /> : <Spinner />}</Panel>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Panel title="Окупаемость внедрения">
          <div className="stack" style={{ gap: 14 }}>
            <Slider label="Внедрение системы и данных, млн UZS" value={impl} min={100} max={1500} step={25} onChange={setImpl} />
            <Slider label="Программа кайдзен (хронометраж, балансировка), млн UZS" value={kaizenProg} min={0} max={600} step={25} onChange={setKaizenProg} />
          </div>
          <div style={{ height: 14 }} />
          <div className="kpis k3 flat">
            <Kpi label="Экономия в год" value={fmtUZS(benefit)} prov="simulated" />
            <Kpi label="Возврат за первый год" value={`${fmtN(roi * 100)}%`} prov="simulated" />
            <Kpi label="Окупаемость" value={payback ? fmtN(payback, 1) : '—'} unit="мес." prov="simulated" />
          </div>
          <div className="small faint" style={{ marginTop: 8 }}>Высвобожденные часы не считаются деньгами, пока не дают измеримой выгоды. Выгода включает оценку брака по допущению {fmtUZS(a.outputValuePerFTE)} UZS выпуска на FTE-месяц.</div>
        </Panel>
        <Panel title="Три стратегии рядом">
          <table className="tbl">
            <thead><tr><th /><th className="r">A</th><th className="r">B</th><th className="r">C</th></tr></thead>
            <tbody>
              <tr><td>Постоянный штат</td><td className="r">600</td><td className="r">420</td><td className="r">420</td></tr>
              <tr><td>Новых наймов в год</td><td className="r">180*</td><td className="r">{B?.totals.hires ?? '…'}</td><td className="r">{C?.totals.hires ?? '…'}</td></tr>
              <tr><td>Пик сезонных/резерва</td><td className="r">0</td><td className="r">{B?.totals.peakSeasonal ?? '…'}</td><td className="r">{C?.totals.peakSeasonal ?? '…'}</td></tr>
              <tr><td>Простой, FTE-мес</td><td className="r">{fmtN(A.idleFTEMonths)}</td><td className="r">{B ? fmtN(B.totals.idleFTEMonths) : '…'}</td><td className="r">{C ? fmtN(C.totals.idleFTEMonths) : '…'}</td></tr>
              <tr><td>Обучено</td><td className="r">—</td><td className="r">0</td><td className="r">{C?.totals.trained ?? '…'}</td></tr>
              <tr><td>Риск качества</td><td className="r">низкий</td><td className="r">высокий</td><td className="r">низкий</td></tr>
            </tbody>
          </table>
          <div className="small faint" style={{ marginTop: 8 }}>* один раз. Свободные часы C направляются на обучение, кайдзен и задел — см. «Сезонная мобильность».</div>
        </Panel>
      </div>
    </Page>
  )
}
