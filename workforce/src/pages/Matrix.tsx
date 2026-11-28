import { useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Download } from 'lucide-react'
import { useStore } from '../store'
import { DEPT_NAME, PEAK_SPLIT, fmtN, fmtPct, fmtUZS, MONTHS_FULL, type DeptId } from '../engine/case'
import { OPERATIONS, LEVEL_NAME, isMultiSkilled, skillCoverage, type Employee } from '../engine/synthetic'
import { Page, Panel, Seg, Slider, Kpi } from '../ui/kit'

const COLW = 46

export default function Matrix() {
  const emps = useStore((s) => s.employees)
  const editSkill = useStore((s) => s.editSkill)
  const a = useStore((s) => s.a)
  const go = useStore((s) => s.go)
  const [dept, setDept] = useState<'all' | DeptId>('all')
  const [q, setQ] = useState('')
  const [only, setOnly] = useState<'all' | 'multi' | 'single' | 'mentor'>('all')
  const [target, setTarget] = useState(35)

  const rows = useMemo(() => emps.filter((e) =>
    (dept === 'all' || e.dept === dept) &&
    (!q || e.name.toLowerCase().includes(q.toLowerCase()) || e.id.toLowerCase().includes(q.toLowerCase())) &&
    (only === 'all' || (only === 'multi' ? isMultiSkilled(e) : only === 'single' ? !isMultiSkilled(e) : Object.values(e.skills).some((l) => l >= 4)))
  ), [emps, dept, q, only])
  const ops = OPERATIONS.filter((o) => dept === 'all' || o.dept === dept || o.dept === 'shared')
  const cov = skillCoverage(emps, PEAK_SPLIT)
  const covOf = Object.fromEntries(cov.map((c) => [c.op.id, c]))

  const parent = useRef<HTMLDivElement>(null)
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parent.current, estimateSize: () => 30, overscan: 12 })

  const multi = emps.filter(isMultiSkilled).length
  const targetN = Math.round((target / 100) * emps.length)
  const add = Math.max(0, targetN - multi)
  const mentors = emps.filter((e) => Object.values(e.skills).some((l) => l >= 4)).length
  const perMonth = mentors * a.traineesPerMentor
  const monthsNeeded = Math.ceil(add / Math.max(1, perMonth))
  const ready = 3 + monthsNeeded // starting April

  const exportCsv = () => {
    const head = ['id', 'name', 'dept', ...OPERATIONS.map((o) => o.id)].join(',')
    const body = rows.map((e) => [e.id, e.name, e.dept, ...OPERATIONS.map((o) => e.skills[o.id] ?? 0)].join(',')).join('\n')
    const blob = new Blob(['﻿' + head + '\n' + body], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    Object.assign(document.createElement('a'), { href: url, download: 'skills-matrix-synthetic.csv' }).click()
    URL.revokeObjectURL(url)
  }

  return (
    <Page title="Матрица навыков" lead="Уровень каждого сотрудника по каждой операции. Нажмите на ячейку, чтобы изменить уровень." actions={<button className="btn" onClick={exportCsv}><Download /> CSV</button>}>
      <div className="kpis" style={{ marginBottom: 16 }}>
        <Kpi label="Умеют 2+ операции" value={`${multi}`} unit={`из ${emps.length}`} sub={`${fmtPct(multi / emps.length)} штата, как в кейсе`} prov="synthetic" />
        <Kpi label="Наставники" value={mentors} sub={`могут учить до ${perMonth} человек в месяц`} prov="synthetic" />
        <Kpi label="Сейчас учатся" value={emps.filter((e) => Object.values(e.skills).includes(1)).length} sub="пока не допущены к работе" prov="synthetic" />
        <Kpi label="Операций" value={OPERATIONS.length} sub="9 кондитерских, 6 кулинарных, 4 общих" prov="assumption" />
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px', alignItems: 'start' }}>
        <Panel pad={false}>
          <div className="row wrap" style={{ padding: 12, gap: 10, borderBottom: '1px solid var(--line)' }}>
            <input className="input" placeholder="Поиск по имени или ID" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
            <Seg value={dept} onChange={setDept} options={[{ v: 'all', l: 'Все' }, { v: 'conf', l: 'Кондитерский' }, { v: 'cul', l: 'Кулинария' }]} />
            <Seg value={only} onChange={setOnly} options={[{ v: 'all', l: 'Все' }, { v: 'multi', l: 'Многопроф.' }, { v: 'single', l: 'Одна операция' }, { v: 'mentor', l: 'Наставники' }]} />
            <span className="faint small">{rows.length} сотр.</span>
            <div className="row tiny wrap" style={{ width: '100%', gap: 10 }}>{[0, 1, 2, 3, 4].map((l) => <span key={l} className="row"><span className={`lv lv${l}`}>{l || '·'}</span>{LEVEL_NAME[l]}</span>)}</div>
          </div>
          <div className="scroll-x">
            <div style={{ minWidth: 220 + ops.length * COLW }}>
              <div className="row" style={{ gap: 0, borderBottom: '1px solid var(--line)', alignItems: 'flex-end', height: 150, overflow: 'hidden' }}>
                <div style={{ width: 220, padding: '0 12px 8px' }} className="label">Сотрудник</div>
                {ops.map((o) => (
                  <div key={o.id} style={{ width: COLW, height: 150, position: 'relative' }} title={`${o.name}: квалиф. ${covOf[o.id].qualified} из ${Math.round(covOf[o.id].required)} в пик`}>
                    <div style={{ position: 'absolute', bottom: 28, left: '50%', marginLeft: -8, height: 112, writingMode: 'vertical-rl', transform: 'rotate(180deg)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 11.5, lineHeight: '16px', color: o.tier === 'skilled' ? 'var(--text)' : 'var(--text-2)', fontWeight: o.tier === 'skilled' ? 650 : 500 }}>{o.name.replace(' (конд.)', '').replace(' (кул.)', '')}</div>
                    <div className="tiny num" style={{ position: 'absolute', bottom: 6, width: '100%', textAlign: 'center', color: covOf[o.id].coverage < 0.75 ? 'var(--crit)' : covOf[o.id].coverage < 1 ? 'var(--warn)' : 'var(--ok)' }}>{Math.round(covOf[o.id].coverage * 100)}%</div>
                  </div>
                ))}
              </div>
              <div ref={parent} style={{ height: 560, overflowY: 'auto' }}>
                <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
                  {virt.getVirtualItems().map((v) => {
                    const e = rows[v.index]
                    return <Row key={e.id} e={e} ops={ops.map((o) => o.id)} top={v.start} onEdit={editSkill} onOpen={() => go(`/app/people/${e.id}`)} />
                  })}
                </div>
              </div>
            </div>
          </div>
          <div className="small muted" style={{ padding: '10px 14px', borderTop: '1px solid var(--line)' }}>Процент под операцией — сколько людей из нужных в пик уже умеют её делать. Жирные операции сложные: сезонные новички их не закроют.</div>
        </Panel>
        <div className="stack" style={{ gap: 14 }}>
          <Panel title="Сколько стоит цель по 2+ операциям">
            <Slider label="Цель, % штата" value={target} min={12} max={70} onChange={setTarget} fmt={(v) => `${v}%`} />
            <table className="tbl" style={{ marginTop: 10 }}>
              <tbody>
                <tr><td className="muted">Нужно дообучить</td><td className="r"><b>{add}</b> чел.</td></tr>
                <tr><td className="muted">Часы обучения</td><td className="r">{fmtN(add * 60)} ч</td></tr>
                <tr><td className="muted">Часы наставников</td><td className="r">{fmtN(add * 18)} ч</td></tr>
                <tr><td className="muted">Стоимость курсов</td><td className="r">{fmtUZS(add * a.courseCost)} UZS</td></tr>
                <tr><td className="muted">Мощность наставников</td><td className="r">{perMonth}/мес</td></tr>
                <tr><td className="muted">Самая ранняя готовность</td><td className="r">{ready <= 11 ? MONTHS_FULL[ready] : <span style={{ color: 'var(--crit)' }}>позже пика</span>}</td></tr>
              </tbody>
            </table>
            
            <div className="small muted" style={{ marginTop: 10 }}>Кого именно учить — подбирает <a href="#/app/training">оптимизатор обучения</a>.</div>
          </Panel>
          <Panel title="Не хватает в пик" prov="synthetic">
            <div className="stack small">
              {cov.filter((c) => c.op.tier === 'skilled').sort((a, b) => a.coverage - b.coverage).map((c) => (
                <div key={c.op.id} className="row between">
                  <span>{c.op.name}</span>
                  <span className="num" style={{ color: c.coverage < 0.75 ? 'var(--crit)' : 'var(--text-2)' }}>−{fmtN(Math.max(0, c.required - c.qualified))} · наставн. {c.mentors}</span>
                </div>
              ))}
            </div>
            
          </Panel>
        </div>
      </div>
    </Page>
  )
}

function Row({ e, ops, top, onEdit, onOpen }: { e: Employee; ops: string[]; top: number; onEdit: (id: string, op: string, lv: number) => void; onOpen: () => void }) {
  return (
    <div className="row" style={{ position: 'absolute', top, left: 0, right: 0, height: 30, gap: 0, borderBottom: '1px solid var(--line)' }}>
      <button onClick={onOpen} style={{ width: 220, padding: '0 12px', border: 0, background: 'none', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12.5 }}>
        <span>{e.name}</span> <span className="faint tiny">{e.id} · {DEPT_NAME[e.dept].slice(0, 4)}.</span>
      </button>
      {ops.map((o) => {
        const lv = e.skills[o] ?? 0
        return (
          <div key={o} style={{ width: COLW, display: 'grid', placeItems: 'center' }}>
            <button className={`lv lv${lv}`} style={{ border: o === e.primary ? '1px solid var(--accent)' : 0, cursor: 'pointer' }} onClick={() => onEdit(e.id, o, (lv + 1) % 5)} title={`${LEVEL_NAME[lv]} → клик: ${LEVEL_NAME[(lv + 1) % 5]}`}>
              {lv || '·'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
