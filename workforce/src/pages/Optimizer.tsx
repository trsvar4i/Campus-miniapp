import { useEffect, useMemo, useState } from 'react'
import { Play, Send, Sigma } from 'lucide-react'
import { useStore, useScenario, usePlan } from '../store'
import { CASE, DEPTS, MONTHS, fmtN, fmtPct, fmtUZS, monthlyAttrition, rampLossFTE } from '../engine/case'
import { solvePlan, paretoSweep, totalCost, LEVER_NAME, COST_NAME, PLAN_ORDER, type Levers, type PlanResult, type CostKey } from '../engine/plan'
import { Page, Panel, Kpi, Chart, useColors, baseOption, axis, Switch, Spinner, SolverStatus } from '../ui/kit'

export default function Optimizer() {
  const sc = useScenario()
  const a = useStore((s) => s.a)
  const emps = useStore((s) => s.employees)
  const log = useStore((s) => s.log)
  const { plan: cached } = usePlan()
  const { plan: B } = usePlan('seasonal')
  const [levers, setLevers] = useState<Levers>(sc.levers)
  const [plan, setPlan] = useState<PlanResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [pareto, setPareto] = useState<PlanResult[] | null>(null)
  const [pBusy, setPBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const c = useColors()
  useEffect(() => { setLevers(sc.levers); setPlan(null); setPareto(null) }, [sc])
  const shown = plan ?? cached

  const run = async () => {
    setBusy(true)
    const p = await solvePlan({ demandIndex: sc.demandIndex, a, levers, employees: emps, availability: sc.availability, skillLoss: sc.skillLoss, capacityFactor: sc.capacityFactor })
    setPlan(p)
    setBusy(false)
    log(`Запуск оптимизации «${sc.name}»: ${p.status}, ${fmtUZS(totalCost(p))} UZS`)
  }
  const runPareto = async () => {
    setPBusy(true)
    setPareto(await paretoSweep({ demandIndex: sc.demandIndex, a, levers, employees: emps, availability: sc.availability, skillLoss: sc.skillLoss, capacityFactor: sc.capacityFactor }, 7))
    setPBusy(false)
  }

  return (
    <Page
      title="Оптимизатор"
      lead="Подбирает самый дешёвый годовой план штата, который закрывает спрос и соблюдает ограничения."
    >
      <div className="grid" style={{ gridTemplateColumns: '260px minmax(0,1fr)', alignItems: 'start' }}>
        <Panel title="Что можно использовать">
          <div className="stack" style={{ gap: 12 }}>
            {(Object.keys(LEVER_NAME) as (keyof Levers)[]).map((k) => (
              <Switch key={k} checked={levers[k]} onChange={(v) => setLevers({ ...levers, [k]: v })} label={LEVER_NAME[k]} />
            ))}
          </div>
          <button className="btn primary" style={{ width: '100%', marginTop: 18 }} onClick={run} disabled={busy}><Play /> {busy ? 'Считаю…' : 'Пересчитать план'}</button>
          <div className="small muted" style={{ marginTop: 16 }}>Не отключаются: допуски к операциям, число наставников, отдых, постоянный штат 420.</div>
          <details style={{ marginTop: 16 }}>
            <summary className="small" style={{ cursor: 'pointer', color: 'var(--text-2)' }}>Как устроена модель</summary>
            <div className="formula" style={{ marginTop: 8 }}>{`Минимизируем: ФОТ сезонных + найм
  + резерв + сверхурочные + обучение
  + брак новичков + упущенный спрос

Каждый месяц, в каждом цехе:
  штат − обучение ± переводы
  + сезонные − адаптация + резерв
  + сверхурочные ± задел = потребность

Новые сезонные уходят на ${(monthlyAttrition(CASE.seasonalTurnover3m) * 100).toFixed(1)}% в месяц
(60% за 3 месяца), адаптация ${rampLossFTE().toFixed(2)} мес.`}</div>
          </details>
        </Panel>

        <div className="stack" style={{ gap: 14 }}>
          {busy && !shown ? <Panel><Spinner /></Panel> : shown ? (
            <>
              <div className="row between wrap">
                <div className="small muted">{plan ? 'План с выбранными вами рычагами' : `План сценария «${sc.name}»`}</div>
                <SolverStatus status={shown.status} ms={shown.ms} size={shown.size} valid={shown.valid} />
              </div>
              <div>
                <div className="kpis" style={{ marginBottom: 0 }}>
                  <Kpi label="Затраты за год" value={fmtUZS(totalCost(shown))} unit="UZS" sub={B ? <span className={totalCost(B) > totalCost(shown) ? 'up' : 'down'}>{totalCost(B) > totalCost(shown) ? 'на ' + fmtUZS(totalCost(B) - totalCost(shown)) + ' дешевле' : 'на ' + fmtUZS(totalCost(shown) - totalCost(B)) + ' дороже'} сезонного найма</span> : ''} prov="simulated" />
                  <Kpi label="Выполнение спроса" value={fmtPct(shown.totals.fulfillment, 1)} sub={shown.totals.unmetFTEMonths > 0.5 ? `не выполнено ${fmtN(shown.totals.unmetFTEMonths, 1)} FTE-мес` : 'спрос закрыт полностью'} prov="simulated" />
                  <Kpi label="Новых наймов за год" value={shown.totals.hires} sub={`максимум сезонных в месяц: ${shown.totals.peakSeasonal}`} prov="simulated" />
                  <Kpi label="Гибкий резерв" value={shown.totals.reservePool} unit="чел." sub={`обучено ${shown.totals.trained} чел.`} prov="simulated" />
                </div>
                {!shown.ok && <div className="note crit" style={{ marginTop: 12 }}>Допустимого плана нет ({shown.status}). Ослабьте условия сценария.</div>}
              </div>
              {shown.ok && <PlanTable plan={shown} />}
              {shown.ok && (
                <div className="grid g2">
                  <Panel title="Из чего складываются затраты" prov="simulated"><CostBars plan={shown} B={B} /></Panel>
                  <Panel title="Проверки плана" right={<span className={`badge ${shown.valid ? 'tag-ok' : 'tag-crit'}`}>{shown.checks.filter((x) => x.ok).length}/{shown.checks.length}</span>}>
                    {shown.checks.map((ch) => (
                      <div className="check" key={ch.name}>
                        <span className="dot" style={{ background: ch.ok ? 'var(--ok)' : 'var(--crit)' }} />
                        <div><b>{ch.name}</b><div className="small muted">{ch.detail}</div></div>
                      </div>
                    ))}
                    <div className="small faint" style={{ marginTop: 6 }}>Проверки считаются заново по готовому плану, независимо от решателя.</div>
                  </Panel>
                </div>
              )}
              <Panel title="Что если брать меньше сезонных" prov="simulated" right={<button className="btn sm" onClick={runPareto} disabled={pBusy}><Sigma size={13} /> {pBusy ? 'Считаю 8 планов…' : pareto ? 'Пересчитать' : 'Посчитать'}</button>}>
                {pareto ? <Pareto list={pareto} c={c} onPick={setPlan} /> : <div className="small muted">Посчитаем 8 планов с разным лимитом сезонных работников в месяц и покажем, как меняются затраты и выполнение спроса. Нажмите на точку, чтобы открыть план.</div>}
              </Panel>
              <Panel>
                <div className="row between wrap">
                  <div className="small muted" style={{ maxWidth: 680 }}>План — это предложение. Он начинает действовать только после утверждения руководителем.</div>
                  <button className="btn" disabled={submitted || !shown.valid} onClick={() => { setSubmitted(true); log(`План «${sc.name}» отправлен на утверждение`) }}><Send /> {submitted ? 'Отправлено на утверждение' : 'Отправить на утверждение'}</button>
                </div>
              </Panel>
            </>
          ) : <Panel><Spinner /></Panel>}
        </div>
      </div>
    </Page>
  )
}

function PlanTable({ plan }: { plan: PlanResult }) {
  const cols: [string, (m: number) => number, number][] = [
    ['Потребность', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].req, 0), 0],
    ['Резерв', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].reserve, 0), 0],
    ['Сезонные', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].recruits, 0), 0],
    ['Наймы', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].hires, 0), 0],
    ['Сверхурочные', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].overtime, 0), 1],
    ['Переводы', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].transferOut, 0), 1],
    ['Учатся', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].traineesUp + plan.months[m].dept[d].traineesCross, 0), 0],
    ['Задел', (m) => plan.months[m].dept.conf.advanceMade, 1],
    ['Свободно', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].idle, 0), 0],
    ['Не закрыто', (m) => DEPTS.reduce((s, d) => s + plan.months[m].dept[d].unmet, 0), 1],
  ]
  return (
    <Panel title="План по месяцам, FTE" pad={false} prov="simulated" right={<span className="small faint">плановый год: апрель → март</span>}>
      <div className="scroll-x" style={{ padding: '6px 6px 8px' }}>
        <table className="tbl">
          <thead><tr><th>Месяц</th>{cols.map(([n]) => <th key={n} className="r">{n}</th>)}</tr></thead>
          <tbody>
            {PLAN_ORDER.map((m) => (
              <tr key={m}>
                <td>{MONTHS[m]}</td>
                {cols.map(([n, f, d]) => {
                  const v = f(m)
                  return <td key={n} className="r" style={{ color: v < 0.05 ? 'var(--text-3)' : n === 'Не закрыто' ? 'var(--crit)' : undefined }}>{v < 0.05 ? '—' : fmtN(v, d)}</td>
                })}
              </tr>
            ))}
            <tr className="total"><td>Год</td>{cols.map(([n, f, d]) => <td key={n} className="r">{n === 'Резерв' ? plan.totals.reservePool : fmtN(MONTHS.reduce((s, _, m) => s + f(m), 0), d)}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <div className="small faint" style={{ padding: '0 16px 12px' }}>В строке «Год» резерв — число людей в пуле. Новый сезонный первые 3 недели работает не в полную силу.</div>
    </Panel>
  )
}

function CostBars({ plan, B }: { plan: PlanResult; B: PlanResult | null }) {
  const keys = Object.keys(plan.costs) as CostKey[]
  const max = Math.max(...keys.map((k) => Math.max(plan.costs[k], B?.costs[k] ?? 0)))
  return (
    <div className="stack" style={{ gap: 9 }}>
      <div className="row between small"><span className="muted">{COST_NAME.permanent}</span><span className="num">{fmtUZS(plan.permanentPayroll)} <span className="faint">(одинаково)</span></span></div>
      {keys.map((k) => (
        <div key={k}>
          <div className="row between small"><span>{COST_NAME[k]}</span><span className="num">{fmtUZS(plan.costs[k])}{B && <span className="faint"> · B: {fmtUZS(B.costs[k])}</span>}</span></div>
          <div className="bar" style={{ height: 5, marginTop: 3 }}><i style={{ width: `${(plan.costs[k] / max) * 100}%` }} /></div>
          {B && <div className="bar" style={{ height: 3, marginTop: 2, background: 'transparent' }}><i style={{ width: `${(B.costs[k] / max) * 100}%`, background: 'var(--line-strong)' }} /></div>}
        </div>
      ))}
      <div className="row small faint">Брак оценён через стоимость выпуска на FTE — допущение, в кейсе нет.</div>
    </div>
  )
}

function Pareto({ list, c, onPick }: { list: PlanResult[]; c: ReturnType<typeof useColors>; onPick: (p: PlanResult) => void }) {
  const ok = list.filter((p) => p.ok)
  const option = useMemo(() => ({
    ...baseOption(c),
    tooltip: { ...baseOption(c).tooltip, formatter: (p: { data: number[] }) => `Сезонных и резерва в пик ≤ <b>${p.data[2]}</b><br/>Затраты на персонал: <b>${fmtN(p.data[0], 2)} млрд</b><br/>Выполнение: <b>${fmtN(p.data[1], 1)}%</b>` },
    grid: { left: 8, right: 20, top: 30, bottom: 8, containLabel: true },
    xAxis: { type: 'value', name: 'Затраты за год, млрд UZS', nameLocation: 'middle', nameGap: 26, scale: true, ...axis(c) },
    yAxis: { type: 'value', name: 'Выполнение спроса, %', scale: true, ...axis(c) },
    series: [{
      type: 'line', data: ok.map((p) => [+(totalCost(p) / 1e9).toFixed(3), +(p.totals.fulfillment * 100).toFixed(2), p.input.hireCap ?? p.totals.peakSeasonal]),
      symbolSize: (d: number[]) => 8 + Math.sqrt(d[2]) * 1.6, lineStyle: { color: c.line, type: 'dashed' }, itemStyle: { color: c.gold, borderColor: c.surface, borderWidth: 2 },
      label: { show: true, formatter: (p: { data: number[] }) => `≤ ${p.data[2]} внешних`, position: 'right', color: c.text3, fontSize: 10 },
    }],
  }), [ok, c])
  return (
    <>
      <Chart option={option as never} height={300} onClick={(p) => { const i = (p as { dataIndex: number }).dataIndex; if (ok[i]) onPick(ok[i]) }} />
      <div className="small muted">Чем меньше сезонных, тем ниже затраты и тем больше спроса остаётся невыполненным. Упущенная выручка в затраты на графике не входит.</div>
    </>
  )
}
