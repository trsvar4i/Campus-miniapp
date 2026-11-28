import { ArrowRight } from 'lucide-react'
import { useStore, usePlan } from '../store'
import { CASE, fmtN, fmtUZS, adjustedFTE, baselineDeptFTE } from '../engine/case'
import { leveling, seasonalSimplified, turnoverHidden } from '../engine/analytics'
import { totalCost } from '../engine/plan'
import { Page, Panel } from '../ui/kit'

export default function CaseAnswers() {
  const go = useStore((s) => s.go)
  const a = useStore((s) => s.a)
  const { plan: C } = usePlan('base')
  const { plan: B } = usePlan('seasonal')
  const A = leveling(), S = seasonalSimplified(), H = turnoverHidden()
  const QS = [
    {
      n: 1, w: 'Числовой анализ · 25%', q: 'Годовые затраты выравнивания и сезонного найма. Какие затраты не учтены?',
      a: <>Выравнивание до 600: <b>{fmtUZS(A.total)} UZS</b> (ФОТ 32,4 млрд + найм 0,558 млрд), из них {fmtUZS(A.idleCost)} оплачивают простой. Сезонный найм упрощённо: <b>{fmtUZS(S.total)} UZS</b>. Не учтено: замена ушедших при текучести 60% — ещё ≈ {fmtN(H.replacements)} наймов ({fmtUZS(H.cost)}), адаптация 3 недели, брак 4,5%, ожидание 55 мин. С этими статьями помесячная модель даёт {B ? fmtUZS(totalCost(B)) : '…'} UZS; Shojinka — {C ? fmtUZS(totalCost(C)) : '…'} UZS.</>,
      links: [['Экономика', '/app/finance'], ['Оптимизатор', '/app/optimizer']],
    },
    {
      n: 2, w: 'Глубина диагностики · 20%', q: 'Как отличить нехватку людей от неэффективности процессов?',
      a: <>Прямые измерения, а не опрос: хронометраж операций, ожидание по причинам (нет сырья, ждём печь, ждём упаковку), Yamazumi против такта. 55 минут ожидания в пик — это {fmtN((55 / 480) * 100, 1)}% смены: при 600 FTE ≈ {fmtN(600 * 55 / 480)} FTE тратится на ожидание. Если снизить до {a.waitTargetPeak} мин, пиковая потребность падает до {fmtN(adjustedFTE(600, 100, a))} FTE. Правило: если ожидание растёт вместе со штатом, это процесс; если операции стоят без людей при пустой очереди — нехватка.</>,
      links: [['Спрос и мощность', '/app/capacity']],
    },
    {
      n: 3, w: 'Числовой анализ', q: 'Разные сезонные уровни кондитерского и кулинарного цехов.',
      a: <>Кондитерский летом падает до 40%, кулинария — до 75%. Единственное разделение пика, совместимое с итогом 300 FTE: кондитерский {fmtN(baselineDeptFTE('conf', 11))}, кулинария {fmtN(baselineDeptFTE('cul', 11))}. В июле кондитерскому нужно {fmtN(baselineDeptFTE('conf', 6))} FTE, кулинарии — {fmtN(baselineDeptFTE('cul', 6))}. Кулинария <b>тоже падает</b> и не может принять всех высвобожденных кондитеров: переводы — точечный рычаг, а не решение.</>,
      links: [['Куда уходят часы', '/app/capacity/flows']],
    },
    {
      n: 4, w: 'Модель Shojinka · 25%', q: 'Конкретная модель: навыки, цеха, планировка, эксперты, гибкий резерв.',
      a: <>19 операций (9 кондитерских, 6 кулинарных, 4 общих); уровни 0–4; стажёр не считается квалифицированным. Сезонные закрывают только базовые операции, постоянные растут в квалифицированные — это и есть Shojinka. На каждой квалифицированной операции в смене — эксперт уровня 3+. Гибкий резерв: {C?.totals.reservePool ?? '…'} возвращающихся сезонных с удерживающей выплатой. Планировка: U-образные ячейки для смежных операций (сборка ↔ декор ↔ упаковка), чтобы многопрофильный оператор переходил без потерь.</>,
      links: [['Матрица навыков', '/app/skills/matrix'], ['Карта навыков', '/app/skills/map'], ['Расписание', '/app/schedule']],
    },
    {
      n: 5, w: 'Практическая реализуемость · 20%', q: 'Минимум три продуктивных способа использовать летнюю мощность.',
      a: <>1) Кросс-обучение к пику: {C?.totals.trained ?? '…'} квалификаций в апреле–сентябре в пределах мощности наставников. 2) Опережающее производство: заморозка полуфабрикатов до {Math.round(a.advanceShare * 100)}% спроса следующего месяца. 3) Кайдзен: {Math.round(a.kaizenShareOfIdle * 100)}% свободных часов на хронометраж и балансировку линии. 4) Разработка продуктов и поддержка ТО. 5) Переводы в кулинарию — только при реальной потребности.</>,
      links: [['Куда уходят часы', '/app/capacity/flows'], ['Обучение', '/app/training']],
    },
    {
      n: 6, w: 'Реализуемость + презентация', q: 'План на 12 месяцев и три категории KPI.',
      a: <>Дорожная карта: диагностика (мес. 1–2) → пилот расписания (3) → обучение и мобильность (4–7) → квалификации и стресс-тест (8–9) → пилот в пик и замер (10–12). KPI: <b>выполнение спроса</b>, <b>продуктивная загрузка</b> (обучение отдельно), <b>качество</b> (доля брака). Плюс многопрофильность, сезонный найм, ожидание, текучесть.</>,
      links: [['План внедрения и KPI', '/app/case/roadmap']],
    },
  ]
  return (
    <Page title="Ответы на вопросы кейса" lead="Шесть вопросов кейса SAFIA и где в системе посмотреть расчёт.">
      <div className="stack" style={{ gap: 14 }}>
        {QS.map((x) => (
          <Panel key={x.n}>
            <div className="grid" style={{ gridTemplateColumns: '32px minmax(0,1fr) 220px', gap: 18, alignItems: 'start' }}>
              <div style={{ width: 32, height: 32, borderRadius: 16, background: 'var(--surface-2)', display: 'grid', placeItems: 'center', fontWeight: 700 }}>{x.n}</div>
              <div>
                <h3 style={{ margin: '4px 0 8px', fontSize: 15 }}>{x.q}</h3>
                <div style={{ color: 'var(--text-2)', lineHeight: 1.6 }}>{x.a}</div>
              </div>
              <div className="stack">
                {x.links.map(([l, r]) => <button key={r} className="btn sm" onClick={() => go(r)} style={{ justifyContent: 'space-between' }}>{l} <ArrowRight size={13} /></button>)}
              </div>
            </div>
          </Panel>
        ))}
        <Panel title="Стресс-сценарии">
          <div className="grid g3 small">
            <div><b>Летний заказ +30%</b><div className="muted">Сценарий 3 в Лаборатории: резерв недоступен — решатель покрывает сверхурочными, переводами и сезонным наймом, без потери качества на квалифицированных операциях.</div></div>
            <div><b>Конкурент +20%</b><div className="muted">Экономика удержания: стоимость полного ответа против адресной надбавки и гипотетических потерь ({CASE.salary.toLocaleString('ru-RU')} UZS базовая зарплата).</div></div>
            <div><b>Дефицит навыка</b><div className="muted">Сценарий 6 + Genome «хрупкость»: какие операции зависят от 1–2 наставников и сколько стоит закрыть разрыв.</div></div>
          </div>
          <div className="row small faint" style={{ marginTop: 10 }}>Цифры кейса · сотрудники · расчёты модели.</div>
        </Panel>
      </div>
    </Page>
  )
}
