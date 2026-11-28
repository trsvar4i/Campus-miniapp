import { useMemo } from 'react'
import { ChevronRight } from 'lucide-react'
import { useStore, usePlan, useScenario } from '../store'
import { CASE, DEPTS, DEPT_NAME, MONTHS, MONTHS_FULL, fmtN, fmtPct, fmtUZS, adjustedFTE, baselineDeptFTE } from '../engine/case'
import { totalCost, type PlanResult } from '../engine/plan'
import { requiredByMonth } from '../engine/analytics'
import { Page, Panel, Kpi, Chart, useColors, baseOption, axis, Spinner, SolverStatus, type Colors } from '../ui/kit'

export default function Overview() {
  const month = useStore((s) => s.month)
  const sc = useScenario()
  const { plan } = usePlan()
  const { plan: B } = usePlan('seasonal')
  const c = useColors()
  const req = requiredByMonth(sc.demandIndex)
  const gap = Math.round(req[month] - CASE.permanent)

  return (
    <Page
      title="Обзор"
      lead={<>Сценарий «{sc.name}». Цифры за год; выбранный месяц — {MONTHS_FULL[month].toLowerCase()}.</>}
      actions={plan && <SolverStatus status={plan.status} ms={plan.ms} valid={plan.valid} />}
    >
      <div className="kpis">
        <Kpi
          label={`Нужно людей · ${MONTHS_FULL[month]}`}
          value={fmtN(req[month])}
          unit="FTE"
          sub={gap > 0 ? <span className="down">не хватает {gap} при штате 420</span> : gap < 0 ? <>свободно {-gap} из 420</> : 'ровно штат 420'}
          prov="official"
        />
        <Kpi
          label="Затраты на персонал за год"
          value={plan ? fmtUZS(totalCost(plan)) : '…'}
          unit="UZS"
          sub={B && plan ? <span className="up">на {fmtUZS(totalCost(B) - totalCost(plan))} меньше, чем сезонный найм</span> : ' '}
          prov="simulated"
        />
        <Kpi label="Новых наймов за год" value={plan ? plan.totals.hires : '…'} sub={B ? `при сезонном найме — ${B.totals.hires}` : ' '} prov="simulated" />
        <Kpi
          label="Выполнение спроса"
          value={plan ? fmtPct(plan.totals.fulfillment, 1) : '…'}
          sub={plan ? `резерв ${plan.totals.reservePool} чел., обучено ${plan.totals.trained}` : ' '}
          prov="simulated"
        />
      </div>

      <Panel title="Сколько людей нужно и кто закрывает потребность, FTE" prov="simulated" right={<span className="small faint">нажмите на месяц, чтобы выбрать его</span>}>
        {plan ? <AnnualChart plan={plan} c={c} req={req} /> : <Spinner />}
      </Panel>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', marginTop: 16, alignItems: 'start' }}>
        <Panel title="Что сделать">{plan && B ? <Decisions plan={plan} B={B} /> : <Spinner />}</Panel>
        <Panel title={`Цеха · ${MONTHS_FULL[month]}`} prov="official" pad={false}>
          <table className="tbl" style={{ marginTop: 6 }}>
            <thead><tr><th style={{ paddingLeft: 18 }}>Цех</th><th className="r">Нужно</th><th className="r">Штат</th><th className="r" style={{ paddingRight: 18 }}>Разница</th></tr></thead>
            <tbody>
              {DEPTS.map((d) => {
                const need = baselineDeptFTE(d, month, sc.demandIndex)
                const home = plan?.months[month].dept[d].home ?? 0
                const diff = home - need
                return (
                  <tr key={d}>
                    <td style={{ paddingLeft: 18 }}>{DEPT_NAME[d]}</td>
                    <td className="r">{fmtN(need)}</td>
                    <td className="r">{fmtN(home)}</td>
                    <td className="r" style={{ paddingRight: 18, color: diff < -0.5 ? 'var(--crit)' : 'var(--text-2)' }}>{diff < -0.5 ? `−${fmtN(-diff)}` : `+${fmtN(diff)}`}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="small muted" style={{ padding: '12px 18px 4px' }}>
            Летом кондитерский цех падает до 40% пиковой загрузки, кулинария — только до 75%. Поэтому кулинария не может забрать всех свободных кондитеров.
          </div>
        </Panel>
      </div>
    </Page>
  )
}

function AnnualChart({ plan, c, req }: { plan: PlanResult; c: Colors; req: number[] }) {
  const set = useStore((s) => s.set)
  const month = useStore((s) => s.month)
  const option = useMemo(() => {
    const d = (m: number, k: 'reserve' | 'recruits' | 'overtime' | 'idle' | 'trainingTime' | 'mentorTime' | 'advanceUsed') => DEPTS.reduce((s, x) => s + plan.months[m].dept[x][k], 0)
    const r = (v: number) => +v.toFixed(1)
    const perm = MONTHS.map((_, m) => r(CASE.permanent - d(m, 'idle') - d(m, 'trainingTime') - d(m, 'mentorTime')))
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis', valueFormatter: (v: unknown) => `${fmtN(Number(v))} FTE` },
      xAxis: {
        type: 'category', data: MONTHS, ...axis(c),
        axisLabel: { color: c.text3, fontSize: 12, formatter: (v: string) => (MONTHS[month] === v ? `{b|${v}}` : v), rich: { b: { color: c.text, fontWeight: 700, fontSize: 12 } } },
      },
      yAxis: { type: 'value', ...axis(c) },
      legend: { ...(baseOption(c).legend as object), data: ['Нужно людей', 'Постоянный штат в производстве', 'Гибкий резерв', 'Новые сезонные', 'Сверхурочные', 'Задел с прошлого месяца'] },
      series: [
        { name: 'Постоянный штат в производстве', type: 'bar', stack: 's', data: perm, itemStyle: { color: c.neutral }, barWidth: '56%' },
        { name: 'Гибкий резерв', type: 'bar', stack: 's', data: MONTHS.map((_, m) => r(d(m, 'reserve'))), itemStyle: { color: c.gold } },
        { name: 'Новые сезонные', type: 'bar', stack: 's', data: MONTHS.map((_, m) => r(d(m, 'recruits'))), itemStyle: { color: c.rose } },
        { name: 'Сверхурочные', type: 'bar', stack: 's', data: MONTHS.map((_, m) => r(d(m, 'overtime'))), itemStyle: { color: c.warn } },
        { name: 'Задел с прошлого месяца', type: 'bar', stack: 's', data: MONTHS.map((_, m) => r(d(m, 'advanceUsed'))), itemStyle: { color: c.train } },
        { name: 'Нужно людей', type: 'line', data: MONTHS.map((_, m) => r(DEPTS.reduce((s, x) => s + plan.months[m].dept[x].req, 0))), symbol: 'circle', symbolSize: 6, lineStyle: { color: c.text, width: 2 }, itemStyle: { color: c.text } },
        { name: 'Без сокращения простоев', type: 'line', data: req.map(r), symbol: 'none', lineStyle: { color: c.text2, width: 1, type: 'dotted' }, itemStyle: { color: c.text2 } },
        { name: 'Штат 420', type: 'line', data: MONTHS.map(() => CASE.permanent), symbol: 'none', lineStyle: { color: c.text3, width: 1, type: 'dashed' }, itemStyle: { color: c.text3 } },
      ],
    }
  }, [plan, c, req, month])
  return (
    <>
      <Chart option={option as never} height={360} onClick={(p) => { const i = (p as { dataIndex?: number }).dataIndex; if (typeof i === 'number') set({ month: i }) }} />
      <div className="small muted" style={{ marginTop: 8 }}>
        Летом часть штата не занята производством. Эти часы уходят на обучение, кайдзен и задел — подробнее в разделе «Спрос и мощность → Куда уходят часы».
      </div>
    </>
  )
}

function Decisions({ plan, B }: { plan: PlanResult; B: PlanResult }) {
  const go = useStore((s) => s.go)
  const a = useStore((s) => s.a)
  const peakAfter = adjustedFTE(CASE.peakFTE, 100, a)
  const items = [
    {
      t: `Собрать гибкий резерв из ${plan.totals.reservePool} человек`,
      d: `Новички уходят на 60% за 3 месяца, поэтому сезонный найм — это ${B.totals.hires} наймов в год, а не 180. Резерв — бывшие сезонные, которые возвращаются каждый сезон.`,
      e: `${B.totals.hires} → ${plan.totals.hires} наймов`,
      r: '/app/optimizer',
    },
    {
      t: `Летом обучить ${plan.totals.trained} человек сложным операциям`,
      d: 'Декор, выпечку и горячий цех сезонные новички делают с браком 4,5% вместо 1,5%. Свободные летние часы штата — время на обучение.',
      e: `брак: ${fmtUZS(B.costs.defects)} → ${fmtUZS(plan.costs.defects)}`,
      r: '/app/training',
    },
    {
      t: `Сократить простои на линии с 55 до ${a.waitTargetPeak} минут за смену`,
      d: '55 минут ожидания в пик — признак разбалансированной линии, а не нехватки людей. Сначала замерить хронометражем.',
      e: `пик ${CASE.peakFTE} → ${fmtN(peakAfter)} FTE`,
      r: '/app/capacity',
    },
    {
      t: 'Не закрывать декабрь переводами между цехами',
      d: 'В декабре оба цеха загружены на 100% — перевод только переносит дефицит в другой цех. Переводы работают весной и осенью.',
      e: `${fmtN(plan.totals.transfersFTEMonths, 1)} FTE-мес за год`,
      r: '/app/capacity/flows',
    },
  ]
  return (
    <div>
      {items.map((it, i) => (
        <button key={i} onClick={() => go(it.r)} className="hoverrow" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto 16px', gap: 16, alignItems: 'center', width: 'calc(100% + 16px)', textAlign: 'left', border: 0, background: 'none', padding: '12px 8px', margin: '0 -8px', borderTop: i ? '1px solid var(--line)' : 0, borderRadius: 6, cursor: 'pointer' }}>
          <div>
            <div style={{ fontWeight: 600 }}>{it.t}</div>
            <div className="small muted" style={{ marginTop: 2 }}>{it.d}</div>
          </div>
          <div className="small num" style={{ fontWeight: 600, textAlign: 'right', maxWidth: 180 }}>{it.e}</div>
          <ChevronRight size={16} color="var(--text-3)" />
        </button>
      ))}
    </div>
  )
}
