// Cross-training optimisation: who learns which operation, in which summer month.
import { CASE, DEPTS, MONTHS, type Assumptions, type DeptId, baselineDeptFTE, rampLossFTE } from './case'
import { LP, solve, isUsable } from './lp'
import { OPERATIONS, OP, type Employee, isMultiSkilled, qualifiedOps } from './synthetic'

export const TRAIN_MONTHS = [3, 4, 5, 6, 7, 8] // Apr..Sep — the low season

export interface TrainingInput {
  employees: Employee[]
  a: Assumptions
  budget: number // UZS
  targetShare: number // multi-skilled share target (0..1)
  months?: number[]
  timeLimit?: number
}

export interface TrainingRow {
  id: string
  name: string
  dept: DeptId
  from: string
  op: string
  month: number
  ready: number
  cost: number
  mentors: number
  reason: string
}

/** Value of closing one unit of peak qualified gap: the cheapest alternative is a novice seasonal
 *  hire doing skilled work through the peak. Every component is a case figure or a listed assumption. */
export function gapValue(a: Assumptions) {
  const parts = {
    recruitment: CASE.hireCost,
    ramp: rampLossFTE() * CASE.salary,
    defects: 6 * (CASE.defectNew - CASE.defectExperienced) * a.outputValuePerFTE,
  }
  return { parts, total: parts.recruitment + parts.ramp + parts.defects }
}

export function peakGaps(emps: Employee[]) {
  const peak = { conf: baselineDeptFTE('conf', 11), cul: baselineDeptFTE('cul', 11) } as Record<DeptId, number>
  return OPERATIONS.filter((o) => o.tier === 'skilled').map((o) => {
    const need = DEPTS.reduce((s, d) => s + (o.share[d] ?? 0) * peak[d], 0)
    const qualified = emps.filter((e) => (e.skills[o.id] ?? 0) >= 2).length
    const mentors = emps.filter((e) => (e.skills[o.id] ?? 0) >= 4).length
    return { op: o, need, qualified, gap: Math.max(0, need - qualified), mentors }
  })
}

function candidates(emps: Employee[]) {
  const out: { e: Employee; op: string; from: string }[] = []
  for (const e of emps) {
    const q = qualifiedOps(e)
    const seen = new Set<string>()
    for (const from of q) {
      for (const op of OP[from].near) {
        if (seen.has(op) || (e.skills[op] ?? 0) >= 2) continue
        const o = OP[op]
        if (o.dept !== 'shared' && o.dept !== e.dept && !e.mobility) continue
        if (o.cert === 'hotfood' && !e.hotfoodCert) continue
        seen.add(op)
        out.push({ e, op, from })
      }
    }
  }
  return out
}

export async function optimizeTraining(inp: TrainingInput) {
  const { employees: emps, a } = inp
  const months = inp.months ?? TRAIN_MONTHS
  const gaps = peakGaps(emps)
  const gapOf = Object.fromEntries(gaps.map((g) => [g.op.id, g]))
  const gv = gapValue(a).total / 1e6
  const course = a.courseCost / 1e6
  const cand = candidates(emps)
  const lp = new LP('Maximize')
  const mentorsOf: Record<string, number> = {}
  for (const o of OPERATIONS) mentorsOf[o.id] = emps.filter((e) => (e.skills[o.id] ?? 0) >= 4).length

  // slack capacity per dept-month that training may use (permanent minus requirement, never negative)
  const home = { conf: emps.filter((e) => e.dept === 'conf').length, cul: emps.filter((e) => e.dept === 'cul').length } as Record<DeptId, number>
  const slack = (d: DeptId, m: number) => Math.max(0, home[d] - baselineDeptFTE(d, m))

  const byEmp = new Map<string, string[]>()
  const byOpMonth = new Map<string, string[]>()
  const byOp = new Map<string, string[]>()
  const byDeptMonth = new Map<string, string[]>()
  const multiNew: string[] = []
  cand.forEach((c, i) => {
    for (const m of months) {
      const v = lp.v(`z${i}_${m}`, { bin: true, cost: -course })
      push(byEmp, c.e.id, v)
      push(byOpMonth, `${c.op}|${m}`, v)
      push(byOp, c.op, v)
      push(byDeptMonth, `${c.e.dept}|${m}`, v)
      if (!isMultiSkilled(c.e)) multiNew.push(v)
    }
  })
  // each employee learns at most one new qualification this year
  for (const vs of byEmp.values()) lp.c(vs.map((v) => [1, v]), '<=', 1)
  // mentor capacity per operation and month
  for (const [k, vs] of byOpMonth) lp.c(vs.map((v) => [1, v]), '<=', mentorsOf[k.split('|')[0]] * a.traineesPerMentor)
  // training time must fit the department's low-season slack
  for (const [k, vs] of byDeptMonth) {
    const [d, m] = k.split('|')
    lp.c(vs.map((v) => [a.traineeTimeFTE + a.mentorTimeFTE, v]), '<=', slack(d as DeptId, +m))
  }
  // budget
  const all = [...byOp.values()].flat()
  lp.c(all.map((v) => [course, v]), '<=', inp.budget / 1e6, 'budget')
  // value: only qualifications that close a peak gap are worth money; extra ones cost
  for (const [op, vs] of byOp) {
    const g = gapOf[op]
    if (!g) continue
    const cov = lp.v(`g_${op}`, { ub: g.gap, cost: gv })
    lp.c([[1, cov], ...vs.map((v) => [-1, v] as [number, string])], '<=', 0)
  }
  // multi-skilled target (soft, shortfall reported)
  const current = emps.filter(isMultiSkilled).length
  const target = Math.round(inp.targetShare * emps.length)
  const short = lp.v('short', { cost: -0.5 })
  if (target > current) lp.c([...multiNew.map((v) => [1, v] as [number, string]), [1, short]], '>=', target - current, 'target')

  const res = await solve(lp, { time_limit: inp.timeLimit ?? 15, mip_rel_gap: 0.01 })
  const rows: TrainingRow[] = []
  if (isUsable(res.status)) {
    cand.forEach((c, i) => {
      for (const m of months) {
        if ((res.values[`z${i}_${m}`] ?? 0) > 0.5) {
          const g = gapOf[c.op]
          rows.push({
            id: c.e.id, name: c.e.name, dept: c.e.dept, from: c.from, op: c.op, month: m, ready: (m + 1) % 12,
            cost: a.courseCost, mentors: mentorsOf[c.op],
            reason: g && g.gap > 0
              ? `Пиковый дефицит «${OP[c.op].name}»: нужно ${g.need.toFixed(0)}, квалифицировано ${g.qualified}`
              : !isMultiSkilled(c.e) ? 'Цель по многопрофильности: вторая операция рядом с основной' : 'Резерв для взаимозаменяемости',
          })
        }
      }
    })
  }
  const newMulti = new Set(rows.filter((r) => !isMultiSkilled(emps.find((e) => e.id === r.id)!)).map((r) => r.id)).size
  const shortfall = Math.max(0, target - current - newMulti)
  const after = gaps.map((g) => {
    const add = rows.filter((r) => r.op === g.op.id).length
    return { ...g, added: add, after: g.qualified + add, gapAfter: Math.max(0, g.need - g.qualified - add) }
  })
  const byMonth = months.map((m) => ({ m, label: MONTHS[m], n: rows.filter((r) => r.month === m).length }))
  const mentorLimited = gaps.filter((g) => g.gap > 0 && g.mentors === 0).map((g) => g.op.name)
  return {
    status: res.status, ok: isUsable(res.status), ms: res.ms, size: res.size,
    rows, after, byMonth, budgetUsed: rows.length * a.courseCost,
    current, target, newMulti, shortfall,
    shareAfter: (current + newMulti) / emps.length,
    valuePerGap: gapValue(a),
    gapClosed: after.reduce((s, g) => s + Math.min(g.added, g.gap), 0),
    mentorLimited,
    candidates: cand.length,
  }
}

function push(m: Map<string, string[]>, k: string, v: string) {
  const a = m.get(k)
  if (a) a.push(v)
  else m.set(k, [v])
}

/** Apply a training plan to a copy of the workforce (target skill network). */
export function applyTraining(emps: Employee[], rows: TrainingRow[]) {
  const map = new Map(rows.map((r) => [r.id + r.op, r]))
  return emps.map((e) => {
    const add = rows.filter((r) => r.id === e.id)
    if (!add.length) return e
    const skills = { ...e.skills }
    for (const r of add) if (map.has(e.id + r.op)) skills[r.op] = 2
    return { ...e, skills }
  })
}
