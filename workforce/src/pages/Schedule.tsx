import { useEffect, useMemo, useState } from 'react'
import { Wand2, ShieldCheck, Upload } from 'lucide-react'
import { useStore, usePlan } from '../store'
import { DEPT_NAME, MONTHS_FULL, fmtN, type DeptId } from '../engine/case'
import { OP, opsForDept } from '../engine/synthetic'
import { optimizeSchedule, validateSchedule, weeklyRequirement, seasonalPlaceholders, DAYS, SHIFT_NAME, type Assign, type Shift, type ScheduleCtx } from '../engine/schedule'
import { Page, Panel, Seg, Kpi, SolverStatus, Spinner } from '../ui/kit'

const short = (op: string) => OP[op].name.replace(/ \((конд|кул)\.\)/, '').split(' ')[0].slice(0, 6)

export default function Schedule() {
  const emps = useStore((s) => s.employees)
  const a = useStore((s) => s.a)
  const role = useStore((s) => s.role)
  const log = useStore((s) => s.log)
  const set = useStore((s) => s.set)
  const published = useStore((s) => s.published)
  const { plan } = usePlan()
  const [dept, setDept] = useState<DeptId>('cul')
  const month = useStore((s) => s.month)
  const [assigns, setAssigns] = useState<Assign[] | null>(null)
  const [meta, setMeta] = useState<Awaited<ReturnType<typeof optimizeSchedule>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<'emp' | 'op'>('op')
  const [cell, setCell] = useState<{ emp: string; day: number } | null>(null)
  const [approved, setApproved] = useState(false)
  useEffect(() => { setAssigns(null); setMeta(null); setApproved(false) }, [month])

  const seasonalN = plan?.ok ? plan.months[month].dept[dept].recruits + plan.months[month].dept[dept].reserve : 0
  const ctx: ScheduleCtx = useMemo(() => ({
    dept, month, date: `2026-${String(month + 1).padStart(2, '0')}-01`,
    staff: [...emps.filter((e) => e.dept === dept), ...seasonalPlaceholders(dept, seasonalN)],
    req: weeklyRequirement(dept, month, a, true),
  }), [emps, dept, month, a, seasonalN])
  const viol = useMemo(() => (assigns ? validateSchedule(ctx, assigns) : []), [ctx, assigns])
  const hard = viol.filter((v) => v.severity === 'hard')

  const generate = async () => {
    setBusy(true); setApproved(false)
    const r = await optimizeSchedule(ctx, 25)
    setMeta(r); setAssigns(r.assigns); setBusy(false)
    log(`Сгенерировано расписание: ${DEPT_NAME[dept]}, ${MONTHS_FULL[month]} — ${r.status}`)
  }
  const editCell = (emp: string, day: number, val: string) => {
    if (!assigns) return
    const rest = assigns.filter((x) => !(x.emp === emp && x.day === day))
    if (val) { const [shift, op] = val.split(':'); rest.push({ emp, day, shift: shift as Shift, op }) }
    setAssigns(rest); setApproved(false); setCell(null)
    log(`Ручная правка смены ${emp}, ${DAYS[day]} → ${val || 'выходной'}`)
  }
  const publish = () => {
    if (!assigns) return
    set({ published: { at: new Date().toISOString(), dept, month, assigns } })
    log(`Опубликовано расписание ${DEPT_NAME[dept]}, ${MONTHS_FULL[month]}: ${assigns.length} смен`)
  }
  const canApprove = role !== 'employee'
  const ops = opsForDept(dept)
  const byEmpDay = useMemo(() => { const m = new Map<string, Assign>(); for (const x of assigns ?? []) m.set(`${x.emp}|${x.day}`, x); return m }, [assigns])

  return (
    <Page title="Расписание" lead="Недельный график смен для цеха с проверкой правил."
      actions={<>
        <Seg value={dept} onChange={(v) => { setDept(v); setAssigns(null); setMeta(null) }} options={[{ v: 'conf', l: 'Кондитерский' }, { v: 'cul', l: 'Кулинария' }]} />
        <button className="btn primary" onClick={generate} disabled={busy}><Wand2 /> {busy ? 'Составляю…' : `Составить расписание на ${MONTHS_FULL[month].toLowerCase()}`}</button>
      </>}>
      <div className="kpis k5" style={{ marginBottom: 16 }}>
        <Kpi label="Своих сотрудников" value={emps.filter((e) => e.dept === dept).length} prov="synthetic" />
        <Kpi label="Сезонных по плану" value={seasonalN} sub="только простые операции" prov="simulated" />
        <Kpi label="Нужно смен за неделю" value={fmtN(ctx.req.reduce((s, r) => s + r.need, 0))} prov="simulated" />
        <Kpi label="Назначено смен" value={assigns ? assigns.length : '—'} sub={meta ? `не хватает людей на ${meta.unmet}` : ''} prov="simulated" />
        <Kpi label="Нарушений правил" value={assigns ? hard.length : '—'} sub={assigns ? `и ${viol.length - hard.length} предупреждений` : ''} tone={hard.length ? 'down' : 'up'} prov="simulated" />
      </div>
      {busy && <Panel><Spinner label="HiGHS строит расписание: тысячи бинарных переменных…" /></Panel>}
      {!assigns && !busy && <Panel><div className="empty">Выберите цех и нажмите «Составить расписание». Смены распределяются с учётом допусков, отдыха и лимита часов; месяц меняется сверху.</div></Panel>}
      {assigns && meta && (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
          <Panel pad={false} title={<SolverStatus status={meta.status} ms={meta.ms} size={meta.size} />} right={<Seg value={view} onChange={setView} options={[{ v: 'op', l: 'Операции' }, { v: 'emp', l: 'Сотрудники' }]} />}>
            {view === 'op' ? (
              <div className="scroll-x" style={{ padding: 8 }}>
                <table className="tbl compact">
                  <thead><tr><th>Операция</th>{DAYS.map((d) => <th key={d} colSpan={2} style={{ textAlign: 'center', borderLeft: '1px solid var(--line)' }}>{d}</th>)}</tr>
                    <tr><th />{DAYS.flatMap((d) => [<th key={d + 'm'} className="r faint">утро</th>, <th key={d + 'e'} className="r faint">веч.</th>])}</tr></thead>
                  <tbody>{ops.map((o) => (
                    <tr key={o.id}><td style={{ whiteSpace: 'nowrap' }}>{o.name.replace(' (кул.)', '').replace(' (конд.)', '')}{o.tier === 'skilled' && <span className="faint"> ★</span>}</td>
                      {DAYS.flatMap((_, d) => (['M', 'E'] as Shift[]).map((s) => {
                        const need = ctx.req.find((r) => r.op === o.id && r.day === d && r.shift === s)?.need ?? 0
                        const got = assigns.filter((x) => x.op === o.id && x.day === d && x.shift === s).length
                        return <td key={d + s} className="r num" style={{ color: got < need ? 'var(--crit)' : 'var(--text-2)', fontWeight: got < need ? 700 : 400 }} title={`назначено ${got} из ${need}`}>{got}<span className="faint">/{need}</span></td>
                      }))}
                    </tr>
                  ))}</tbody>
                </table>
                <div className="small muted" style={{ padding: '10px 4px 2px' }}>В ячейке — назначено / нужно человек. Красным — не хватает. ★ — сложная операция, в смене нужен эксперт.</div>
              </div>
            ) : (
              <div style={{ maxHeight: 620, overflow: 'auto' }}>
                <table className="tbl">
                  <thead><tr><th>Сотрудник</th>{DAYS.map((d) => <th key={d}>{d}</th>)}<th className="r">Смен</th></tr></thead>
                  <tbody>{ctx.staff.map((e) => {
                    const n = assigns.filter((x) => x.emp === e.id).length
                    const bad = new Set(hard.filter((v) => v.emp === e.id).map((v) => v.day))
                    return (
                      <tr key={e.id}><td style={{ whiteSpace: 'nowrap' }}>{e.name} <span className="faint tiny">{e.id}</span></td>
                        {DAYS.map((_, d) => {
                          const x = byEmpDay.get(`${e.id}|${d}`)
                          const open = cell?.emp === e.id && cell.day === d
                          return (
                            <td key={d} style={{ padding: 3, outline: bad.has(d) ? '1.5px solid var(--crit)' : undefined }}>
                              {open ? (
                                <select autoFocus className="select" style={{ height: 26, fontSize: 11, width: 120 }} defaultValue={x ? `${x.shift}:${x.op}` : ''} onChange={(ev) => editCell(e.id, d, ev.target.value)} onBlur={() => setCell(null)}>
                                  <option value="">Выходной</option>
                                  {(['M', 'E'] as Shift[]).flatMap((s) => ops.map((o) => <option key={s + o.id} value={`${s}:${o.id}`}>{s === 'M' ? 'У' : 'В'} · {o.name}</option>))}
                                </select>
                              ) : (
                                <button onClick={() => setCell({ emp: e.id, day: d })} className="chip" style={{ cursor: 'pointer', width: 76, justifyContent: 'center', background: x ? (x.shift === 'M' ? 'var(--accent-soft)' : 'var(--surface-2)') : 'transparent', borderStyle: x ? 'solid' : 'dashed' }} title={x ? `${SHIFT_NAME[x.shift]} · ${OP[x.op].name}` : 'Выходной — клик для назначения'}>
                                  {x ? <>{x.shift === 'M' ? 'У' : 'В'} {short(x.op)}</> : <span className="faint">—</span>}
                                </button>
                              )}
                            </td>
                          )
                        })}
                        <td className="r num">{n}</td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              </div>
            )}
          </Panel>
          <div className="stack" style={{ gap: 14 }}>
            <Panel title="Проверка правил" right={<span className={`badge ${hard.length ? 'tag-crit' : 'tag-ok'}`}>{hard.length ? `${hard.length} жёстких` : 'жёстких нет'}</span>}>
              <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                {viol.length === 0 && <div className="small muted">Нарушений нет.</div>}
                {[...hard, ...viol.filter((v) => v.severity === 'warn')].slice(0, 80).map((v, i) => (
                  <div className="check" key={i}><span className="dot" style={{ background: v.severity === 'hard' ? 'var(--crit)' : 'var(--warn)' }} /><div><b className="small">{v.kind}</b><div className="small muted">{v.text}</div></div></div>
                ))}
              </div>
              <div className="small faint" style={{ marginTop: 8 }}>Проверяются: пересечения, допуски и санкнижки, лимит смен по договору, отдых (вечер → утро запрещён), отгулы, ограничения смен, мощность участков, эксперт на смене, укомплектованность.</div>
            </Panel>
            <Panel title="Утверждение и публикация">
              <div className="stack small">
                <div className="muted">Расписание — черновик. Сотрудники увидят его в личном кабинете только после утверждения.</div>
                <button className="btn" disabled={!canApprove || hard.length > 0 || approved} onClick={() => { setApproved(true); log('Расписание утверждено') }}><ShieldCheck /> {approved ? 'Утверждено' : 'Утвердить'}</button>
                <button className="btn primary" disabled={!approved} onClick={publish}><Upload /> Опубликовать сотрудникам</button>
                {!canApprove && <div className="faint">Роль «Сотрудник» не может утверждать.</div>}
                {hard.length > 0 && <div style={{ color: 'var(--crit)' }}>Есть жёсткие нарушения — публикация заблокирована.</div>}
                {published && <div className="note ok">Опубликовано: {DEPT_NAME[published.dept]}, {MONTHS_FULL[published.month]}, {published.assigns.length} смен · {new Date(published.at).toLocaleString('ru-RU')}</div>}
              </div>
            </Panel>
          </div>
        </div>
      )}
    </Page>
  )
}
