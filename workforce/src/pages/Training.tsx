import { useMemo, useState } from 'react'
import { Play, Calculator } from 'lucide-react'
import { useStore, useScenario } from '../store'
import { CASE, DEPTS, DEPT_NAME, MONTHS, MONTHS_FULL, fmtN, fmtPct, fmtUZS, type DeptId } from '../engine/case'
import { OP } from '../engine/synthetic'
import { optimizeTraining, peakGaps, gapValue, TRAIN_MONTHS } from '../engine/training'
import { solvePlan, totalCost } from '../engine/plan'
import { Page, Panel, Kpi, Chart, useColors, baseOption, axis, Slider, SolverStatus, Spinner } from '../ui/kit'

type TResult = Awaited<ReturnType<typeof optimizeTraining>>

const OP_HOURS: Record<string, number> = { c_mix: 60, c_dough: 60, c_bake: 60, c_deco: 80, c_qc: 40, k_cold: 60, k_hot: 80, k_qc: 40, s_doc: 24 }

const COURSES = [
  { n: 'Упаковка и маркировка', h: 16, pre: '—', exp: '24 мес.' },
  { n: 'Контроль качества', h: 40, pre: 'Квалиф. в смежной операции', exp: '12 мес.' },
  { n: 'Пищевая безопасность / ХАССП', h: 12, pre: 'Санкнижка', exp: '12 мес.' },
  { n: 'Холодный цех', h: 60, pre: 'Подготовка сырья (кул.)', exp: '24 мес.' },
  { n: 'Декор тортов', h: 80, pre: 'Сборка тортов', exp: '—' },
  { n: 'Выпечка и печи', h: 60, pre: 'Тесто или Замес; допуск к оборудованию', exp: '12 мес.' },
  { n: 'Бережливое производство и стандартная работа', h: 12, pre: '—', exp: '—' },
  { n: 'Наставничество', h: 16, pre: 'Уровень «эксперт»', exp: '24 мес.' },
]

export default function Training() {
  const emps = useStore((s) => s.employees)
  const a = useStore((s) => s.a)
  const set = useStore((s) => s.set)
  const log = useStore((s) => s.log)
  const sc = useScenario()
  const c = useColors()
  const [budget, setBudget] = useState(250)
  const [target, setTarget] = useState(35)
  const [res, setRes] = useState<TResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [marg, setMarg] = useState<Record<DeptId, number> | null>(null)
  const [mBusy, setMBusy] = useState(false)
  const gaps = peakGaps(emps)
  const gv = gapValue(a)

  const run = async () => {
    setBusy(true)
    const r = await optimizeTraining({ employees: emps, a, budget: budget * 1e6, targetShare: target / 100 })
    setRes(r)
    set({ trainingRows: r.rows })
    setBusy(false)
    log(`Оптимизация обучения: ${r.rows.length} квалификаций, ${fmtUZS(r.budgetUsed)} UZS`)
  }
  const marginal = async () => {
    setMBusy(true)
    const input = { demandIndex: sc.demandIndex, a, levers: { ...sc.levers, training: false }, employees: emps }
    const b = await solvePlan(input)
    const out = {} as Record<DeptId, number>
    for (const d of DEPTS) {
      const p = await solvePlan({ ...input, skillLoss: { [d]: -1 } })
      out[d] = totalCost(b) - totalCost(p)
    }
    setMarg(out)
    setMBusy(false)
  }

  const gantt = useMemo(() => {
    if (!res) return null
    const ops = [...new Set(res.rows.map((r) => r.op))]
    const pal = [c.gold, c.train, c.ok, c.rose, c.warn, c.goldDeep, c.cream, c.muted, c.crit]
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis', valueFormatter: (v: unknown) => `${v} чел.` },
      xAxis: { type: 'category', data: TRAIN_MONTHS.map((m) => MONTHS[m]), ...axis(c) },
      yAxis: { type: 'value', ...axis(c), name: 'начинают обучение' },
      series: ops.map((o, i) => ({ name: OP[o].name, type: 'bar', stack: 't', data: TRAIN_MONTHS.map((m) => res.rows.filter((r) => r.op === o && r.month === m).length), itemStyle: { color: pal[i % pal.length] } })),
    }
  }, [res, c])

  const bubble = useMemo(() => {
    const data = gaps.map((g) => {
      const courseH = OP_HOURS[g.op.id] ?? 60
      const cost = a.courseCost + (courseH / a.hoursPerFTEMonth) * CASE.salary
      return { name: g.op.name, value: [+(cost / 1e6).toFixed(2), +((Math.round(g.gap) * gv.total) / 1e9).toFixed(3), Math.round(g.gap), g.mentors] }
    })
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, formatter: (p: { name: string; value: number[] }) => `<b>${p.name}</b><br/>Стоимость квалификации: ${p.value[0]} млн<br/>Ценность закрытия дефицита: ${p.value[1]} млрд<br/>Нужно обучить: ${p.value[2]} чел.<br/>Наставников: ${p.value[3]}` },
      grid: { left: 8, right: 110, top: 30, bottom: 30, containLabel: true },
      legend: { show: false },
      xAxis: { type: 'value', name: 'Стоимость квалификации, млн UZS (курс + время)', nameLocation: 'middle', nameGap: 26, scale: true, ...axis(c) },
      yAxis: { type: 'value', name: 'Ценность закрытия дефицита, млрд UZS', ...axis(c) },
      series: [{
        type: 'scatter', data, symbolSize: (v: number[]) => 10 + Math.sqrt(v[2]) * 6,
        itemStyle: { color: (p: { value: number[] }) => (p.value[3] <= 1 ? c.crit : p.value[2] > 0 ? c.gold : c.muted), opacity: 0.85, borderColor: c.surface, borderWidth: 1 },
        label: { show: true, formatter: (p: { name: string }) => p.name.replace(/ \((конд|кул)\.\)/, ''), position: 'right', color: c.text2, fontSize: 10 },
      }],
    }
  }, [gaps, gv, a, c])

  return (
    <Page
      title="Обучение"
      lead="Кого, чему и когда учить, чтобы к пику хватило людей на сложных операциях."
      
    >
      <div className="grid" style={{ gridTemplateColumns: '280px minmax(0,1fr)', alignItems: 'start' }}>
        <div className="stack" style={{ gap: 14 }}>
          <Panel title="Условия">
            <div className="stack" style={{ gap: 14 }}>
              <Slider label="Бюджет обучения, млн UZS" value={budget} min={30} max={600} step={10} onChange={setBudget} />
              <Slider label="Цель многопрофильности" value={target} min={12} max={70} onChange={setTarget} fmt={(v) => `${v}%`} />
            </div>
            <div className="sep" />
            <div className="small muted">Учим с апреля по сентябрь, когда у цехов есть свободные часы. Один человек — одна новая операция за год.</div>
            <button className="btn primary" style={{ width: '100%', marginTop: 16 }} onClick={run} disabled={busy}><Play /> {busy ? 'Считаю…' : 'Подобрать план обучения'}</button>
          </Panel>
          <Panel title="Почему это выгодно">
            <div className="small muted">Если в пик сложную операцию некому делать, её закрывает сезонный новичок: найм, 3 недели адаптации и брак 4,5% вместо 1,5%. Это стоит около {fmtUZS(gv.total)} UZS за одно место. Обучение своего сотрудника — {fmtUZS(a.courseCost)}.</div>
          </Panel>
        </div>
        <div className="stack" style={{ gap: 14 }}>
          {busy && <Panel><Spinner /></Panel>}
          {res && !busy && (
            <>
              <Panel title="Результат" right={<SolverStatus status={res.status} ms={res.ms} size={res.size} />}>
                <div className="kpis flat">
                  <Kpi label="Обучить" value={res.rows.length} unit="чел." prov="simulated" />
                  <Kpi label="Стоимость" value={fmtUZS(res.budgetUsed)} sub={`бюджет ${budget} млн`} prov="simulated" />
                  <Kpi label="Умеют 2+ операции" value={fmtPct(res.shareAfter)} sub={`сейчас ${fmtPct(res.current / emps.length)}`} prov="target" />
                  <Kpi label="Закрыто мест в пик" value={fmtN(res.gapClosed)} sub="на сложных операциях" prov="simulated" />
                </div>
                {res.mentorLimited.length > 0 && <div className="note crit" style={{ marginTop: 12 }}>Нет наставника для операции «{res.mentorLimited.join(', ')}» — сначала нужно его подготовить.</div>}
                {res.shortfall > 0 && <div className="note" style={{ marginTop: 8 }}>До цели {target}% не хватает {res.shortfall} человек: за один сезон больше не успеть — не хватает наставников и свободных часов.</div>}
              </Panel>
              <div className="grid g2">
                <Panel title="Когда начинают учиться" prov="simulated">{gantt && <Chart option={gantt as never} height={280} />}</Panel>
                <Panel title="Сложные операции в пик: до и после" prov="simulated">
                  <table className="tbl">
                    <thead><tr><th>Операция</th><th className="r">Нужно</th><th className="r">Есть</th><th className="r">+</th><th className="r">Дефицит</th></tr></thead>
                    <tbody>{res.after.map((g) => (
                      <tr key={g.op.id}><td>{g.op.name}</td><td className="r">{fmtN(g.need)}</td><td className="r">{g.qualified}</td><td className="r" style={{ color: 'var(--ok)' }}>{g.added || ''}</td><td className="r" style={{ color: g.gapAfter > 0.5 ? 'var(--crit)' : 'var(--text-3)' }}>{g.gapAfter > 0.5 ? fmtN(g.gapAfter) : '—'}</td></tr>
                    ))}</tbody>
                  </table>
                </Panel>
              </div>
              <Panel title={`Кого учить · ${res.rows.length} человек`} pad={false}>
                <div style={{ maxHeight: 360, overflowY: 'auto' }}>
                  <table className="tbl">
                    <thead><tr><th>Сотрудник</th><th>Из операции</th><th>Учится</th><th>Старт</th><th>Готов</th><th className="r">Наставн.</th><th>Почему</th></tr></thead>
                    <tbody>{res.rows.sort((x, y) => x.month - y.month).map((r) => (
                      <tr key={r.id + r.op}><td><a href={`#/app/people/${r.id}`}>{r.name}</a> <span className="faint tiny">{r.id} · {DEPT_NAME[r.dept]}</span></td><td className="muted small">{OP[r.from].name}</td><td>{OP[r.op].name}</td><td>{MONTHS_FULL[r.month]}</td><td>{MONTHS_FULL[r.ready]}</td><td className="r">{r.mentors}</td><td className="small muted">{r.reason}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </Panel>
            </>
          )}
          {!res && !busy && <Panel><div className="empty">Нажмите «Подобрать план обучения» слева. Результат появится здесь, на карте навыков и в карточках сотрудников.</div></Panel>}

          <Panel title="Какие навыки выгоднее развивать" prov="simulated" right={<span className="faint small">красный — только 1 наставник</span>}>
            <Chart option={bubble as never} height={340} />
            <div className="small muted">Чем выше и левее навык, тем выгоднее его развивать: дешёвое обучение, большой эффект. Размер круга — сколько людей не хватает.</div>
          </Panel>
          <Panel title="Сколько даёт ещё один обученный человек" prov="simulated" right={<button className="btn sm" onClick={marginal} disabled={mBusy}><Calculator size={13} /> {mBusy ? 'Решаю 3 модели…' : 'Рассчитать'}</button>}>
            <div className="small muted">Считаем годовой план дважды — как есть и с одним дополнительным обученным — и сравниваем затраты.</div>
            {marg && (
              <div className="kpis k5" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 10 }}>
                {DEPTS.map((d) => <Kpi key={d} label={`+1 квалифицированный · ${DEPT_NAME[d]}`} value={fmtUZS(marg[d])} unit="UZS/год" sub={marg[d] < 1e5 ? 'ценность ≈ 0: дефицита нет' : 'годовая экономия плана'} prov="simulated" />)}
              </div>
            )}
            
          </Panel>
          <Panel title="Курсы" pad={false} prov="assumption">
            <table className="tbl">
              <thead><tr><th>Курс</th><th className="r">Часы</th><th>Предусловие</th><th>Пересдача</th><th>Допуск</th></tr></thead>
              <tbody>{COURSES.map((x) => <tr key={x.n}><td>{x.n}</td><td className="r">{x.h}</td><td className="muted small">{x.pre}</td><td className="muted">{x.exp}</td><td className="small muted">теория + практика + аттестация наставником</td></tr>)}</tbody>
            </table>
            <div className="small muted" style={{ padding: '10px 18px 4px' }}>К работе допускает только практическая аттестация у наставника, не онлайн-урок.</div>
          </Panel>
        </div>
      </div>
    </Page>
  )
}
