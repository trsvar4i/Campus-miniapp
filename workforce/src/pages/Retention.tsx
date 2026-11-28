import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { CASE, fmtN, fmtPct, fmtUZS } from '../engine/case'
import { isMultiSkilled } from '../engine/synthetic'
import { retentionEconomics, competitorScenario } from '../engine/analytics'
import { Page, Panel, Kpi, Chart, useColors, baseOption, axis, Slider } from '../ui/kit'

const POLICIES = [
  { id: 'return', n: 'Бонус за возвращение в сезон', cost: 300_000, note: 'выплата при выходе на следующий сезон' },
  { id: 'schedule', n: 'Предсказуемый график', cost: 60_000, note: 'публикация смен за 2 недели, стабильные бригады' },
  { id: 'paid', n: 'Оплачиваемое обучение', cost: 150_000, note: 'часы обучения в рабочее время' },
  { id: 'premium', n: 'Надбавка за навык', cost: 225_000, note: '+5% ФОТ за вторую квалификацию' },
]

export default function Retention() {
  const a = useStore((s) => s.a)
  const emps = useStore((s) => s.employees)
  const c = useColors()
  const [on, setOn] = useState<Record<string, boolean>>({ return: true, schedule: true, paid: false, premium: false })
  const [after, setAfter] = useState(40)
  const [targeted, setTargeted] = useState(8)
  const [multiN, setMultiN] = useState(emps.filter(isMultiSkilled).length)
  const bonus = POLICIES.filter((p) => on[p.id]).reduce((s, p) => s + p.cost, 0)
  const r = retentionEconomics({ headcount: CASE.seasonalHires, months: 6, bonusPerMonth: bonus, turnoverAfter: after / 100, a })
  const comp = competitorScenario({ multiSkilled: multiN, premium: 0.2, targeted: targeted / 100, a })

  const sens = useMemo(() => {
    const xs = Array.from({ length: 13 }, (_, i) => 60 - i * 5)
    const net = xs.map((t) => +(retentionEconomics({ headcount: CASE.seasonalHires, months: 6, bonusPerMonth: bonus, turnoverAfter: t / 100, a }).net / 1e6).toFixed(1))
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis', formatter: (p: { name: string; value: number }[]) => `Текучесть ${p[0].name}%: чистый эффект <b>${fmtN(p[0].value)} млн UZS</b>` },
      xAxis: { type: 'category', data: xs, name: 'текучесть за 3 мес., %', nameLocation: 'middle', nameGap: 26, ...axis(c) },
      yAxis: { type: 'value', name: 'млн UZS', ...axis(c) },
      series: [{ type: 'bar', data: net.map((v) => ({ value: v, itemStyle: { color: v >= 0 ? c.ok : c.crit } })), barWidth: '55%' }],
    }
  }, [bonus, a, c])

  return (
    <Page title="Удержание" lead="Сколько стоят меры по удержанию сезонных и когда они окупаются.">
      <div className="grid g2">
        <Panel title="Меры по удержанию сезонных">
          <div className="stack">
            {POLICIES.map((p) => (
              <label key={p.id} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', cursor: 'pointer' }}>
                <span className="row"><input type="checkbox" checked={!!on[p.id]} onChange={(e) => setOn({ ...on, [p.id]: e.target.checked })} /><span><b style={{ fontWeight: 600 }}>{p.n}</b><div className="tiny faint">{p.note}</div></span></span>
                <span className="num small">{fmtUZS(p.cost)} / чел·мес</span>
              </label>
            ))}
            <Slider label="Предполагаемая текучесть после мер (кейс: 60%)" value={after} min={10} max={60} onChange={setAfter} fmt={(v) => `${v}%`} />
          </div>
          <div className="kpis" style={{ marginTop: 16 }}>
            <Kpi label="Стоимость мер" value={fmtUZS(r.policy)} sub="180 человек на 6 месяцев" prov="simulated" />
            <Kpi label="Наймов за сезон" value={`${fmtN(r.base.hires)} → ${fmtN(r.after.hires)}`} prov="simulated" />
            <Kpi label="Сэкономлено" value={fmtUZS(r.avoided)} sub="на найме, адаптации и браке" prov="simulated" />
            <Kpi label="Итог" value={fmtUZS(r.net)} tone={r.net >= 0 ? 'up' : 'down'} prov="simulated" />
          </div>
          <div className="note" style={{ marginTop: 12 }}>
            Точка безубыточности: политики окупаются, если текучесть снизится до <b>{r.breakEven === null ? 'недостижимо' : fmtPct(r.breakEven)}</b> или ниже. Ни одна политика не гарантирует удержания.
          </div>
        </Panel>
        <Panel title="Итог при разной текучести, млн UZS" prov="simulated">
          <Chart option={sens as never} height={330} />
          <div className="small muted">Зелёные столбцы — меры окупаются, красные — нет. Текущая текучесть по кейсу — 60%.</div>
        </Panel>
      </div>

      <Panel title="Если конкурент предложит многопрофильным +20% к зарплате" style={{ marginTop: 16 }} prov="assumption">
        <div className="grid" style={{ gridTemplateColumns: '300px minmax(0,1fr)', gap: 20 }}>
          <div className="stack" style={{ gap: 14 }}>
            <Slider label="Многопрофильных под угрозой" value={multiN} min={20} max={250} onChange={setMultiN} fmt={(v) => `${v} чел.`} />
            <Slider label="Адресная надбавка за навык" value={targeted} min={0} max={20} onChange={setTargeted} fmt={(v) => `${v}%`} />
            <div className="small muted">Сейчас многопрофильных {emps.filter(isMultiSkilled).length}; после плана обучения их станет больше — и стресс-тест важнее.</div>
          </div>
          <div>
            <table className="tbl">
              <thead><tr><th>Ответ компании</th><th className="r">Затраты в год, UZS</th><th>Комментарий</th></tr></thead>
              <tbody>
                <tr><td>Повысить всем многопрофильным на 20%</td><td className="r">{fmtUZS(comp.matchAll)}</td><td className="small muted">{multiN} × 4,5 млн × 12 × 20%</td></tr>
                <tr><td>Адресная надбавка {targeted}%</td><td className="r">{fmtUZS(comp.targetedCost)}</td><td className="small muted">+ график, карьерный путь, обучение — не только деньги</td></tr>
                {comp.scenarios.map((s) => (
                  <tr key={s.share}><td>Ничего не делать, уходит {Math.round(s.share * 100)}% (гипотеза)</td><td className="r">{fmtUZS(s.cost)}</td><td className="small muted">{s.lost} чел. × {fmtUZS(comp.replacement)} замены</td></tr>
                ))}
              </tbody>
            </table>
            <div className="small muted" style={{ marginTop: 10 }}>Заменить одного многопрофильного сотрудника стоит около {fmtUZS(comp.replacement)} UZS: найм, повторное обучение, адаптация и брак в пик.</div>
            <div className="row small faint" style={{ marginTop: 8 }}>Доли ухода — гипотетические сценарии, не прогноз. Не рекомендуем ограничительные условия, удержание документов или санкции — только прозрачные политики с проверкой человеком.</div>
          </div>
        </div>
      </Panel>
    </Page>
  )
}
