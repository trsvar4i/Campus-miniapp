import { useMemo, useState } from 'react'
import { Play } from 'lucide-react'
import { useStore } from '../store'
import { MONTHS_FULL, fmtN, fmtPct } from '../engine/case'
import { simulateResilience, redundancy } from '../engine/analytics'
import { OPERATIONS } from '../engine/synthetic'
import { Page, Panel, Kpi, Chart, useColors, baseOption, axis, Slider, Seg } from '../ui/kit'

export default function Resilience() {
  const emps = useStore((s) => s.employees)
  const rows = useStore((s) => s.trainingRows)
  const c = useColors()
  const [month, setMonth] = useState(9)
  const [absence, setAbsence] = useState(5)
  const [lose, setLose] = useState(0)
  const [shock, setShock] = useState(0)
  const [trials, setTrials] = useState(500)
  const [seed, setSeed] = useState(42)
  const [net, setNet] = useState<'now' | 'target'>('now')
  const [runId, setRunId] = useState(0)

  const extra = net === 'target' && rows ? rows.map((r) => ({ id: r.id, op: r.op })) : undefined
  const res = useMemo(() => simulateResilience({ employees: emps, month, absence: absence / 100, loseExperts: lose, demandShock: shock / 100, trials, seed, extraQualified: extra }), [emps, month, absence, lose, shock, trials, seed, extra, runId])

  const heat = useMemo(() => {
    const levels = [0, 0.05, 0.1, 0.15, 0.2]
    const skilled = OPERATIONS.filter((o) => o.tier === 'skilled')
    const data: [number, number, number][] = []
    levels.forEach((p, x) => {
      const r = simulateResilience({ employees: emps, month, absence: p, loseExperts: lose, demandShock: shock / 100, trials: 150, seed, extraQualified: extra })
      skilled.forEach((o, y) => data.push([x, y, +(r.opRisk.find((q) => q.op.id === o.id)!.prob * 100).toFixed(0)]))
    })
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, formatter: (p: { value: number[] }) => `${skilled[p.value[1]].name}, отсутствие ${levels[p.value[0]] * 100}%:<br/>вероятность дефицита > 10%: <b>${p.value[2]}%</b>` },
      grid: { left: 8, right: 8, top: 8, bottom: 46, containLabel: true },
      xAxis: { type: 'category', data: levels.map((l) => `${l * 100}%`), name: 'отсутствие', nameLocation: 'middle', nameGap: 24, ...axis(c) },
      yAxis: { type: 'category', data: skilled.map((o) => o.name), ...axis(c) },
      visualMap: { min: 0, max: 100, show: false, inRange: { color: c.dark ? ['#1f2a23', '#8a6a3c', '#c65f59'] : ['#e8f0ea', '#e7c27e', '#c65f59'] } },
      series: [{ type: 'heatmap', data, label: { show: true, color: c.text, fontSize: 10, formatter: (p: { value: number[] }) => `${p.value[2]}` }, itemStyle: { borderColor: c.surface, borderWidth: 2 } }],
    }
  }, [emps, month, lose, shock, seed, extra, c])

  const hist = useMemo(() => {
    const bins = 20
    const lo = Math.min(...res.fulfil), hi = Math.max(...res.fulfil)
    const w = Math.max(1e-6, (hi - lo) / bins)
    const counts = Array(bins).fill(0)
    for (const f of res.fulfil) counts[Math.min(bins - 1, Math.floor((f - lo) / w))]++
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis' },
      xAxis: { type: 'category', data: counts.map((_, i) => fmtPct(lo + (i + 0.5) * w, 1)), ...axis(c), name: 'выполнение квалиф. работы' },
      yAxis: { type: 'value', ...axis(c), name: 'прогонов' },
      series: [{ type: 'bar', data: counts, itemStyle: { color: c.gold }, barWidth: '90%' }],
    }
  }, [res, c])

  const red = redundancy(emps)
  return (
    <Page title="Риски и устойчивость" lead="Что будет с квалифицированными операциями, если часть людей отсутствует." actions={<button className="btn" onClick={() => { setSeed(seed + 1); setRunId(runId + 1) }}><Play /> Новый seed</button>}>
      <div className="grid" style={{ gridTemplateColumns: '300px minmax(0,1fr)', alignItems: 'start' }}>
        <Panel title="Условия проверки">
          <div className="stack" style={{ gap: 14 }}>
            <label className="field"><span className="small muted">Месяц</span>
              <select className="select" value={month} onChange={(e) => setMonth(+e.target.value)}>{MONTHS_FULL.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
            </label>
            <Slider label="Отсутствие сотрудников" value={absence} min={0} max={25} onChange={setAbsence} fmt={(v) => `${v}%`} />
            <Slider label="Потеря экспертов" value={lose} min={0} max={30} onChange={setLose} fmt={(v) => `${v} чел.`} />
            <Slider label="Всплеск спроса" value={shock} min={-20} max={40} onChange={setShock} fmt={(v) => `${v > 0 ? '+' : ''}${v}%`} />
            <Slider label="Сколько прогонов" value={trials} min={100} max={2000} step={100} onChange={setTrials} />
            <Seg value={net} onChange={setNet} options={[{ v: 'now', l: 'Сейчас' }, { v: 'target', l: 'После обучения' }]} />
            <div className="small faint">{trials} случайных прогонов. Номер выборки {seed} — повторный запуск даёт тот же результат.</div>
          </div>
        </Panel>
        <div className="stack" style={{ gap: 14 }}>
          <div className="kpis">
            <Kpi label="Обычно выполняется" value={fmtPct(res.p50, 1)} sub="сложной работы (медиана)" prov="simulated" />
            <Kpi label="В плохой день" value={fmtPct(res.p5, 1)} sub="хуже только в 5% прогонов" prov="simulated" />
                        <Kpi label="Худший случай" value={fmtPct(res.worst, 1)} prov="simulated" />
            <Kpi label="Не хватает в среднем" value={fmtN(res.meanShortage)} unit="чел." sub={`из ${fmtN(res.totalReq)} нужных`} prov="simulated" />
          </div>
          <div className="grid g2">
            <Panel title="Как часто какой результат" prov="simulated"><Chart option={hist as never} height={280} /></Panel>
            <Panel title="Шанс, что операции не хватит людей больше чем на 10%, %" prov="simulated"><Chart option={heat as never} height={280} /></Panel>
          </div>
          <Panel title="Кто может подменить" pad={false} prov="synthetic">
            <table className="tbl">
              <thead><tr><th>Операция</th><th className="r">Квалиф.</th><th className="r">Эксперты</th><th className="r">Наставники</th><th className="r">Дублёры</th><th>Риск</th></tr></thead>
              <tbody>{red.filter((r) => r.op.tier === 'skilled').map((r) => (
                <tr key={r.op.id}><td>{r.op.name}</td><td className="r">{r.qualified}</td><td className="r">{r.experts}</td><td className="r">{r.mentors}</td><td className="r">{r.backup}</td><td>{r.singlePoint ? <span className="badge tag-crit">зависимость от 1–2 человек</span> : <span className="badge tag-ok">норма</span>}</td></tr>
              ))}</tbody>
            </table>
          </Panel>
          
        </div>
      </div>
    </Page>
  )
}
