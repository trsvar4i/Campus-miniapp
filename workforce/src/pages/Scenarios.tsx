import { useMemo, useState } from 'react'
import { Copy, Archive, Check } from 'lucide-react'
import { useStore, usePlan, type Scenario } from '../store'
import { MONTHS, fmtN, fmtPct, fmtUZS, DEPTS } from '../engine/case'
import { totalCost, LEVER_NAME, type Levers, type PlanResult } from '../engine/plan'
import { requiredByMonth } from '../engine/analytics'
import { Page, Panel, Switch, Slider, Spinner, SolverStatus } from '../ui/kit'

export default function Scenarios() {
  const all = useStore((s) => s.scenarios)
  const scenarios = useMemo(() => all.filter((x) => !x.archived), [all])
  const activeId = useStore((s) => s.activeId)
  const set = useStore((s) => s.set)
  const upsert = useStore((s) => s.upsertScenario)
  const log = useStore((s) => s.log)
  const [left, setLeft] = useState('seasonal')
  const [right, setRight] = useState(activeId === 'seasonal' ? 'base' : activeId)
  const [edit, setEdit] = useState<Scenario | null>(null)

  const duplicate = (s: Scenario) => {
    const n: Scenario = { ...structuredClone(s), id: `u${Date.now().toString(36)}`, name: `${s.name} (копия)`, preset: false, note: 'Пользовательский сценарий' }
    upsert(n)
    setEdit(n)
    log(`Создан сценарий «${n.name}»`)
  }

  return (
    <Page title="Сценарии" lead="Готовые сценарии из кейса и свои. Выберите два, чтобы сравнить.">
      <Panel pad={false} style={{ marginBottom: 16 }}>
        <table className="tbl">
          <thead><tr><th style={{ paddingLeft: 18 }}>Сценарий</th><th>Что меняется</th><th /></tr></thead>
          <tbody>
            {scenarios.map((s) => (
              <tr key={s.id}>
                <td style={{ paddingLeft: 18, fontWeight: 600, whiteSpace: 'nowrap' }}>{s.name.replace(/^Сценарий \d · /, '')}</td>
                <td className="muted">{s.note}</td>
                <td className="r" style={{ paddingRight: 18, whiteSpace: 'nowrap' }}>
                  {s.id === activeId ? <span className="badge tag-ok" style={{ marginRight: 8 }}><Check size={12} /> выбран</span> : <button className="btn sm" style={{ marginRight: 6 }} onClick={() => set({ activeId: s.id })}>Выбрать</button>}
                  <button className="btn sm ghost" onClick={() => duplicate(s)} title="Скопировать и изменить"><Copy size={13} /> Копия</button>
                  {!s.preset && <button className="btn sm ghost" onClick={() => setEdit(s)}>Изменить</button>}
                  {!s.preset && <button className="btn sm ghost" onClick={() => upsert({ ...s, archived: true })} title="Убрать в архив"><Archive size={13} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      {edit && <Editor s={edit} onSave={(s) => { upsert(s); setEdit(null); set({ activeId: s.id }); log(`Сохранён сценарий «${s.name}»`) }} onCancel={() => setEdit(null)} />}

      <Panel title="Сравнить два сценария" right={
        <div className="row">
          <select className="select" value={left} onChange={(e) => setLeft(e.target.value)}>{scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <span className="faint">vs</span>
          <select className="select" value={right} onChange={(e) => setRight(e.target.value)}>{scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </div>
      }>
        <Compare a={left} b={right} />
      </Panel>
    </Page>
  )
}

function Compare({ a, b }: { a: string; b: string }) {
  const A = usePlan(a).plan
  const B = usePlan(b).plan
  if (!A || !B) return <Spinner />
  const peakSkill = (p: PlanResult) => DEPTS.reduce((s, d) => s + p.months[11].dept[d].skilledPool, 0)
  const rows: [string, (p: PlanResult) => number, (v: number) => string, 'low' | 'high'][] = [
    ['Годовые затраты на персонал', (p) => totalCost(p), (v) => `${fmtUZS(v)} UZS`, 'low'],
    ['Выполнение спроса', (p) => p.totals.fulfillment, (v) => fmtPct(v, 1), 'high'],
    ['Невыполнено, FTE-мес', (p) => p.totals.unmetFTEMonths, (v) => fmtN(v, 1), 'low'],
    ['Новых наймов', (p) => p.totals.hires, (v) => fmtN(v), 'low'],
    ['Пик сезонных + резерв', (p) => p.totals.peakSeasonal, (v) => fmtN(v), 'low'],
    ['Гибкий резерв', (p) => p.totals.reservePool, (v) => fmtN(v), 'high'],
    ['Сверхурочные, FTE-мес', (p) => p.totals.overtimeFTEMonths, (v) => fmtN(v, 1), 'low'],
    ['Обучено', (p) => p.totals.trained, (v) => fmtN(v), 'high'],
    ['Квалифицированных в декабре', peakSkill, (v) => fmtN(v), 'high'],
    ['Потери от брака, UZS', (p) => p.costs.defects, (v) => fmtUZS(v), 'low'],
    ['Простой, FTE-мес', (p) => p.totals.idleFTEMonths, (v) => fmtN(v), 'low'],
    ['Потребность после кайдзена, FTE-мес', (p) => p.totals.requiredFTEMonths, (v) => fmtN(v), 'low'],
  ]
  return (
    <>
      <div className="row between small" style={{ marginBottom: 8 }}>
        <SolverStatus status={A.status} valid={A.valid} />
        <SolverStatus status={B.status} valid={B.valid} />
      </div>
      <table className="tbl">
        <thead><tr><th>Показатель</th><th className="r">Слева</th><th className="r">Справа</th><th className="r">Разница</th></tr></thead>
        <tbody>
          {rows.map(([n, f, fmt, better]) => {
            const x = f(A), y = f(B), d = y - x
            const good = Math.abs(d) < 1e-6 ? null : (better === 'low' ? d < 0 : d > 0)
            return <tr key={n}><td>{n}</td><td className="r">{fmt(x)}</td><td className="r">{fmt(y)}</td><td className="r" style={{ color: good === null ? 'var(--text-3)' : good ? 'var(--ok)' : 'var(--crit)' }}>{good === null ? '—' : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`}</td></tr>
          })}
        </tbody>
      </table>
      <div className="small muted" style={{ marginTop: 8 }}>Зелёным — где правый сценарий лучше, красным — где хуже.</div>
    </>
  )
}

function Editor({ s, onSave, onCancel }: { s: Scenario; onSave: (s: Scenario) => void; onCancel: () => void }) {
  const [x, setX] = useState<Scenario>(structuredClone(s))
  const req = requiredByMonth(x.demandIndex)
  return (
    <Panel title="Редактор сценария" style={{ marginBottom: 16 }} right={<div className="row"><button className="btn sm ghost" onClick={onCancel}>Отмена</button><button className="btn sm primary" onClick={() => onSave(x)}>Сохранить и пересчитать</button></div>}>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)', gap: 22 }}>
        <div>
          <input className="input" value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} style={{ width: '100%', marginBottom: 12 }} />
          <div className="label" style={{ marginBottom: 6 }}>Индекс спроса по месяцам (кейс: 85 80 100 70 60 50 45 50 70 80 90 100)</div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(6, 1fr)', gap: 12 }}>
            {MONTHS.map((m, i) => (
              <Slider key={m} label={<>{m} <span className="faint">· {fmtN(req[i])} FTE</span></>} value={x.demandIndex[i]} min={30} max={140} onChange={(v) => { const d = [...x.demandIndex]; d[i] = v; setX({ ...x, demandIndex: d }) }} />
            ))}
          </div>
          <div className="grid g3" style={{ marginTop: 16 }}>
            <Slider label="Доступность штата" value={Math.round(x.availability * 100)} min={70} max={100} onChange={(v) => setX({ ...x, availability: v / 100 })} fmt={(v) => `${v}%`} />
            <Slider label="Потеря квалиф. (конд.)" value={x.skillLoss.conf ?? 0} min={0} max={40} onChange={(v) => setX({ ...x, skillLoss: { ...x.skillLoss, conf: v } })} />
            <Slider label="Мощность оборудования (конд.)" value={Math.round((x.capacityFactor.conf ?? 1) * 100)} min={60} max={100} onChange={(v) => setX({ ...x, capacityFactor: { ...x.capacityFactor, conf: v / 100 } })} fmt={(v) => `${v}%`} />
          </div>
        </div>
        <div className="stack" style={{ gap: 10 }}>
          <div className="label">Рычаги</div>
          {(Object.keys(LEVER_NAME) as (keyof Levers)[]).map((k) => <Switch key={k} checked={x.levers[k]} onChange={(v) => setX({ ...x, levers: { ...x.levers, [k]: v } })} label={LEVER_NAME[k]} />)}
          <div className="small faint">Зарплата, стоимость найма и прочие допущения — общие для всех сценариев, меняются в «Методологии».</div>
        </div>
      </div>
    </Panel>
  )
}
