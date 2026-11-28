import { useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Download, X, Check, Minus } from 'lucide-react'
import { useStore } from '../store'
import { DEPT_NAME, MONTHS_FULL, fmtN, type DeptId } from '../engine/case'
import { OP, OPERATIONS, LEVEL_NAME, isMultiSkilled, qualifiedOps, eligibility, opsForDept, type Employee } from '../engine/synthetic'
import { DAYS, SHIFT_NAME } from '../engine/schedule'
import { Page, Panel, Seg } from '../ui/kit'

type Sort = 'id' | 'name' | 'skills' | 'exp' | 'expiry'
type Group = 'none' | 'dept' | 'primary' | 'shifts'

export default function People() {
  const emps = useStore((s) => s.employees)
  const route = useStore((s) => s.route)
  const go = useStore((s) => s.go)
  const [q, setQ] = useState('')
  const [dept, setDept] = useState<'all' | DeptId>('all')
  const [sort, setSort] = useState<Sort>('id')
  const [group, setGroup] = useState<Group>('none')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const openId = route.split('/')[3]
  const open = emps.find((e) => e.id === openId)

  const list = useMemo(() => {
    const ql = q.toLowerCase()
    const f = emps.filter((e) => (dept === 'all' || e.dept === dept) && (!ql || e.name.toLowerCase().includes(ql) || e.id.toLowerCase().includes(ql) || OP[e.primary].name.toLowerCase().includes(ql)))
    const key: Record<Sort, (e: Employee) => string | number> = { id: (e) => e.id, name: (e) => e.name, skills: (e) => -qualifiedOps(e).length, exp: (e) => -e.experience, expiry: (e) => e.sanitaryExpiry }
    f.sort((a, b) => (key[sort](a) < key[sort](b) ? -1 : key[sort](a) > key[sort](b) ? 1 : 0))
    if (group === 'none') return f.map((e) => ({ e }))
    const g = (e: Employee) => (group === 'dept' ? DEPT_NAME[e.dept] : group === 'primary' ? OP[e.primary].name : e.shifts === 'any' ? 'Любая смена' : e.shifts === 'morning' ? 'Только утро' : 'Только вечер')
    const by = new Map<string, Employee[]>()
    for (const e of f) by.set(g(e), [...(by.get(g(e)) ?? []), e])
    return [...by].flatMap(([h, xs]) => [{ h: `${h} · ${xs.length}` }, ...xs.map((e) => ({ e }))])
  }, [emps, q, dept, sort, group])

  const parent = useRef<HTMLDivElement>(null)
  const virt = useVirtualizer({ count: list.length, getScrollElement: () => parent.current, estimateSize: () => 38, overscan: 10 })
  const today = '2026-11-28'

  const exportCsv = () => {
    const pick = sel.size ? emps.filter((e) => sel.has(e.id)) : list.flatMap((x) => ('e' in x && x.e ? [x.e] : []))
    const head = 'id,name,dept,primary,qualified_ops,experience,contract_hours,shifts,mobility,sanitary_expiry'
    const body = pick.map((e) => [e.id, e.name, e.dept, e.primary, qualifiedOps(e).join('|'), e.experience, e.contractHours, e.shifts, e.mobility, e.sanitaryExpiry].join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['﻿' + head + '\n' + body], { type: 'text/csv' }))
    Object.assign(document.createElement('a'), { href: url, download: 'employees-synthetic.csv' }).click()
    URL.revokeObjectURL(url)
  }
  const cols = '40px 70px minmax(200px,1.3fr) 120px minmax(160px,1.4fr) 80px 90px 80px 90px 110px'

  return (
    <Page title="Сотрудники" lead="420 вымышленных сотрудников для демонстрации. Нажмите на строку, чтобы открыть карточку." actions={<button className="btn" onClick={exportCsv}><Download /> Скачать CSV {sel.size ? `(${sel.size})` : ''}</button>}>
      <Panel pad={false}>
        <div className="row wrap" style={{ padding: 12, gap: 10, borderBottom: '1px solid var(--line)' }}>
          <input className="input" placeholder="Поиск: имя, ID, операция" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
          <Seg value={dept} onChange={setDept} options={[{ v: 'all', l: 'Все' }, { v: 'conf', l: 'Кондитерский' }, { v: 'cul', l: 'Кулинария' }]} />
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="id">Сортировка: ID</option><option value="name">Имя</option><option value="skills">Число квалификаций</option><option value="exp">Стаж</option><option value="expiry">Срок санкнижки</option>
          </select>
          <select className="select" value={group} onChange={(e) => setGroup(e.target.value as Group)}>
            <option value="none">Без группировки</option><option value="dept">По цеху</option><option value="primary">По основной операции</option><option value="shifts">По доступности смен</option>
          </select>
          <span className="faint small">{list.filter((x) => 'e' in x).length} сотр. {sel.size > 0 && `· выбрано ${sel.size}`}</span>
          {sel.size > 0 && <button className="btn sm ghost" onClick={() => setSel(new Set())}>Снять выбор</button>}
        </div>
        <div className="scroll-x">
          <div style={{ minWidth: 1000 }}>
            <div className="tbl" style={{ display: 'grid', gridTemplateColumns: cols, borderBottom: '1px solid var(--line)' }}>
              {['', 'ID', 'Сотрудник', 'Цех', 'Умеет', 'Стаж, лет', 'Часов/мес', 'Смены', 'Другой цех', 'Санкнижка до'].map((h, i) => <div key={i} className="label" style={{ padding: '9px 10px' }}>{h}</div>)}
            </div>
            <div ref={parent} style={{ height: 600, overflowY: 'auto' }}>
              <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
                {virt.getVirtualItems().map((v) => {
                  const row = list[v.index]
                  if ('h' in row) return <div key={v.key} className="label" style={{ position: 'absolute', top: v.start, height: 38, left: 0, right: 0, padding: '14px 12px 0', background: 'var(--surface-2)' }}>{row.h}</div>
                  const e = row.e!
                  const q2 = qualifiedOps(e)
                  const exp = e.sanitaryExpiry < today ? 'var(--crit)' : e.sanitaryExpiry < '2027-01-15' ? 'var(--warn)' : 'var(--text-2)'
                  return (
                    <div key={v.key} onClick={() => go(`/app/people/${e.id}`)} style={{ position: 'absolute', top: v.start, left: 0, right: 0, height: 38, display: 'grid', gridTemplateColumns: cols, alignItems: 'center', borderBottom: '1px solid var(--line)', cursor: 'pointer', fontSize: 13 }} className="hoverrow">
                      <div style={{ paddingLeft: 12 }} onClick={(ev) => ev.stopPropagation()}><input type="checkbox" checked={sel.has(e.id)} onChange={() => { const n = new Set(sel); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); setSel(n) }} /></div>
                      <div className="faint num" style={{ padding: '0 10px' }}>{e.id}</div>
                      <div style={{ padding: '0 10px' }}><b style={{ fontWeight: 600 }}>{e.name}</b> {isMultiSkilled(e) && <span className="badge" style={{ height: 18, marginLeft: 6, fontSize: 11 }}>2+ операции</span>}</div>
                      <div className="muted" style={{ padding: '0 10px' }}>{DEPT_NAME[e.dept]}</div>
                      <div style={{ padding: '0 10px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} className="small">{q2.map((o) => OP[o].name.replace(/ \((конд|кул)\.\)/, '')).join(', ') || <span className="faint">стажёр</span>}</div>
                      <div className="num" style={{ padding: '0 10px' }}>{fmtN(e.experience, 1)}</div>
                      <div className="num muted" style={{ padding: '0 10px' }}>{e.contractHours}</div>
                      <div className="muted small" style={{ padding: '0 10px' }}>{e.shifts === 'any' ? 'любая' : e.shifts === 'morning' ? 'утро' : 'вечер'}</div>
                      <div style={{ padding: '0 10px' }}>{e.mobility ? <Check size={14} color="var(--ok)" /> : <Minus size={14} color="var(--text-3)" />}</div>
                      <div className="num small" style={{ padding: '0 10px', color: exp }}>{e.sanitaryExpiry}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </Panel>
      {open && <Twin e={open} onClose={() => go('/app/people')} />}
    </Page>
  )
}

function Twin({ e, onClose }: { e: Employee; onClose: () => void }) {
  const published = useStore((s) => s.published)
  const rows = useStore((s) => s.trainingRows)
  const ops = [...new Set([...opsForDept(e.dept).map((o) => o.id), ...Object.keys(e.skills)])]
  const maxLv = Math.max(...Object.values(e.skills))
  const stage = maxLv >= 4 ? 4 : maxLv >= 3 ? 3 : qualifiedOps(e).length >= 2 ? 2 : maxLv >= 2 ? 1 : 0
  const path = ['Стажёр', 'Квалифицированный оператор', 'Многопрофильный оператор', 'Эксперт', 'Наставник', 'Бригадир']
  const shifts = published?.assigns.filter((a) => a.emp === e.id) ?? []
  const planned = rows?.filter((r) => r.id === e.id) ?? []
  return (
    <>
      <div className="overlay" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Цифровой двойник сотрудника">
        <div style={{ padding: '20px 22px 12px', borderBottom: '1px solid var(--line)' }} className="row between">
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>{e.name}</h2>
            <div className="muted small">{e.id} · {DEPT_NAME[e.dept]} · стаж {fmtN(e.experience, 1)} г.</div>
          </div>
          <button className="btn ghost" onClick={onClose} aria-label="Закрыть"><X /></button>
        </div>
        <div style={{ padding: '16px 22px 28px' }} className="stack">
          <table className="tbl"><tbody>
            <tr><td className="muted">Основная операция</td><td>{OP[e.primary].name}</td></tr>
            <tr><td className="muted">Часов в месяц</td><td>{e.contractHours}</td></tr>
            <tr><td className="muted">Смены</td><td>{e.shifts === 'any' ? 'любые' : e.shifts === 'morning' ? 'только утро' : 'только вечер'}{e.preferred !== 'none' && `, предпочитает ${e.preferred === 'morning' ? 'утро' : 'вечер'}`}</td></tr>
            <tr><td className="muted">Работа в другом цехе</td><td>{e.mobility ? 'согласен' : 'не согласен'}</td></tr>
            <tr><td className="muted">Санкнижка</td><td>до {e.sanitaryExpiry}</td></tr>
          </tbody></table>

          <h3 style={{ fontSize: 14, margin: '18px 0 4px' }}>Карьерный путь</h3>
          <div className="row" style={{ gap: 4 }}>
            {path.map((p, i) => (
              <div key={p} style={{ flex: 1 }}>
                <div style={{ height: 4, borderRadius: 2, background: i <= stage ? 'var(--accent)' : 'var(--line)', marginBottom: 6 }} />
                <div className="tiny" style={{ color: i === stage ? 'var(--text)' : 'var(--text-3)', fontWeight: i === stage ? 650 : 400, lineHeight: 1.3 }}>{p}</div>
              </div>
            ))}
          </div>
          <div className="small muted">{stage < 2 ? 'Следующий шаг — вторая операция и практическая аттестация.' : stage < 4 ? 'Следующий шаг — уровень «эксперт» и курс наставника.' : 'Может обучать до 2 человек в месяц.'}</div>
          {planned.length > 0 && <div className="note ok">В плане обучения: {OP[planned[0].op].name}, с {MONTHS_FULL[planned[0].month].toLowerCase()}а, готов к {MONTHS_FULL[planned[0].ready].toLowerCase()}ю.</div>}

          <h3 style={{ fontSize: 14, margin: '18px 0 0' }}>Операции и допуски</h3>
          <table className="tbl">
            <tbody>
              {ops.map((o) => {
                const el = eligibility(e, o)
                const lv = e.skills[o] ?? 0
                return (
                  <tr key={o}>
                    <td style={{ paddingLeft: 0 }}>
                      <div>{OP[o].name}</div>
                      {!el.ok && lv > 0 && <div className="tiny faint">{el.reasons.filter((r) => !r.ok).map((r) => r.text).join('; ')}</div>}
                    </td>
                    <td style={{ width: 120 }}>
                      <div className="row" style={{ gap: 3 }}>{[1, 2, 3, 4].map((k) => <i key={k} style={{ width: 18, height: 6, borderRadius: 2, background: k <= lv ? (lv >= 2 ? 'var(--ok)' : 'var(--train)') : 'var(--line)' }} />)}</div>
                      <div className="tiny faint">{LEVEL_NAME[lv]}</div>
                    </td>
                    <td className="r" style={{ paddingRight: 0 }}>{el.ok ? <span className="badge tag-ok">допущен</span> : <span className="badge">нет допуска</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <h3 style={{ fontSize: 14, margin: '18px 0 4px' }}>Смены на неделю</h3>
          {shifts.length ? (
            <div className="row wrap">{shifts.sort((a, b) => a.day - b.day).map((a) => <span key={a.day + a.shift} className="chip">{DAYS[a.day]}, {SHIFT_NAME[a.shift].toLowerCase()} — {OP[a.op].name}</span>)}</div>
          ) : <div className="small muted">Расписание ещё не опубликовано.</div>}
          <div className="small faint" style={{ marginTop: 16 }}>В карточке только рабочие данные: навыки, допуски, график. Операций в каталоге: {OPERATIONS.length}.</div>
        </div>
      </aside>
    </>
  )
}
