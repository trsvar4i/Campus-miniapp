import { useMemo } from 'react'
import { usePlan, useStore, useScenario } from '../store'
import { CASE, MONTHS_FULL, fmtN, baselineDeptFTE } from '../engine/case'
import { mobilityFlows } from '../engine/analytics'
import { Page, Panel, Chart, useColors, baseOption, Spinner, Kpi } from '../ui/kit'

export default function Mobility() {
  const { plan } = usePlan()
  const sc = useScenario()
  const a = useStore((s) => s.a)
  const m = useStore((s) => s.month)
  const c = useColors()
  const data = plan?.ok ? mobilityFlows(plan, m, a) : null

  const option = useMemo(() => {
    if (!data) return null
    const color: Record<string, string> = {
      'Штат: кондитерский': c.goldDeep, 'Штат: кулинария': c.cream, 'Гибкий резерв': c.gold, 'Сезонный найм': c.rose, 'Сверхурочные': c.warn,
      'Работа: кондитерский': c.goldDeep, 'Работа: кулинария': c.cream, 'Обучение': c.train, 'Задел на следующий месяц': '#8a7a62',
      'Кайдзен': c.ok, 'Свободно': c.muted, 'Адаптация новичков': c.crit,
    }
    const nodes = [...new Set(data.flows.flatMap((f) => [f.source, f.target]))].map((n) => ({ name: n, itemStyle: { color: color[n] ?? c.gold, borderColor: color[n] ?? c.gold } }))
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, formatter: (p: { dataType: string; data: { source: string; target: string; value: number }; name: string; value: number }) => p.dataType === 'edge' ? `${p.data.source} → ${p.data.target}<br/><b>${fmtN(p.data.value, 1)} FTE</b> · ${fmtN(p.data.value * a.hoursPerFTEMonth)} чел.-ч` : `${p.name}: <b>${fmtN(p.value, 1)} FTE</b>` },
      series: [{
        type: 'sankey', left: 4, right: 230, top: 10, bottom: 10, nodeWidth: 12, nodeGap: 14, draggable: false,
        data: nodes, links: data.flows.map((f) => ({ ...f, value: +f.value.toFixed(2) })),
        lineStyle: { color: 'gradient', opacity: c.dark ? 0.35 : 0.45, curveness: 0.5 },
        label: { color: c.text, fontSize: 12, formatter: (p: { name: string; value: number }) => `${p.name}  ${fmtN(p.value)}` },
        emphasis: { focus: 'adjacency' },
        animationDuration: 900,
      }],
    }
  }, [data, c, a])

  const conf = baselineDeptFTE('conf', m, sc.demandIndex)
  const cul = baselineDeptFTE('cul', m, sc.demandIndex)
  const confHome = plan?.months[m].dept.conf.home ?? 0
  const culHome = plan?.months[m].dept.cul.home ?? 0

  return (
    <Page
      title="Куда уходят часы"
      lead="На что тратится рабочее время штата в выбранном месяце. Месяц меняется сверху. Самое интересное — лето: июнь–август."
    >
      <div className="kpis k3">
        <Kpi label="Кондитерский: нужно / есть" value={`${fmtN(conf)} / ${fmtN(confHome)}`} unit="FTE" sub={`загрузка цеха ${fmtN(CASE.dept.conf.low + 60 * ((sc.demandIndex[m] - 50) / 50))}% от пика`} prov="official" />
        <Kpi label="Кулинария: нужно / есть" value={`${fmtN(cul)} / ${fmtN(culHome)}`} unit="FTE" sub={`загрузка цеха ${fmtN(CASE.dept.cul.low + 25 * ((sc.demandIndex[m] - 50) / 50))}% от пика`} prov="official" />
        <Kpi label="Учтено часов" value={data ? `${fmtN(data.outTotal)} из ${fmtN(data.inTotal)}` : '…'} unit="FTE" sub={data?.conserved ? 'каждый час распределён, ничего не теряется' : 'есть расхождение'} prov="simulated" />
      </div>
      <Panel title={`${MONTHS_FULL[m]}: откуда люди и чем они заняты, FTE`} prov="simulated">
        {option ? <Chart option={option as never} height={440} /> : plan && !plan.ok ? <div className="note crit">План недопустим: {plan.status}</div> : <Spinner />}
      </Panel>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <Panel title="Чем занять свободные летние часы">
          <table className="tbl"><tbody>
            {[
              ['Обучение', 'Вторая операция к пику: декор, выпечка, горячий цех'],
              ['Задел', `Заморозка полуфабрикатов, до ${Math.round(a.advanceShare * 100)}% спроса следующего месяца`],
              ['Кайдзен', `${Math.round(a.kaizenShareOfIdle * 100)}% свободных часов: замеры, балансировка линии, 5S`],
              ['Новые продукты', 'Тестовые партии новых позиций'],
              ['Обслуживание', 'Плановый ремонт оборудования при низкой загрузке'],
            ].map(([t, d]) => <tr key={t}><td style={{ fontWeight: 600, width: 130 }}>{t}</td><td className="muted">{d}</td></tr>)}
          </tbody></table>
        </Panel>
        <Panel title="Когда можно перевести человека в другой цех">
          <div className="stack small muted">
            <div>• В принимающем цехе действительно не хватает людей. В июле у кулинарии свободно {fmtN(Math.max(0, culHome - cul))} своих человек — переводить туда некого.</div>
            <div>• У сотрудника есть допуск к операции, действующая санкнижка и его согласие.</div>
            <div>• Упаковка в кондитерском и упаковка в кулинарии — разные операции с разными допусками.</div>
          </div>
        </Panel>
      </div>
    </Page>
  )
}
