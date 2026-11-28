import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { useStore } from '../store'
import { useMarket, matchScore, DEFAULT_W, type Weights } from '../market'
import { DEPT_NAME, fmtN, fmtUZS } from '../engine/case'
import { OP } from '../engine/synthetic'
import { Page, Panel, Slider } from '../ui/kit'

export default function Market() {
  const { list, set } = useMarket()
  const emps = useStore((s) => s.employees)
  const log = useStore((s) => s.log)
  const role = useStore((s) => s.role)
  const [sel, setSel] = useState(list[0].id)
  const [w, setW] = useState<Weights>(DEFAULT_W)
  const o = list.find((x) => x.id === sel)!
  const cands = useMemo(() => emps.map((e) => ({ e, m: matchScore(e, o, w) })).filter((x) => x.m.ok).sort((a, b) => b.m.score - a.m.score).slice(0, 12), [emps, o, w])
  const blocked = useMemo(() => emps.filter((e) => (e.skills[o.op] ?? 0) >= 1 && !matchScore(e, o, w).ok).length, [emps, o, w])

  const approve = (id: string) => {
    set(list.map((x) => (x.id === o.id ? { ...x, approved: [...new Set([...x.approved, id])], status: x.approved.length + 1 >= Math.ceil(x.hours / 40) ? 'filled' : x.status } : x)))
    log(`Одобрено участие ${id} в «${o.title}»`)
  }
  return (
    <Page title="Внутренние задачи" lead="Задачи для сотрудников со свободными часами и подходящие кандидаты.">
      <div className="grid" style={{ gridTemplateColumns: '340px minmax(0,1fr)', alignItems: 'start' }}>
        <div className="stack" style={{ gap: 10 }}>
          {list.map((x) => (
            <button key={x.id} className="panel" onClick={() => setSel(x.id)} style={{ padding: 12, textAlign: 'left', cursor: 'pointer', borderColor: x.id === sel ? 'var(--accent)' : undefined }}>
              <div className="row between"><b style={{ fontSize: 13 }}>{x.title}</b><span className={`badge ${x.priority === 'высокий' ? 'tag-warn' : ''}`}>{x.priority}</span></div>
              <div className="small muted">{DEPT_NAME[x.dept]} · {OP[x.op].name} · {x.hours} ч · {x.months}</div>
              <div className="row tiny" style={{ marginTop: 6, gap: 8 }}>
                <span className="faint">интерес {x.interested.length}</span><span className="faint">одобрено {x.approved.length}</span>
                {x.status === 'filled' && <span className="badge tag-ok">укомплектовано</span>}
              </div>
            </button>
          ))}
        </div>
        <div className="stack" style={{ gap: 14 }}>
          <Panel title={o.title} prov="synthetic">
            <div className="grid g4 small">
              <div><div className="faint">Требование</div>{OP[o.op].name}, уровень ≥ 2</div>
              <div><div className="faint">Руководитель</div>{o.supervisor}</div>
              <div><div className="faint">Безопасность</div>{o.safety}</div>
              <div><div className="faint">Доплата</div>{o.bonus ? `${fmtUZS(o.bonus)} UZS` : '—'}</div>
            </div>
            <div className="sep" />
            <div className="label" style={{ marginBottom: 8 }}>Веса подбора — настраиваемые</div>
            <div className="grid g5">
              <Slider label="Навык" value={w.skill} min={0} max={60} onChange={(v) => setW({ ...w, skill: v })} />
              <Slider label="Доступность" value={w.avail} min={0} max={40} onChange={(v) => setW({ ...w, avail: v })} />
              <Slider label="Ценность" value={w.value} min={0} max={40} onChange={(v) => setW({ ...w, value: v })} />
              <Slider label="Предпочтения" value={w.pref} min={0} max={40} onChange={(v) => setW({ ...w, pref: v })} />
              <Slider label="Цена перевода" value={w.move} min={0} max={40} onChange={(v) => setW({ ...w, move: v })} />
            </div>
          </Panel>
          <Panel title={`Подходящие кандидаты · ${cands.length}`} pad={false} right={<span className="faint small">недопущены: {blocked}</span>}>
            <table className="tbl">
              <thead><tr><th>Сотрудник</th><th>Цех</th><th className="r">Навык</th><th className="r">Доступн.</th><th className="r">Ценность</th><th className="r">Предпочт.</th><th className="r">Перевод</th><th className="r">Итог</th><th /></tr></thead>
              <tbody>{cands.map(({ e, m }) => (
                <tr key={e.id}>
                  <td><a href={`#/app/people/${e.id}`}>{e.name}</a> <span className="faint tiny">{e.id}</span>{o.interested.includes(e.id) && <span className="badge tag-train" style={{ marginLeft: 4 }}>интерес</span>}</td>
                  <td className="muted">{DEPT_NAME[e.dept]}</td>
                  {(['skill', 'avail', 'value', 'pref', 'move'] as const).map((k) => <td key={k} className="r num muted">{fmtN(m.parts[k])}</td>)}
                  <td className="r num"><b>{fmtN(m.score)}</b></td>
                  <td className="r">{o.approved.includes(e.id) ? <span className="badge tag-ok">одобрен</span> : <button className="btn sm" disabled={role === 'employee'} onClick={() => approve(e.id)}><Check size={13} /> Одобрить</button>}</td>
                </tr>
              ))}</tbody>
            </table>
            <div className="small faint" style={{ padding: '8px 14px 12px' }}>
              MatchScore = навык + доступность + операционная ценность + предпочтение − стоимость перевода. Это оценка соответствия задаче, а не общая оценка сотрудника. Поток: создание → кандидаты → интерес сотрудника → одобрение руководителя → расписание → выполнение → обратная связь.
            </div>
          </Panel>
          <div className="row small faint">Возможности — примеры для демонстрации.</div>
        </div>
      </div>
    </Page>
  )
}
