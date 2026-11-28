// Weekly shift scheduling (binary assignment MILP) + independent rule validator.
import { type Assumptions, type DeptId, baselineDeptFTE, adjustedFTE, CASE } from './case'
import { LP, solve, isUsable } from './lp'
import { OPERATIONS, OP, type Employee, eligibility, opsForDept } from './synthetic'

export const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
export type Shift = 'M' | 'E'
export const SHIFT_NAME: Record<Shift, string> = { M: 'Утро 07–15', E: 'Вечер 15–23' }
const SHIFT_W: Record<Shift, number> = { M: 0.55, E: 0.45 }

export interface Assign { emp: string; day: number; shift: Shift; op: string }
export interface Requirement { op: string; day: number; shift: Shift; need: number; expert: boolean }

export interface ScheduleCtx {
  dept: DeptId
  month: number
  staff: Employee[]
  req: Requirement[]
  date: string
}

/** Seasonal placeholders from the annual plan: qualified for basic operations only, after onboarding. */
export function seasonalPlaceholders(dept: DeptId, n: number): Employee[] {
  const basic = opsForDept(dept).filter((o) => o.tier === 'basic' && o.cert !== 'hotfood')
  return Array.from({ length: n }, (_, i) => {
    const a = basic[i % basic.length].id
    const b = basic[(i + 2) % basic.length].id
    return {
      id: `S${dept === 'conf' ? 'C' : 'K'}${String(i + 1).padStart(3, '0')}`,
      name: `Сезонный ${i + 1}`,
      dept,
      primary: a,
      skills: { [a]: 2, [b]: 2 },
      experience: 0,
      contractHours: 176,
      shifts: 'any',
      mobility: false,
      sanitaryExpiry: '2027-06-01',
      hotfoodCert: false,
      preferred: 'none',
      leaveDays: [],
      trainingHistory: [],
    }
  })
}

export function weeklyRequirement(dept: DeptId, month: number, a: Assumptions, kaizen: boolean): Requirement[] {
  const base = baselineDeptFTE(dept, month)
  const fte = kaizen ? adjustedFTE(base, CASE.demandIndex[month], a) : base
  const out: Requirement[] = []
  for (const o of opsForDept(dept)) {
    const share = o.share[dept] ?? 0
    for (let d = 0; d < 7; d++) {
      for (const s of ['M', 'E'] as Shift[]) {
        const need = Math.max(1, Math.round(((fte * share * 5) / 7) * SHIFT_W[s]))
        out.push({ op: o.id, day: d, shift: s, need, expert: o.tier === 'skilled' })
      }
    }
  }
  return out
}

const maxShifts = (e: Employee) => (e.contractHours < 176 ? 4 : 5)
const canShift = (e: Employee, s: Shift) => e.shifts === 'any' || (e.shifts === 'morning' ? s === 'M' : s === 'E')

export async function optimizeSchedule(ctx: ScheduleCtx, timeLimit = 20) {
  const lp = new LP('Minimize')
  const reqKey = (r: { op: string; day: number; shift: Shift }) => `${r.op}_${r.day}_${r.shift}`
  const cover = new Map<string, [number, string][]>()
  const expertCover = new Map<string, [number, string][]>()
  const elig = new Map<string, string[]>()
  for (const e of ctx.staff) {
    elig.set(e.id, opsForDept(ctx.dept).map((o) => o.id).filter((op) => eligibility(e, op, ctx.date).ok))
  }
  const ev: [number, string][] = []
  const Emax = lp.v('Emax', { cost: 0.4 })
  for (const e of ctx.staff) {
    const ops = elig.get(e.id)!
    const evening: [number, string][] = []
    const week: [number, string][] = []
    for (let d = 0; d < 7; d++) {
      const daily: [number, string][] = []
      for (const s of ['M', 'E'] as Shift[]) {
        if (!canShift(e, s) || e.leaveDays.includes(d)) continue
        for (const op of ops) {
          const pref = e.preferred !== 'none' && e.preferred !== (s === 'M' ? 'morning' : 'evening') ? 0.3 : 0
          const v = lp.v(`x_${e.id}_${op}_${d}_${s}`, { bin: true, cost: 0.01 + pref + (op === e.primary ? 0 : 0.15) })
          daily.push([1, v])
          week.push([1, v])
          if (s === 'E') evening.push([1, v])
          const k = `${op}_${d}_${s}`
          push(cover, k, [1, v])
          if ((e.skills[op] ?? 0) >= 3) push(expertCover, k, [1, v])
        }
      }
      lp.c(daily, '<=', 1)
    }
    // rest: no evening shift followed by next-day morning shift (8 h gap)
    for (let d = 0; d < 6; d++) {
      const names = [...ops.map((op) => `x_${e.id}_${op}_${d}_E`), ...ops.map((op) => `x_${e.id}_${op}_${d + 1}_M`)]
      const terms = names.filter((n) => lp.has(n)).map((n) => [1, n] as [number, string])
      if (terms.length > 1) lp.c(terms, '<=', 1)
    }
    if (week.length) lp.c(week, '<=', maxShifts(e))
    if (evening.length) {
      lp.c([...evening, [-1, Emax]], '<=', 0)
      ev.push(...evening)
    }
  }
  for (const r of ctx.req) {
    const k = reqKey(r)
    const u = lp.v(`u_${k}`, { cost: 100 })
    lp.c([...(cover.get(k) ?? []), [1, u]], '>=', r.need)
    lp.c(cover.get(k) ?? [], '<=', OP[r.op].stations)
    if (r.expert) {
      const ue = lp.v(`ue_${k}`, { cost: 60 })
      lp.c([...(expertCover.get(k) ?? []), [1, ue]], '>=', 1)
    }
  }
  const res = await solve(lp, { time_limit: timeLimit, mip_rel_gap: 0.01 })
  const assigns: Assign[] = []
  let unmet = 0, expertMiss = 0
  if (isUsable(res.status)) {
    for (const [k, v] of Object.entries(res.values)) {
      if (v < 0.5) {
        continue
      }
      if (k.startsWith('x_')) {
        const [, emp, op1, op2, day, shift] = k.split('_')
        assigns.push({ emp, op: `${op1}_${op2}`, day: +day, shift: shift as Shift })
      } else if (k.startsWith('u_')) unmet += Math.round(v)
      else if (k.startsWith('ue_')) expertMiss += 1
    }
  }
  return { status: res.status, ok: isUsable(res.status), ms: res.ms, size: res.size, assigns, unmet, expertMiss, eligible: elig }
}

function push<T>(m: Map<string, T[]>, k: string, v: T) {
  const a = m.get(k)
  if (a) a.push(v)
  else m.set(k, [v])
}

export interface Violation { kind: string; severity: 'hard' | 'warn'; text: string; emp?: string; day?: number; shift?: Shift; op?: string }

/** Independent validator: never trusts the solver, also used for manual edits. */
export function validateSchedule(ctx: ScheduleCtx, assigns: Assign[]): Violation[] {
  const v: Violation[] = []
  const emp = new Map(ctx.staff.map((e) => [e.id, e]))
  const byEmpDay = new Map<string, Assign[]>()
  for (const a of assigns) push(byEmpDay, `${a.emp}|${a.day}`, a)
  for (const [k, list] of byEmpDay) {
    if (list.length > 1) {
      const [id, d] = k.split('|')
      v.push({ kind: 'Пересечение смен', severity: 'hard', emp: id, day: +d, text: `${emp.get(id)?.name}: ${list.length} смены в ${DAYS[+d]}` })
    }
  }
  const byEmp = new Map<string, Assign[]>()
  for (const a of assigns) push(byEmp, a.emp, a)
  for (const [id, list] of byEmp) {
    const e = emp.get(id)
    if (!e) {
      v.push({ kind: 'Неизвестный сотрудник', severity: 'hard', emp: id, text: id })
      continue
    }
    if (list.length > maxShifts(e)) v.push({ kind: 'Превышение часов', severity: 'hard', emp: id, text: `${e.name}: ${list.length} смен при лимите ${maxShifts(e)} (${e.contractHours} ч/мес)` })
    for (const a of list) {
      const el = eligibility(e, a.op, ctx.date)
      if (!el.ok) v.push({ kind: 'Нет допуска', severity: 'hard', emp: id, day: a.day, shift: a.shift, op: a.op, text: `${e.name} → ${OP[a.op].name}: ${el.reasons.filter((r) => !r.ok).map((r) => r.text).join('; ')}` })
      if (e.leaveDays.includes(a.day)) v.push({ kind: 'Сотрудник недоступен', severity: 'hard', emp: id, day: a.day, text: `${e.name}: согласованный отгул в ${DAYS[a.day]}` })
      if (!canShift(e, a.shift)) v.push({ kind: 'Ограничение смен', severity: 'hard', emp: id, day: a.day, text: `${e.name} работает только ${e.shifts === 'morning' ? 'утром' : 'вечером'}` })
      if (a.shift === 'E' && list.some((b) => b.day === a.day + 1 && b.shift === 'M')) v.push({ kind: 'Недостаточный отдых', severity: 'hard', emp: id, day: a.day, text: `${e.name}: вечер ${DAYS[a.day]} → утро ${DAYS[a.day + 1]}, отдых 8 ч` })
    }
  }
  for (const r of ctx.req) {
    const here = assigns.filter((a) => a.op === r.op && a.day === r.day && a.shift === r.shift)
    if (here.length < r.need) v.push({ kind: 'Недоукомплектовано', severity: 'warn', op: r.op, day: r.day, shift: r.shift, text: `${OP[r.op].name}, ${DAYS[r.day]} ${r.shift === 'M' ? 'утро' : 'вечер'}: ${here.length} из ${r.need}` })
    if (here.length > OP[r.op].stations) v.push({ kind: 'Превышена мощность участка', severity: 'hard', op: r.op, day: r.day, shift: r.shift, text: `${OP[r.op].name}: ${here.length} > ${OP[r.op].stations} рабочих мест` })
    if (r.expert && here.length && !here.some((a) => (emp.get(a.emp)?.skills[a.op] ?? 0) >= 3)) v.push({ kind: 'Нет эксперта на смене', severity: 'warn', op: r.op, day: r.day, shift: r.shift, text: `${OP[r.op].name}, ${DAYS[r.day]} ${r.shift === 'M' ? 'утро' : 'вечер'}: нет эксперта (ур. 3+)` })
  }
  return v
}

export const OPS_BY_ID = Object.fromEntries(OPERATIONS.map((o) => [o.id, o]))
