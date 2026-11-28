import { describe, test, expect } from 'vitest'
import { CASE, DEFAULT_ASSUMPTIONS, PEAK_SPLIT, baselineDeptFTE, monthlyAttrition, adjustedFTE } from '../src/engine/case'
import { generateWorkforce, isMultiSkilled, eligibility, OPERATIONS } from '../src/engine/synthetic'
import { solvePlan, LEVERS_ALL, LEVERS_BASELINE, totalCost, workforceFacts } from '../src/engine/plan'
import { leveling, seasonalSimplified, requiredByMonth, mobilityFlows } from '../src/engine/analytics'
import { optimizeTraining } from '../src/engine/training'
import { optimizeSchedule, validateSchedule, weeklyRequirement, seasonalPlaceholders, type ScheduleCtx } from '../src/engine/schedule'

const emps = generateWorkforce(2026)
const a = DEFAULT_ASSUMPTIONS

describe('case mathematics', () => {
  test('official payroll and hiring figures', () => {
    expect(CASE.permanent * CASE.salary * 12).toBe(22_680_000_000)
    expect(leveling().payroll).toBe(32_400_000_000)
    expect(leveling().hiring).toBe(558_000_000)
    expect(seasonalSimplified().total).toBe(28_098_000_000)
    expect(seasonalSimplified().representativeIdle).toBe(2_700_000_000)
    expect(leveling().representativeIdle).toBe(6_750_000_000)
  })
  test('demand model reproduces 600 / 300 / 270 FTE', () => {
    const r = requiredByMonth()
    expect(r[11]).toBeCloseTo(600, 6)
    expect(r[5]).toBeCloseTo(300, 6)
    expect(r[6]).toBeCloseTo(270, 6)
    expect(PEAK_SPLIT.conf + PEAK_SPLIT.cul).toBeCloseTo(600, 9)
    expect(baselineDeptFTE('conf', 5) / PEAK_SPLIT.conf).toBeCloseTo(0.4, 9)
    expect(baselineDeptFTE('cul', 5) / PEAK_SPLIT.cul).toBeCloseTo(0.75, 9)
  })
  test('attrition 60 % over 3 months', () => {
    expect(Math.pow(1 - monthlyAttrition(0.6), 3)).toBeCloseTo(0.4, 9)
  })
  test('kaizen keeps direct labour constant', () => {
    const after = adjustedFTE(600, 100, a)
    expect(after * (480 - a.waitTargetPeak)).toBeCloseTo(600 * (480 - 55), 6)
  })
})

describe('synthetic workforce', () => {
  test('420 employees, deterministic, 12 % multi-skilled', () => {
    expect(emps).toHaveLength(420)
    expect(generateWorkforce(2026)).toEqual(emps)
    expect(emps.filter(isMultiSkilled).length).toBe(Math.round(0.12 * 420))
  })
  test('trainee is never eligible', () => {
    const e = { ...emps[0], skills: { [emps[0].primary]: 1 } }
    expect(eligibility(e, emps[0].primary).ok).toBe(false)
  })
})

describe('annual plan MILP', async () => {
  const C = await solvePlan({ demandIndex: [...CASE.demandIndex], a, levers: LEVERS_ALL, employees: emps })
  const B = await solvePlan({ demandIndex: [...CASE.demandIndex], a, levers: LEVERS_BASELINE, employees: emps })
  test('solves to optimality and passes every invariant', () => {
    for (const p of [B, C]) {
      expect(p.status).toBe('Optimal')
      expect(p.valid).toBe(true)
    }
  })
  test('Shojinka is cheaper than demand-following seasonal hiring', () => {
    expect(totalCost(C)).toBeLessThan(totalCost(B))
    expect(C.totals.hires).toBeLessThan(B.totals.hires)
  })
  test('permanent workforce unchanged', () => {
    const f = workforceFacts(emps)
    expect(f.home.conf + f.home.cul).toBe(420)
  })
  test('mobility flows conserve employee-hours every month', () => {
    for (let m = 0; m < 12; m++) expect(mobilityFlows(C, m, a).conserved).toBe(true)
  })
  test('infeasible pressure shows up as unmet demand, not hidden', async () => {
    const p = await solvePlan({ demandIndex: CASE.demandIndex.map((x) => x * 1.5), a, levers: { ...LEVERS_ALL, seasonal: false, reserve: false }, employees: emps })
    expect(p.valid).toBe(true)
    expect(p.totals.unmetFTEMonths).toBeGreaterThan(100)
    expect(p.totals.fulfillment).toBeLessThan(1)
  })
})

describe('training MILP', async () => {
  const t = await optimizeTraining({ employees: emps, a, budget: 250e6, targetShare: 0.35 })
  test('respects budget, mentors and one qualification per person', () => {
    expect(t.ok).toBe(true)
    expect(t.budgetUsed).toBeLessThanOrEqual(250e6)
    const ids = t.rows.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const op of OPERATIONS) for (const m of [3, 4, 5, 6, 7, 8]) {
      const n = t.rows.filter((r) => r.op === op.id && r.month === m).length
      const mentors = emps.filter((e) => (e.skills[op.id] ?? 0) >= 4).length
      expect(n).toBeLessThanOrEqual(mentors * a.traineesPerMentor)
    }
  })
})

describe('schedule MILP + validator', async () => {
  const dept = 'cul' as const
  const ctx: ScheduleCtx = { dept, month: 11, date: '2026-12-01', staff: [...emps.filter((e) => e.dept === dept), ...seasonalPlaceholders(dept, 20)], req: weeklyRequirement(dept, 11, a, true) }
  const s = await optimizeSchedule(ctx, 20)
  test('no hard violations in the optimised schedule', () => {
    expect(s.ok).toBe(true)
    expect(validateSchedule(ctx, s.assigns).filter((v) => v.severity === 'hard')).toHaveLength(0)
  })
  test('validator catches double booking, rest and qualification breaches', () => {
    const e = ctx.staff[0]
    const other = ctx.staff.find((x) => (x.skills['k_hot'] ?? 0) < 2 && !x.id.startsWith('S'))!
    const bad = [
      { emp: e.id, day: 0, shift: 'M' as const, op: e.primary },
      { emp: e.id, day: 0, shift: 'E' as const, op: e.primary },
      { emp: e.id, day: 1, shift: 'E' as const, op: e.primary },
      { emp: e.id, day: 2, shift: 'M' as const, op: e.primary },
      { emp: other.id, day: 3, shift: 'M' as const, op: 'k_hot' },
    ]
    const kinds = new Set(validateSchedule(ctx, bad).map((v) => v.kind))
    expect(kinds.has('Пересечение смен')).toBe(true)
    expect(kinds.has('Недостаточный отдых')).toBe(true)
    expect(kinds.has('Нет допуска')).toBe(true)
  })
})
