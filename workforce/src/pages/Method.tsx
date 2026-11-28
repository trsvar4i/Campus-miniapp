import { useStore, usePlan } from '../store'
import { CASE, ASSUMPTION_META, DEFAULT_ASSUMPTIONS, MONTHS, PEAK_SPLIT, fmtN, type Assumptions } from '../engine/case'
import { Page, Panel } from '../ui/kit'

export default function Method() {
  const a = useStore((s) => s.a)
  const setA = useStore((s) => s.setA)
  const { plan } = usePlan()
  const official: [string, string][] = [
    ['Постоянный штат', '420'], ['Пиковая потребность', '600 FTE'], ['Репрезент. низкий сезон', '300 FTE'], ['Пиковый дефицит', '180 FTE'],
    ['Неиспользуемая мощность летом', '120 FTE'], ['Сезонный найм', '≈180 чел.'], ['Многопрофильные', '12%'], ['Средняя зарплата', '4 500 000 UZS/мес'],
    ['Реклама вакансии', '600 000 UZS'], ['Онбординг', '2 500 000 UZS'], ['Текучесть сезонных', '60% за 3 мес.'], ['Выход на полную выработку', '3 недели'],
    ['Брак: опытные / новички', '1,5% / 4,5%'], ['Ожидание: пик / спад', '55 / 20 мин на смену'], ['Индексы спроса', CASE.demandIndex.map((x, i) => `${MONTHS[i]} ${x}`).join(' · ')],
    ['Кондитерский: пик / спад', '100 / 40'], ['Кулинария: пик / спад', '100 / 75'],
  ]
  return (
    <Page title="Методология" lead="Откуда взяты цифры и какие допущения можно поменять.">
      <div className="grid g2">
        <Panel title="Данные кейса" pad={false} prov="official">
          <table className="tbl"><tbody>{official.map(([k, v]) => <tr key={k}><td className="muted">{k}</td><td className="r">{v}</td></tr>)}</tbody></table>
        </Panel>
        <Panel title="Как выведены цифры" prov="simulated">
          <div className="stack small">
            <div><b>Потребность цеха</b><div className="formula">FTE(d, m) = Пик(d) × [спад(d) + (100 − спад(d)) × (индекс(m) − 50) / 50] / 100</div></div>
            <div><b>Разделение пика</b> — единственное, при котором индексы цехов дают ровно 300 FTE:<div className="formula">{`0,40·c + 0,75·(600 − c) = 300  ⇒  c = ${fmtN(PEAK_SPLIT.conf, 2)}, кулинария ${fmtN(PEAK_SPLIT.cul, 2)}`}</div></div>
            <div><b>Июль</b>: 600 × 0,45 = 270 FTE → 150 свободно (линейная модель). Репрезентативные 120 FTE кейса соответствуют июню и августу (индекс 50).</div>
            <div><b>Текучесть</b>: 60% за 3 мес. ⇒ r = 1 − 0,4^(1/3) = {fmtN((1 - Math.pow(0.4, 1 / 3)) * 100, 1)}% в месяц.</div>
            <div><b>Адаптация</b>: линейный выход на норму за 3 недели ⇒ потеря 1,5 недели ≈ 0,35 FTE-мес на новичка.</div>
            <div><b>Кайдзен</b>: FTE' = FTE × (480 − ожидание) / (480 − целевое ожидание). Работа та же — меньше потерянных минут.</div>
            <div><b>Расхождение кейса</b>: «выравнивание до 600» предполагает 180 дополнительных постоянных, а штат — 420. Обе базы посчитаны отдельно.</div>
          </div>
        </Panel>
      </div>
      <Panel title="Допущения — можно менять" style={{ marginTop: 16 }} pad={false} prov="assumption" right={<button className="btn sm ghost" onClick={() => (Object.keys(DEFAULT_ASSUMPTIONS) as (keyof Assumptions)[]).forEach((k) => setA(k, DEFAULT_ASSUMPTIONS[k]))}>Сбросить</button>}>
        <table className="tbl">
          <thead><tr><th>Параметр</th><th className="r">Значение</th><th>Единица</th><th>Комментарий</th></tr></thead>
          <tbody>{(Object.keys(ASSUMPTION_META) as (keyof Assumptions)[]).map((k) => (
            <tr key={k}>
              <td>{ASSUMPTION_META[k].label}</td>
              <td className="r"><input className="input num" style={{ width: 130, textAlign: 'right', height: 28 }} type="number" step="any" value={a[k]} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setA(k, v) }} /></td>
              <td className="muted small">{ASSUMPTION_META[k].unit}</td>
              <td className="muted small">{ASSUMPTION_META[k].note}{a[k] !== DEFAULT_ASSUMPTIONS[k] && <span className="badge tag-warn" style={{ marginLeft: 6 }}>изменено</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      </Panel>
      <div className="grid g3" style={{ marginTop: 16 }}>
        <Panel title="Проверки текущего плана">
          {plan ? plan.checks.map((c) => <div className="check" key={c.name}><span className="dot" style={{ background: c.ok ? 'var(--ok)' : 'var(--crit)' }} /><div><b className="small">{c.name}</b><div className="small muted">{c.detail}</div></div></div>) : <div className="small muted">Считается…</div>}
        </Panel>
        <Panel title="Чего система не делает">
          <div className="stack small muted">
            <div>· Нет защищённых признаков: пол, возраст, национальность, религия, здоровье не хранятся.</div>
            <div>· Нет биометрии, скрытого мониторинга и оценок личности.</div>
            <div>· Модель не увольняет и не наказывает; кадровые решения — только человеком.</div>
            <div>· Вечерние смены распределяются равномерно (минимизация максимума).</div>
            <div>· Учитываются предпочтения смен, отгулы, ограничения по договору.</div>
            <div>· Сотрудник видит свою карточку и может оспорить запись.</div>
          </div>
        </Panel>
        <Panel title="Ограничения">
          <div className="stack small muted">
            <div>· Сотрудники синтетические; реальных данных SAFIA нет.</div>
            <div>· Доли операций, стоимость брака, удерживающие выплаты — допущения.</div>
            <div>· Трудовые нормы РУз (сверхурочные, отдых) должны быть проверены юристом.</div>
            <div>· Прогноз спроса — сценарий по 12 индексам, а не статистическая модель: истории недостаточно.</div>
            <div>· Решатель HiGHS работает в браузере (WebAssembly); серверная часть, Telegram-бот и мини-приложение — следующий этап.</div>
          </div>
          <div className="row small" style={{ marginTop: 10 }}></div>
        </Panel>
      </div>
    </Page>
  )
}
