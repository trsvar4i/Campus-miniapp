// Annual workforce plan — mixed-integer linear program solved by HiGHS.
// Horizon is the planning year April → March, so summer training can serve the Oct–Mar peak.
import {
  CASE, DEPTS, type Assumptions, type DeptId, adjustedFTE, baselineDeptFTE, monthlyAttrition, rampLossFTE,
} from './case'
import { LP, solve, isUsable } from './lp'
import { OPERATIONS, skilledShare, type Employee, homeSplit, qualifiedOps, OP } from './synthetic'

export const PLAN_ORDER = [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2]

export interface Levers {
  seasonal: boolean
  reserve: boolean
  overtime: boolean
  transfers: boolean
  training: boolean
  advance: boolean
  kaizen: boolean
}
export const LEVERS_ALL: Levers = { seasonal: true, reserve: true, overtime: true, transfers: true, training: true, advance: true, kaizen: true }
export const LEVERS_BASELINE: Levers = { seasonal: true, reserve: false, overtime: false, transfers: false, training: false, advance: false, kaizen: false }

export const LEVER_NAME: Record<keyof Levers, string> = {
  seasonal: 'Сезонный найм',
  reserve: 'Гибкий резерв',
  overtime: 'Сверхурочные',
  transfers: 'Межцеховые переводы',
  training: 'Кросс-обучение',
  advance: 'Опережающее производство',
  kaizen: 'Кайдзен: снижение ожидания',
}

export interface PlanInput {
  demandIndex: number[]
  a: Assumptions
  levers: Levers
  employees: Employee[]
  /** share of permanent staff available (absence scenario), 1 = all */
  availability?: number
  /** ε-constraint: max seasonal + reserve headcount in any month (Pareto sweep) */
  hireCap?: number
  /** equipment disruption: max share of requirement that can be produced per dept */
  capacityFactor?: Partial<Record<DeptId, number>>
  /** remove qualified capacity (skill shortage scenario), FTE */
  skillLoss?: Partial<Record<DeptId, number>>
  timeLimit?: number
}

export interface DeptMonth {
  req: number
  skillReq: number
  home: number
  transferIn: number
  transferOut: number
  recruits: number
  hires: number
  rampLoss: number
  reserve: number
  reserveAct: number
  overtime: number
  traineesUp: number
  traineesCross: number
  trainingTime: number
  mentorTime: number
  advanceMade: number
  advanceUsed: number
  unmet: number
  idle: number
  skilledPool: number
  skilledByNew: number
}
export interface PlanMonth {
  m: number
  index: number
  dept: Record<DeptId, DeptMonth>
  crossPool: number
}
export interface Check { name: string; ok: boolean; detail: string }

export interface PlanResult {
  status: string
  ok: boolean
  objective: number
  ms: number
  size: { vars: number; ints: number; rows: number }
  months: PlanMonth[] // calendar order Jan..Dec
  costs: Record<CostKey, number>
  permanentPayroll: number
  totals: {
    hires: number
    reserveActivations: number
    reservePool: number
    seasonalFTEMonths: number
    unmetFTEMonths: number
    requiredFTEMonths: number
    fulfillment: number
    idleFTEMonths: number
    trained: number
    overtimeFTEMonths: number
    transfersFTEMonths: number
    peakSeasonal: number
  }
  checks: Check[]
  valid: boolean
  input: { levers: Levers; demandIndex: number[]; hireCap?: number }
}

export type CostKey = 'seasonalPayroll' | 'hiring' | 'reserve' | 'overtime' | 'training' | 'transfer' | 'storage' | 'defects'
export const COST_NAME: Record<CostKey | 'unmet' | 'permanent', string> = {
  permanent: 'ФОТ постоянного штата',
  seasonalPayroll: 'ФОТ сезонных и резерва',
  hiring: 'Найм и онбординг',
  reserve: 'Удержание и активация резерва',
  overtime: 'Сверхурочные (премия)',
  training: 'Обучение',
  transfer: 'Переводы',
  storage: 'Хранение задела',
  defects: 'Потери от брака новичков',
  unmet: 'Невыполненный спрос (упущ. маржа)',
}

/** Workforce facts the plan needs, derived from the synthetic employee records. */
export function workforceFacts(emps: Employee[]) {
  const home = { conf: 0, cul: 0 } as Record<DeptId, number>
  const skilled = { conf: 0, cul: 0 } as Record<DeptId, number>
  const mentors = { conf: 0, cul: 0 } as Record<DeptId, number>
  const mobile = { conf: 0, cul: 0 } as Record<DeptId, number>
  const cross = { conf: 0, cul: 0 } as Record<DeptId, number> // qualified in the OTHER dept's ops
  for (const e of emps) {
    home[e.dept]++
    const q = qualifiedOps(e)
    if (q.some((o) => OP[o].tier === 'skilled' && OP[o].dept === e.dept)) skilled[e.dept]++
    if (Object.entries(e.skills).some(([o, l]) => l >= 4 && OP[o].dept === e.dept)) mentors[e.dept]++
    if (e.mobility) mobile[e.dept]++
    if (e.mobility && q.some((o) => OP[o].dept !== 'shared' && OP[o].dept !== e.dept)) cross[e.dept]++
  }
  return { home, skilled, mentors, mobile, cross }
}

export function requiredFTE(d: DeptId, m: number, demandIndex: number[], a: Assumptions, kaizen: boolean) {
  const base = baselineDeptFTE(d, m, demandIndex)
  return kaizen ? adjustedFTE(base, demandIndex[m], a) : base
}

export async function solvePlan(input: PlanInput): Promise<PlanResult> {
  const { a, levers: L, demandIndex } = input
  const f = workforceFacts(input.employees)
  const avail = input.availability ?? 1
  const s = CASE.salary / 1e6
  const rn = monthlyAttrition(CASE.seasonalTurnover3m)
  const rr = monthlyAttrition(a.reserveTurnover3m)
  const rho = rampLossFTE()
  const defect = ((CASE.defectNew - CASE.defectExperienced) * a.outputValuePerFTE) / 1e6
  const lp = new LP('Minimize')
  const T = PLAN_ORDER.length
  const req = (d: DeptId, t: number) => requiredFTE(d, PLAN_ORDER[t], demandIndex, a, L.kaizen)
  const sigma = { conf: skilledShare('conf'), cul: skilledShare('cul') }
  const other = (d: DeptId): DeptId => (d === 'conf' ? 'cul' : 'conf')

  const R = lp.v('R', { int: true, ub: L.reserve ? a.reserveMax : 0, cost: a.reserveRetainer / 1e6 })
  let hireTerms: [number, string][] = []

  for (let t = 0; t < T; t++) {
    for (const d of DEPTS) {
      const k = `${d}_${t}`
      const cap = (input.capacityFactor?.[d] ?? 1)
      lp.v(`Nn_${k}`, { int: true, ub: L.seasonal ? 1e4 : 0, cost: s + defect })
      lp.v(`Hn_${k}`, { int: true, cost: CASE.hireCost / 1e6 })
      lp.v(`Nr_${k}`, { int: true, ub: L.reserve ? 1e4 : 0, cost: s })
      lp.v(`Hr_${k}`, { int: true, cost: a.reserveActivation / 1e6 })
      lp.v(`OT_${k}`, { ub: L.overtime ? a.overtimeCap * f.home[d] : 0, cost: a.overtimePremium * s })
      lp.v(`TU_${k}`, { int: true, ub: L.training ? 1e4 : 0, cost: a.courseCost / 1e6 })
      lp.v(`Nsk_${k}`, { cost: defect })
      lp.v(`U_${k}`, { cost: a.unmetPenalty / 1e6 })
      lp.v(`I_${k}`)
      lp.v(`X_${k}`, { ub: L.transfers ? 1e4 : 0, cost: a.transferCost / 1e6 }) // transfer FROM d to other
      lp.v(`TX_${k}`, { int: true, ub: L.training && L.transfers ? 1e4 : 0, cost: a.courseCost / 1e6 }) // d-employees trained for other dept
      lp.v(`A_${k}`, { ub: L.advance && d === 'conf' && t < T - 1 ? a.advanceShare * req(d, t + 1) : 0, cost: a.advanceStorageCost / 1e6 })
      hireTerms.push([1, `Hn_${k}`])

      // seasonal hiring dynamics with attrition (60 % per 3 months for new recruits)
      if (t === 0) {
        lp.c([[1, `Hn_${k}`], [-1, `Nn_${k}`]], '>=', 0)
        lp.c([[1, `Hr_${k}`], [-1, `Nr_${k}`]], '>=', 0)
      } else {
        const p = `${d}_${t - 1}`
        lp.c([[1, `Hn_${k}`], [-1, `Nn_${k}`], [1 - rn, `Nn_${p}`]], '>=', 0)
        lp.c([[1, `Hr_${k}`], [-1, `Nr_${k}`], [1 - rr, `Nr_${p}`]], '>=', 0)
      }

      // skilled pool grows with completed upskilling (qualified the month after training)
      const pool: [number, string][] = []
      for (let j = 0; j < t; j++) pool.push([1, `TU_${d}_${j}`])
      const crossPool: [number, string][] = []
      for (let j = 0; j < t; j++) crossPool.push([1, `TX_${d}_${j}`])

      // transfers limited by employees cross-qualified for the other department
      lp.c([[1, `X_${k}`], ...crossPool.map(([c, v]) => [-c, v] as [number, string])], '<=', f.cross[d] * avail)

      // mentor capacity: upskilling in d + cross-training INTO d are both mentored by d's mentors
      lp.c([[1, `TU_${k}`], [1, `TX_${other(d)}_${t}`]], '<=', f.mentors[d] * a.traineesPerMentor)

      // total labour balance (FTE) — conservation: every FTE is used, idle, or reported as unmet
      const supply: [number, string][] = [
        [-a.traineeTimeFTE, `TU_${k}`],
        [-a.traineeTimeFTE, `TX_${k}`],
        [-a.mentorTimeFTE, `TU_${k}`],
        [-a.mentorTimeFTE, `TX_${other(d)}_${t}`],
        [-1, `X_${k}`],
        [1, `X_${other(d)}_${t}`],
        [1, `Nn_${k}`],
        [-rho, `Hn_${k}`],
        [1, `Nr_${k}`],
        [1, `OT_${k}`],
        [-1, `A_${k}`],
        [1, `U_${k}`],
        [-1, `I_${k}`],
      ]
      if (t > 0) supply.push([1, `A_${d}_${t - 1}`])
      lp.c(supply, '=', req(d, t) - f.home[d] * avail, `bal_${k}`)

      // equipment disruption: produced work cannot exceed capacity share
      if (cap < 1) lp.c([[1, `U_${k}`]], '>=', req(d, t) * (1 - cap))

      // skilled work: qualified permanents (incl. newly upskilled) or novices with a defect premium; reserve covers basic ops
      const loss = input.skillLoss?.[d] ?? 0
      lp.c([[1, `Nsk_${k}`], [-1, `Nn_${k}`]], '<=', 0)
      lp.c([[1, `Nsk_${k}`], [1, `U_${k}`], ...pool], '>=', sigma[d] * req(d, t) - (f.skilled[d] - loss) * avail, `skill_${k}`)
      // upskilling limited by staff not yet skilled
      lp.c([[1, `TU_${k}`], ...pool], '<=', Math.max(0, f.home[d] - f.skilled[d]))
      lp.c([[1, `TX_${k}`], ...crossPool], '<=', Math.max(0, f.mobile[d] - f.cross[d]))
    }
    lp.c([[1, `Nr_conf_${t}`], [1, `Nr_cul_${t}`], [-1, R]], '<=', 0)
    if (input.hireCap !== undefined) lp.c([[1, `Nr_conf_${t}`], [1, `Nr_cul_${t}`], [1, `Nn_conf_${t}`], [1, `Nn_cul_${t}`]], '<=', input.hireCap)
  }
  void hireTerms
  hireTerms = []

  const res = await solve(lp, { time_limit: input.timeLimit ?? 20 })
  return readPlan(res, input, f, { rho, defect, s })
}

function readPlan(
  res: Awaited<ReturnType<typeof solve>>,
  input: PlanInput,
  f: ReturnType<typeof workforceFacts>,
  k: { rho: number; defect: number; s: number },
): PlanResult {
  const { a, levers: L, demandIndex } = input
  const val = (n: string) => Math.max(0, res.values[n] ?? 0)
  const T = PLAN_ORDER.length
  const ok = isUsable(res.status)
  const months: PlanMonth[] = new Array(12)
  const avail = input.availability ?? 1
  const costs: Record<CostKey, number> = { seasonalPayroll: 0, hiring: 0, reserve: 0, overtime: 0, training: 0, transfer: 0, storage: 0, defects: 0 }
  const tot = { hires: 0, reserveActivations: 0, reservePool: val('R'), seasonalFTEMonths: 0, unmetFTEMonths: 0, requiredFTEMonths: 0, fulfillment: 0, idleFTEMonths: 0, trained: 0, overtimeFTEMonths: 0, transfersFTEMonths: 0, peakSeasonal: 0 }
  const checks: Check[] = []
  let maxBal = 0, maxSkill = 0, mentorViol = 0, transferViol = 0, otViol = 0, neg = 0
  const cum: Record<string, number> = { conf: 0, cul: 0, xconf: 0, xcul: 0 }

  for (let t = 0; t < T; t++) {
    const m = PLAN_ORDER[t]
    const dm = {} as Record<DeptId, DeptMonth>
    let seasonalNow = 0
    for (const d of DEPTS) {
      const key = `${d}_${t}`
      const o: DeptId = d === 'conf' ? 'cul' : 'conf'
      const r = requiredFTE(d, m, demandIndex, a, L.kaizen)
      const x: DeptMonth = {
        req: r,
        skillReq: skilledShare(d) * r,
        home: f.home[d] * avail,
        transferOut: val(`X_${key}`),
        transferIn: val(`X_${o}_${t}`),
        recruits: Math.round(val(`Nn_${key}`)),
        hires: Math.round(val(`Hn_${key}`)),
        rampLoss: k.rho * Math.round(val(`Hn_${key}`)),
        reserve: Math.round(val(`Nr_${key}`)),
        reserveAct: Math.round(val(`Hr_${key}`)),
        overtime: val(`OT_${key}`),
        traineesUp: Math.round(val(`TU_${key}`)),
        traineesCross: Math.round(val(`TX_${key}`)),
        trainingTime: a.traineeTimeFTE * (Math.round(val(`TU_${key}`)) + Math.round(val(`TX_${key}`))),
        mentorTime: a.mentorTimeFTE * (Math.round(val(`TU_${key}`)) + Math.round(val(`TX_${o}_${t}`))),
        advanceMade: val(`A_${key}`),
        advanceUsed: t > 0 ? val(`A_${d}_${t - 1}`) : 0,
        unmet: val(`U_${key}`),
        idle: val(`I_${key}`),
        skilledPool: f.skilled[d] * avail + cum[d],
        skilledByNew: val(`Nsk_${key}`),
      }
      dm[d] = x
      // ---- independent validation (recomputed, not read from the solver) ----
      const supply = x.home - x.trainingTime - x.mentorTime - x.transferOut + x.transferIn + x.recruits - x.rampLoss + x.reserve + x.overtime - x.advanceMade + x.advanceUsed
      maxBal = Math.max(maxBal, Math.abs(supply + x.unmet - x.idle - x.req))
      const skillSupply = x.skilledPool + x.skilledByNew + x.unmet
      maxSkill = Math.max(maxSkill, x.skillReq - skillSupply)
      if (x.traineesUp + dmTraineesInto(res, o, t) > f.mentors[d] * a.traineesPerMentor + 1e-6) mentorViol++
      if (x.transferOut > f.cross[d] * avail + cum['x' + d] + 1e-6) transferViol++
      if (x.overtime > a.overtimeCap * f.home[d] + 1e-6) otViol++
      if (Object.values(x).some((v) => v < -1e-6)) neg++
      // costs (UZS)
      costs.seasonalPayroll += (x.recruits + x.reserve) * CASE.salary
      costs.hiring += x.hires * CASE.hireCost
      costs.reserve += x.reserveAct * a.reserveActivation
      costs.overtime += x.overtime * a.overtimePremium * CASE.salary
      costs.training += (x.traineesUp + x.traineesCross) * a.courseCost
      costs.transfer += x.transferOut * a.transferCost
      costs.storage += x.advanceMade * a.advanceStorageCost
      costs.defects += (x.recruits + x.skilledByNew) * k.defect * 1e6
      tot.hires += x.hires
      tot.reserveActivations += x.reserveAct
      tot.seasonalFTEMonths += x.recruits + x.reserve
      tot.unmetFTEMonths += x.unmet
      tot.requiredFTEMonths += x.req
      tot.idleFTEMonths += x.idle
      tot.trained += x.traineesUp + x.traineesCross
      tot.overtimeFTEMonths += x.overtime
      tot.transfersFTEMonths += x.transferOut
      seasonalNow += x.recruits + x.reserve
      cum[d] += x.traineesUp
      cum['x' + d] += x.traineesCross
    }
    tot.peakSeasonal = Math.max(tot.peakSeasonal, seasonalNow)
    months[m] = { m, index: demandIndex[m], dept: dm, crossPool: f.cross.conf + f.cross.cul + cum.xconf + cum.xcul }
  }
  costs.reserve += tot.reservePool * a.reserveRetainer
  tot.fulfillment = 1 - tot.unmetFTEMonths / tot.requiredFTEMonths

  if (ok) {
    checks.push({ name: 'Сохранение трудочасов', ok: maxBal < 0.01, detail: `макс. расхождение баланса ${maxBal.toFixed(4)} FTE` })
    checks.push({ name: 'Постоянный штат не изменён', ok: f.home.conf + f.home.cul === CASE.permanent || f.home.conf + f.home.cul === input.employees.length, detail: `${f.home.conf} + ${f.home.cul} = ${f.home.conf + f.home.cul} чел.` })
    checks.push({ name: 'Квалифицированная работа покрыта', ok: maxSkill < 0.01, detail: maxSkill < 0.01 ? 'квалифицированными, резервом или учтено как невыполненное' : `дефицит ${maxSkill.toFixed(2)} FTE` })
    checks.push({ name: 'Мощность наставников', ok: mentorViol === 0, detail: mentorViol ? `${mentorViol} нарушений` : 'обучаемых не больше, чем могут вести наставники' })
    checks.push({ name: 'Переводы только квалифицированных', ok: transferViol === 0, detail: transferViol ? `${transferViol} нарушений` : 'переводы ≤ числа допущенных в другой цех' })
    checks.push({ name: 'Сверхурочные в лимите', ok: otViol === 0, detail: `лимит ${Math.round(a.overtimeCap * 100)}% от штата цеха` })
    checks.push({ name: 'Нет отрицательных значений', ok: neg === 0, detail: neg ? `${neg} отрицательных` : 'все величины ≥ 0' })
  }
  return {
    status: res.status,
    ok,
    objective: res.objective,
    ms: res.ms,
    size: res.size,
    months,
    costs,
    permanentPayroll: (f.home.conf + f.home.cul) * CASE.salary * 12,
    totals: tot,
    checks,
    valid: ok && checks.every((c) => c.ok),
    input: { levers: L, demandIndex, hireCap: input.hireCap },
  }

  function dmTraineesInto(r: typeof res, from: DeptId, t: number) {
    return Math.round(Math.max(0, r.values[`TX_${from}_${t}`] ?? 0))
  }
}

export const totalCost = (p: PlanResult, withPermanent = true) =>
  Object.values(p.costs).reduce((s, x) => s + x, 0) + (withPermanent ? p.permanentPayroll : 0)

/** ε-constraint Pareto sweep over the peak number of external (seasonal + reserve) workers. */
export async function paretoSweep(base: Omit<PlanInput, 'hireCap'>, steps = 7) {
  const free = await solvePlan(base)
  if (!free.ok) return [free]
  const maxH = free.totals.peakSeasonal
  const out: PlanResult[] = [free]
  for (let i = 1; i <= steps; i++) {
    const cap = Math.round(maxH * (1 - i / steps))
    out.push(await solvePlan({ ...base, hireCap: cap, timeLimit: 8 }))
  }
  return out
}

export function skillGapByOp(emps: Employee[], peak: Record<DeptId, number>) {
  return OPERATIONS.map((o) => {
    const need = DEPTS.reduce((s, d) => s + (o.share[d] ?? 0) * peak[d], 0)
    const q = emps.filter((e) => (e.skills[o.id] ?? 0) >= 2).length
    return { op: o, need, qualified: q, gap: Math.max(0, need - q) }
  })
}

export const homeFTE = () => homeSplit()
