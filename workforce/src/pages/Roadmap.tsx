import { useState } from 'react'
import { usePlan, useStore } from '../store'
import { CASE, fmtPct, fmtN } from '../engine/case'
import { isMultiSkilled } from '../engine/synthetic'
import { Page, Panel, Kpi } from '../ui/kit'

const PHASES = [
  { m: [1, 1], t: 'Диагностика', items: ['Базовая оценка, инвентаризация штата', 'Карта операций', 'Хронометраж: ожидание по причинам', 'Владельцы данных'], owner: 'Директор по производству', budget: 60, deps: '—', res: '2 инженера-технолога, HR-аналитик', del: 'Карта операций, база хронометража', risk: 'Сопротивление замерам', acc: 'Хронометраж ≥ 80% операций' },
  { m: [2, 2], t: 'Матрица навыков', items: ['Верифицированная матрица 420 чел.', 'Узкие места', 'Стандарты квалификации', 'Базовые KPI'], owner: 'HR + мастера цехов', budget: 40, deps: 'Мес. 1', res: 'Мастера цехов', del: 'Матрица в Workforce OS', risk: 'Завышенные самооценки', acc: 'Каждый уровень ≥ 2 подтверждён практикой' },
  { m: [3, 3], t: 'Пилот расписания', items: ['Оптимизатор на одном цехе', 'Проверка допущений', 'Учёт доступности сотрудников'], owner: 'Начальник кулинарного цеха', budget: 80, deps: 'Мес. 2', res: 'Workforce OS, планировщик', del: 'Опубликованные графики 4 недели', risk: 'Недоверие к модели', acc: '0 жёстких нарушений, публикация за 14 дней' },
  { m: [4, 5], t: 'Кросс-обучение', items: ['Старт адресного обучения', 'Внутренняя мобильность', 'Подготовка наставников'], owner: 'SAFIA Campus', budget: 180, deps: 'Мес. 2–3', res: 'Наставники уровня 4', del: 'План обучения по месяцам', risk: 'Нехватка наставников', acc: '≥ 90% аттестаций с первой попытки' },
  { m: [6, 7], t: 'Летняя мощность', items: ['Использование свободных часов', 'Кайдзен-проекты', 'Проверка межцеховых переводов'], owner: 'Lean-офис', budget: 120, deps: 'Мес. 4', res: 'Кайдзен-команды', del: 'Сбалансированные линии', risk: 'Летние отпуска', acc: 'Ожидание −30% на пилотной линии' },
  { m: [8, 9], t: 'Готовность к пику', items: ['Завершение квалификаций', 'План пикового штата', 'Стресс-тест устойчивости', 'Договоры с резервом'], owner: 'Директор по персоналу', budget: 90, deps: 'Мес. 4–7', res: 'Пул резерва', del: 'Утверждённый план Окт–Мар', risk: 'Резерв не вернётся', acc: 'P5 выполнения ≥ 95% в стресс-тесте' },
  { m: [10, 12], t: 'Пилот в пик', items: ['Исполнение в пик', 'Замер фактических результатов', 'Финансовый эффект', 'Уточнение модели и масштабирование'], owner: 'Генеральный директор', budget: 100, deps: 'Всё выше', res: 'Все цеха', del: 'Отчёт: факт против модели', risk: 'Спрос выше прогноза', acc: 'Сравнение факта с планом по 3 KPI' },
]

export default function Roadmap() {
  const [open, setOpen] = useState(0)
  const { plan } = usePlan('base')
  const emps = useStore((s) => s.employees)
  const ph = PHASES[open]
  return (
    <Page title="План внедрения и KPI" lead="Внедрение за 12 месяцев. Нажмите на этап, чтобы увидеть детали.">
      <Panel>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 4 }}>
          {Array.from({ length: 12 }, (_, i) => <div key={i} className="tiny faint" style={{ textAlign: 'center' }}>Мес. {i + 1}</div>)}
          {PHASES.map((p, i) => (
            <button key={p.t} onClick={() => setOpen(i)} style={{ gridColumn: `${p.m[0]} / ${p.m[1] + 1}`, padding: '10px 10px', borderRadius: 5, border: '1px solid', borderColor: i === open ? 'var(--accent)' : 'var(--line)', background: i === open ? 'var(--accent-soft)' : 'var(--surface-2)', textAlign: 'left', cursor: 'pointer' }}>
              <b style={{ fontSize: 12.5 }}>{p.t}</b>
              <div className="tiny faint">{p.budget} млн UZS</div>
            </button>
          ))}
        </div>
      </Panel>
      <Panel title={`${ph.t} · месяц ${ph.m[0]}${ph.m[1] !== ph.m[0] ? `–${ph.m[1]}` : ''}`} style={{ marginTop: 16 }} prov="target">
        <div className="grid g3">
          <div><div className="label">Работы</div>{ph.items.map((x) => <div key={x} className="small" style={{ padding: '3px 0' }}>· {x}</div>)}</div>
          <table className="tbl"><tbody>
            <tr><td className="muted">Владелец</td><td>{ph.owner}</td></tr>
            <tr><td className="muted">Бюджет</td><td>{ph.budget} млн UZS <span className="faint">(оценка)</span></td></tr>
            <tr><td className="muted">Зависимости</td><td>{ph.deps}</td></tr>
            <tr><td className="muted">Ресурсы</td><td>{ph.res}</td></tr>
          </tbody></table>
          <table className="tbl"><tbody>
            <tr><td className="muted">Результат</td><td>{ph.del}</td></tr>
            <tr><td className="muted">Риск</td><td>{ph.risk}</td></tr>
            <tr><td className="muted">Приёмка</td><td><b>{ph.acc}</b></td></tr>
          </tbody></table>
        </div>
      </Panel>

      <div className="section-title">Как измерять результат: три главных показателя</div>
      <div className="grid g3">
        <Panel title="1 · Выполнение спроса">
          <div className="small muted">Сколько заказов выполнено из тех, что нужно было выполнить.</div>
          <div className="kpis k5" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 10 }}>
            <Kpi label="План (модель)" value={plan ? fmtPct(plan.totals.fulfillment, 1) : '…'} prov="simulated" />
            <Kpi label="Факт" value="—" sub="после пилота" prov="measured" />
          </div>
        </Panel>
        <Panel title="2 · Продуктивная загрузка">
          <div className="small muted">Какая доля рабочих часов ушла на производство, а не на простои.</div>
          <div className="small muted" style={{ marginTop: 8 }}>Часы обучения <b>исключены</b> из знаменателя и отражаются отдельно. Текущий пик: ожидание {CASE.waitPeakMin} мин из 480 → загрузка ≤ {fmtPct((480 - 55) / 480)}.</div>
        </Panel>
        <Panel title="3 · Качество">
          <div className="small muted">Доля брака среди проверенной продукции.</div>
          <div className="small muted" style={{ marginTop: 8 }}>Опытные {fmtPct(CASE.defectExperienced, 1)}, новички {fmtPct(CASE.defectNew, 1)} (кейс). Цель: новички не работают на квалифицированных операциях без аттестации.</div>
        </Panel>
      </div>
      <Panel title="Дополнительные показатели" style={{ marginTop: 16 }} pad={false}>
        <table className="tbl">
          <thead><tr><th>Показатель</th><th className="r">Сейчас</th><th className="r">Модель</th><th className="r">Цель</th><th>Тип</th></tr></thead>
          <tbody>
            <tr><td>Многопрофильные</td><td className="r">12%</td><td className="r">{fmtPct(emps.filter(isMultiSkilled).length / emps.length)}</td><td className="r">35% к пику, 60% за 2–3 сезона</td><td></td></tr>
            <tr><td>Сезонных наймов в год</td><td className="r">≈180 + замены</td><td className="r">{plan?.totals.hires ?? '…'}</td><td className="r">−70%</td><td></td></tr>
            <tr><td>Ожидание в пик, мин/смену</td><td className="r">55</td><td className="r">—</td><td className="r">35</td><td></td></tr>
            <tr><td>Текучесть сезонных за 3 мес.</td><td className="r">60%</td><td className="r">—</td><td className="r">≤ 35%</td><td></td></tr>
            <tr><td>Операции с дублёром</td><td className="r">—</td><td className="r">см. Устойчивость</td><td className="r">100% квалифицированных</td><td></td></tr>
            <tr><td>Свободные FTE-мес летом</td><td className="r">≈{fmtN(120 * 5)}</td><td className="r">{plan ? fmtN(plan.totals.idleFTEMonths) : '…'}</td><td className="r">направлены на обучение/кайдзен</td><td></td></tr>
          </tbody>
        </table>
      </Panel>
    </Page>
  )
}
