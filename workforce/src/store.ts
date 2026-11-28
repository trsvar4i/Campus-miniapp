import { create } from 'zustand'
import { useEffect } from 'react'
import { CASE, DEFAULT_ASSUMPTIONS, type Assumptions, type DeptId } from './engine/case'
import { generateWorkforce, type Employee } from './engine/synthetic'
import { LEVERS_ALL, LEVERS_BASELINE, solvePlan, type Levers, type PlanResult } from './engine/plan'
import type { Assign } from './engine/schedule'
import type { TrainingRow } from './engine/training'

export interface Scenario {
  id: string
  name: string
  note: string
  focusMonth: number
  demandIndex: number[]
  levers: Levers
  availability: number
  skillLoss: Partial<Record<DeptId, number>>
  capacityFactor: Partial<Record<DeptId, number>>
  archived?: boolean
  preset?: boolean
}

const base = (o: Partial<Scenario> & Pick<Scenario, 'id' | 'name' | 'note'>): Scenario => ({
  focusMonth: 11,
  demandIndex: [...CASE.demandIndex],
  levers: { ...LEVERS_ALL },
  availability: 1,
  skillLoss: {},
  capacityFactor: {},
  preset: true,
  ...o,
})

const july = [...CASE.demandIndex]
july[6] = Math.round(45 * (1 + 0.3 * 0.75) * 10) / 10 // +30 % for 3 of ~4 weeks
const ramadan = [...CASE.demandIndex]
ramadan[2] = 100 // March peak kept; Ramadan shock moved to April in this preset
ramadan[3] = 85

export const PRESETS: Scenario[] = [
  base({ id: 'base', name: 'Базовый: Shojinka', note: 'Все рычаги, официальный спрос кейса' }),
  base({ id: 'seasonal', name: 'Стратегия B: только сезонный найм', note: 'Как сейчас: найм под спрос, без резерва и обучения', levers: { ...LEVERS_BASELINE } }),
  base({ id: 'dec', name: 'Сценарий 1 · Декабрьский пик', note: 'Индекс 100, 600 FTE против 420', focusMonth: 11 }),
  base({ id: 'jul', name: 'Сценарий 2 · Июльский спад', note: 'Индекс 45 → 270 FTE, 150 FTE свободно', focusMonth: 6 }),
  base({ id: 'order', name: 'Сценарий 3 · Летний заказ +30%', note: 'Июль +30% на 3 недели, резерв недоступен', focusMonth: 6, demandIndex: july, levers: { ...LEVERS_ALL, reserve: false } }),
  base({ id: 'ramadan', name: 'Сценарий 4 · Сдвиг Рамадана', note: 'Праздничный всплеск переносится на апрель (+15 п.)', focusMonth: 3, demandIndex: ramadan }),
  base({ id: 'competitor', name: 'Сценарий 5 · Конкурент +20%', note: 'Гипотеза: уходит 25% многопрофильных (≈12 квалиф.)', skillLoss: { conf: 9, cul: 3 } }),
  base({ id: 'skill', name: 'Сценарий 6 · Дефицит навыка', note: 'Минус 15 квалифицированных в кондитерском', skillLoss: { conf: 15 } }),
  base({ id: 'equip', name: 'Сценарий 7 · Отказ оборудования', note: 'Кондитерский цех: 85% мощности', capacityFactor: { conf: 0.85 } }),
  base({ id: 'absence', name: 'Стресс · Отсутствие 7%', note: 'Доступно 93% постоянного штата', availability: 0.93 }),
]

export type Route = string
export type Role = 'executive' | 'manager' | 'employee'

interface AuditEntry { ts: string; who: string; action: string }

interface State {
  theme: 'dark' | 'light'
  route: Route
  role: Role
  month: number
  a: Assumptions
  employees: Employee[]
  skillEdits: Record<string, number> // `${emp}|${op}` -> level
  scenarios: Scenario[]
  activeId: string
  plans: Record<string, PlanResult | 'running' | { error: string }>
  trainingRows: TrainingRow[] | null
  published: { at: string; dept: DeptId; month: number; assigns: Assign[] } | null
  audit: AuditEntry[]
  palette: boolean
  presenting: boolean
  set: (p: Partial<State>) => void
  go: (r: Route) => void
  setA: (k: keyof Assumptions, v: number) => void
  editSkill: (emp: string, op: string, lv: number) => void
  upsertScenario: (s: Scenario) => void
  log: (action: string) => void
}

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('wos') ?? '{}')
  } catch {
    return {}
  }
})()

function applyEdits(emps: Employee[], edits: Record<string, number>) {
  if (!Object.keys(edits).length) return emps
  return emps.map((e) => {
    const mine = Object.entries(edits).filter(([k]) => k.startsWith(e.id + '|'))
    if (!mine.length) return e
    const skills = { ...e.skills }
    for (const [k, v] of mine) {
      const op = k.split('|')[1]
      if (v === 0) delete skills[op]
      else skills[op] = v
    }
    return { ...e, skills }
  })
}

const initialA: Assumptions = { ...DEFAULT_ASSUMPTIONS, ...(saved.a ?? {}) }
const initialEdits: Record<string, number> = saved.skillEdits ?? {}

export const useStore = create<State>((set, get) => ({
  theme: saved.theme ?? 'dark',
  route: location.hash.slice(1) || '/',
  role: 'executive',
  month: 11,
  a: initialA,
  employees: applyEdits(generateWorkforce(initialA.seed), initialEdits),
  skillEdits: initialEdits,
  scenarios: [...PRESETS, ...((saved.scenarios ?? []) as Scenario[])],
  activeId: 'base',
  plans: {},
  trainingRows: null,
  published: saved.published ?? null,
  audit: saved.audit ?? [],
  palette: false,
  presenting: false,
  set: (p) => set(p),
  go: (r) => {
    location.hash = r
    set({ route: r })
  },
  setA: (k, v) => {
    const a = { ...get().a, [k]: v }
    const patch: Partial<State> = { a, plans: {} }
    if (k === 'seed') patch.employees = applyEdits(generateWorkforce(v), get().skillEdits)
    set(patch)
  },
  editSkill: (emp, op, lv) => {
    const skillEdits = { ...get().skillEdits, [`${emp}|${op}`]: lv }
    set({ skillEdits, employees: applyEdits(generateWorkforce(get().a.seed), skillEdits), plans: {} })
    get().log(`Изменён уровень навыка ${emp} · ${op} → ${lv}`)
  },
  upsertScenario: (s) => {
    const list = get().scenarios.filter((x) => x.id !== s.id)
    set({ scenarios: [...list, s], plans: { ...get().plans, [s.id]: undefined as never } })
  },
  log: (action) => set({ audit: [{ ts: new Date().toISOString(), who: roleName(get().role), action }, ...get().audit].slice(0, 300) }),
}))

export const roleName = (r: Role) => ({ executive: 'Руководитель (демо)', manager: 'Начальник цеха (демо)', employee: 'Сотрудник (демо)' })[r]

useStore.subscribe((s) => {
  localStorage.setItem(
    'wos',
    JSON.stringify({ theme: s.theme, a: s.a, skillEdits: s.skillEdits, scenarios: s.scenarios.filter((x) => !x.preset), published: s.published, audit: s.audit }),
  )
  document.documentElement.dataset.theme = s.theme
})
document.documentElement.dataset.theme = useStore.getState().theme
window.addEventListener('hashchange', () => useStore.setState({ route: location.hash.slice(1) || '/' }))

export const useScenario = (id?: string) => {
  const s = useStore((st) => st.scenarios.find((x) => x.id === (id ?? st.activeId)))
  return s ?? PRESETS[0]
}

/** Solve (once) and cache the annual plan for a scenario. */
export function usePlan(id?: string): { plan: PlanResult | null; running: boolean; error?: string } {
  const sc = useScenario(id)
  const entry = useStore((s) => s.plans[sc.id])
  const a = useStore((s) => s.a)
  const employees = useStore((s) => s.employees)
  useEffect(() => {
    if (entry) return
    runPlanFor(sc, a, employees)
  }, [entry, sc, a, employees])
  if (!entry || entry === 'running') return { plan: null, running: true }
  if ('error' in entry) return { plan: null, running: false, error: entry.error }
  return { plan: entry, running: false }
}

export async function runPlanFor(sc: Scenario, a: Assumptions, employees: Employee[]) {
  const st = useStore.getState()
  if (st.plans[sc.id] === 'running') return
  useStore.setState({ plans: { ...st.plans, [sc.id]: 'running' } })
  try {
    const p = await solvePlan({ demandIndex: sc.demandIndex, a, levers: sc.levers, employees, availability: sc.availability, skillLoss: sc.skillLoss, capacityFactor: sc.capacityFactor })
    useStore.setState({ plans: { ...useStore.getState().plans, [sc.id]: p } })
  } catch (e) {
    useStore.setState({ plans: { ...useStore.getState().plans, [sc.id]: { error: String(e) } } })
  }
}
