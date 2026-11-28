// Strategy economics, seasonal mobility flows, resilience Monte Carlo, retention economics.
import { CASE, DEPTS, MONTHS_FULL, type Assumptions, type DeptId, baselineDeptFTE, monthlyAttrition, rampLossFTE, DEPT_NAME } from './case'
import type { PlanResult } from './plan'
import { OPERATIONS, rng, type Employee, OP } from './synthetic'

// ---------------- strategy economics ----------------

export function requiredByMonth(demandIndex: number[] = [...CASE.demandIndex]) {
  return demandIndex.map((_, m) => DEPTS.reduce((s, d) => s + baselineDeptFTE(d, m, demandIndex), 0))
}

export function leveling(demandIndex: number[] = [...CASE.demandIndex]) {
  const req = requiredByMonth(demandIndex)
  const payroll = CASE.peakFTE * CASE.salary * 12
  const hiring = (CASE.peakFTE - CASE.permanent) * CASE.hireCost
  const idleFTEMonths = req.reduce((s, r) => s + Math.max(0, CASE.peakFTE - r), 0)
  return {
    payroll,
    hiring,
    total: payroll + hiring,
    idleFTEMonths,
    idleCost: idleFTEMonths * CASE.salary,
    representativeIdle: (CASE.peakFTE - CASE.lowFTE) * CASE.salary * 5,
  }
}

export function seasonalSimplified() {
  const permanent = CASE.permanent * CASE.salary * 12
  const seasonal = CASE.seasonalHires * CASE.salary * 6
  const hiring = CASE.seasonalHires * CASE.hireCost
  return { permanent, seasonal, hiring, total: permanent + seasonal + hiring, representativeIdle: CASE.lowUnused * CASE.salary * 5 }
}

/** Replacement hiring that the simplified 28.1 bn figure leaves out. */
export function turnoverHidden(headcount = CASE.seasonalHires, months = 6) {
  const r = monthlyAttrition(CASE.seasonalTurnover3m)
  const replacements = headcount * r * (months - 1)
  return {
    monthlyRate: r,
    replacements,
    cost: replacements * CASE.hireCost,
    rampLoss: (headcount + replacements) * rampLossFTE() * CASE.salary,
  }
}

// ---------------- seasonal mobility (Sankey) ----------------

export interface Flow { source: string; target: string; value: number }
export function mobilityFlows(plan: PlanResult, m: number, a: Assumptions) {
  const pm = plan.months[m]
  const flows: Flow[] = []
  const add = (source: string, target: string, value: number) => {
    if (value > 0.05) flows.push({ source, target, value })
  }
  const prodName: Record<DeptId, string> = { conf: 'Работа: кондитерский', cul: 'Работа: кулинария' }
  const homeName: Record<DeptId, string> = { conf: 'Штат: кондитерский', cul: 'Штат: кулинария' }
  let inTotal = 0, outTotal = 0
  for (const d of DEPTS) {
    const x = pm.dept[d]
    const o: DeptId = d === 'conf' ? 'cul' : 'conf'
    let need = Math.max(0, x.req - x.unmet - x.advanceUsed)
    const take = (v: number) => {
      const t = Math.min(v, need)
      need -= t
      return t
    }
    add('Сверхурочные', prodName[d], take(x.overtime))
    add('Гибкий резерв', prodName[d], take(x.reserve))
    const net = x.recruits - x.rampLoss
    add('Сезонный найм', prodName[d], take(net))
    add('Сезонный найм', 'Адаптация новичков', x.rampLoss)
    add(homeName[o], prodName[d], take(x.transferIn))
    add(homeName[d], prodName[d], take(x.home))
    add(homeName[d], 'Обучение', x.trainingTime + x.mentorTime)
    add(homeName[d], 'Задел на следующий месяц', x.advanceMade)
    add(homeName[d], 'Кайдзен', x.idle * a.kaizenShareOfIdle)
    add(homeName[d], 'Свободно', x.idle * (1 - a.kaizenShareOfIdle))
    inTotal += x.home + x.overtime + x.reserve + x.recruits
    outTotal += x.req - x.unmet - x.advanceUsed + x.rampLoss + x.trainingTime + x.mentorTime + x.advanceMade + x.idle
  }
  // advance production made last month arrives as stock, not labour this month
  const conserved = Math.abs(inTotal - outTotal) < 0.05
  return { flows, inTotal, outTotal, conserved }
}

/** Summer month (Jun–Aug) where the plan schedules the most training — the clearest view of reallocation. */
export function summerShowcaseMonth(plan: PlanResult | null) {
  if (!plan?.ok) return 6
  return [5, 6, 7].reduce((best, m) => (plan.months[m].dept.conf.trainingTime + plan.months[m].dept.cul.trainingTime > plan.months[best].dept.conf.trainingTime + plan.months[best].dept.cul.trainingTime ? m : best), 6)
}

// ---------------- resilience (Monte Carlo) ----------------

export interface ResilienceInput {
  employees: Employee[]
  month: number
  absence: number
  loseExperts: number
  demandShock: number
  trials: number
  seed: number
  extraQualified?: { id: string; op: string }[]
}

function opRequirement(month: number, shock: number) {
  const req: Record<string, number> = {}
  for (const o of OPERATIONS) {
    if (o.tier !== 'skilled') continue
    req[o.id] = DEPTS.reduce((s, d) => s + (o.share[d] ?? 0) * baselineDeptFTE(d, month) * (1 + shock), 0)
  }
  return req
}

/** Assign available qualified people to skilled operations (each person once), fewest options first. */
function coverSkilled(avail: { ops: string[] }[], req: Record<string, number>) {
  const left = { ...req }
  const order = [...avail].sort((a, b) => a.ops.length - b.ops.length)
  for (const p of order) {
    let best: string | null = null, bestRatio = 0
    for (const o of p.ops) {
      if (!(o in left)) continue
      const ratio = left[o] / req[o]
      if (ratio > bestRatio) { bestRatio = ratio; best = o }
    }
    if (best) left[best] = Math.max(0, left[best] - 1)
  }
  return left
}

export function simulateResilience(inp: ResilienceInput) {
  const r = rng(inp.seed)
  const req = opRequirement(inp.month, inp.demandShock)
  const totalReq = Object.values(req).reduce((a, b) => a + b, 0)
  const people = inp.employees.map((e) => {
    const ops = Object.entries(e.skills).filter(([o, l]) => l >= 2 && OP[o].tier === 'skilled').map(([o]) => o)
    for (const x of inp.extraQualified ?? []) if (x.id === e.id && !ops.includes(x.op)) ops.push(x.op)
    const expert = Object.values(e.skills).some((l) => l >= 3)
    return { ops, expert }
  })
  const fulfil: number[] = []
  const shortage: number[] = []
  const opShort: Record<string, number> = Object.fromEntries(Object.keys(req).map((k) => [k, 0]))
  for (let t = 0; t < inp.trials; t++) {
    const experts = people.map((p, i) => (p.expert ? i : -1)).filter((i) => i >= 0)
    const lost = new Set<number>()
    for (let k = 0; k < inp.loseExperts && experts.length; k++) lost.add(experts.splice(Math.floor(r() * experts.length), 1)[0])
    const avail = people.filter((_, i) => !lost.has(i) && r() >= inp.absence)
    const left = coverSkilled(avail, req)
    const miss = Object.values(left).reduce((a, b) => a + b, 0)
    fulfil.push(1 - miss / totalReq)
    shortage.push(miss)
    for (const [o, v] of Object.entries(left)) if (v / req[o] > 0.1) opShort[o]++
  }
  const sorted = [...fulfil].sort((a, b) => a - b)
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  return {
    fulfil,
    shortage,
    p5: q(0.05),
    p50: q(0.5),
    p95: q(0.95),
    worst: sorted[0],
    meanShortage: mean(shortage),
    opRisk: Object.entries(opShort).map(([o, n]) => ({ op: OP[o], prob: n / inp.trials, required: req[o] })),
    totalReq,
  }
}

/** Static redundancy indicators per operation. */
export function redundancy(emps: Employee[]) {
  return OPERATIONS.map((o) => {
    const q = emps.filter((e) => (e.skills[o.id] ?? 0) >= 2)
    const experts = q.filter((e) => e.skills[o.id] >= 3).length
    const mentors = q.filter((e) => e.skills[o.id] >= 4).length
    const backup = q.filter((e) => e.primary !== o.id).length
    return { op: o, qualified: q.length, experts, mentors, backup, singlePoint: mentors <= 1 || experts <= 2 }
  })
}

// ---------------- retention economics ----------------

export function retentionEconomics(p: { headcount: number; months: number; bonusPerMonth: number; turnoverAfter: number; a: Assumptions }) {
  const cost = (turnover3m: number) => {
    const r = monthlyAttrition(turnover3m)
    const hires = p.headcount * (1 + r * (p.months - 1))
    const hiring = hires * CASE.hireCost
    const ramp = hires * rampLossFTE() * CASE.salary
    const defects = ((CASE.defectNew - CASE.defectExperienced) * p.a.outputValuePerFTE) * hires * (CASE.rampWeeks / 4.33)
    return { hires, hiring, ramp, defects, total: hiring + ramp + defects }
  }
  const base = cost(CASE.seasonalTurnover3m)
  const after = cost(p.turnoverAfter)
  const policy = p.bonusPerMonth * p.headcount * p.months
  // break-even: find turnover where avoided cost = policy cost
  let lo = 0, hi = CASE.seasonalTurnover3m
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (base.total - cost(mid).total > policy) lo = mid
    else hi = mid
  }
  const breakEven = base.total - cost(0).total < policy ? null : lo
  return { base, after, policy, avoided: base.total - after.total, net: base.total - after.total - policy, breakEven }
}

export function competitorScenario(p: { multiSkilled: number; premium: number; targeted: number; a: Assumptions }) {
  const annual = CASE.salary * 12
  const matchAll = p.multiSkilled * annual * p.premium
  const targetedCost = p.multiSkilled * annual * p.targeted
  const perLoss = {
    hiring: CASE.hireCost,
    course: p.a.courseCost * 1.5,
    traineeTime: p.a.traineeTimeFTE * 1.5 * CASE.salary,
    ramp: rampLossFTE() * CASE.salary,
    peakDefects: 6 * (CASE.defectNew - CASE.defectExperienced) * p.a.outputValuePerFTE,
  }
  const replacement = Object.values(perLoss).reduce((a, b) => a + b, 0)
  const scenarios = [0.1, 0.25, 0.4].map((share) => ({ share, lost: Math.round(p.multiSkilled * share), cost: Math.round(p.multiSkilled * share) * replacement }))
  return { matchAll, targetedCost, perLoss, replacement, scenarios }
}

// ---------------- narrative ----------------

export function narrative(plan: PlanResult | null, month: number) {
  const req = Math.round(requiredByMonth()[month])
  const gap = req - CASE.permanent
  const parts = [
    `${MONTHS_FULL[month]}: базовая потребность ${req} FTE при текущих допущениях. Постоянный штат даёт ${CASE.permanent} FTE.`,
  ]
  if (gap > 0) parts.push(`Разрыв ${gap} FTE закрывается сочетанием гибкого резерва, подтверждённого роста производительности, опережающего производства и сезонного найма — перестановки сами по себе часов не добавляют.`)
  else parts.push(`Свободно ${-gap} FTE штата. Их можно направить на обучение, кайдзен и задел, а не оставлять простаивать.`)
  if (plan?.ok) {
    const pm = plan.months[month]
    const r = DEPTS.reduce((s, d) => s + pm.dept[d].reserve, 0)
    const n = DEPTS.reduce((s, d) => s + pm.dept[d].recruits, 0)
    const ot = DEPTS.reduce((s, d) => s + pm.dept[d].overtime, 0)
    const red = DEPTS.reduce((s, d) => s + pm.dept[d].req, 0)
    parts.push(`Оптимальный план: потребность после кайдзена ${Math.round(red)} FTE; резерв ${r}, новые сезонные ${n}, сверхурочные ${ot.toFixed(0)} FTE.`)
  }
  return parts.join(' ')
}

export const deptLabel = (d: DeptId) => DEPT_NAME[d]
