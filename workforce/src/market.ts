import { create } from 'zustand'
import { OP, eligibility, type Employee } from './engine/synthetic'
import type { DeptId } from './engine/case'

export interface Opportunity {
  id: string
  title: string
  dept: DeptId
  op: string
  hours: number
  months: string
  priority: 'высокий' | 'средний' | 'низкий'
  supervisor: string
  safety: string
  bonus: number
  status: 'open' | 'filled' | 'done'
  interested: string[]
  approved: string[]
}

export const useMarket = create<{ list: Opportunity[]; set: (l: Opportunity[]) => void }>((set) => ({
  list: [
    { id: 'O1', title: 'Поддержка упаковки кулинарии', dept: 'cul', op: 'k_pack', hours: 80, months: 'Апр–Май', priority: 'высокий', supervisor: 'Мастер кулинарии', safety: 'Санкнижка', bonus: 300_000, status: 'open', interested: [], approved: [] },
    { id: 'O2', title: 'Холодный цех: летнее меню', dept: 'cul', op: 'k_cold', hours: 120, months: 'Июн–Авг', priority: 'высокий', supervisor: 'Шеф холодного цеха', safety: 'Санкнижка, ХАССП', bonus: 500_000, status: 'open', interested: [], approved: [] },
    { id: 'O3', title: 'Кайдзен: балансировка линии тортов', dept: 'conf', op: 'c_asm', hours: 60, months: 'Июл', priority: 'средний', supervisor: 'Lean-офис', safety: '—', bonus: 250_000, status: 'open', interested: [], approved: [] },
    { id: 'O4', title: 'Тестовые партии новых десертов', dept: 'conf', op: 'c_deco', hours: 40, months: 'Авг', priority: 'средний', supervisor: 'Технолог', safety: '—', bonus: 200_000, status: 'open', interested: [], approved: [] },
    { id: 'O5', title: 'Инвентаризация склада', dept: 'conf', op: 's_wh', hours: 32, months: 'Июн', priority: 'низкий', supervisor: 'Начальник склада', safety: 'Инструктаж по погрузке', bonus: 0, status: 'open', interested: [], approved: [] },
    { id: 'O6', title: 'Наставничество: декор тортов', dept: 'conf', op: 'c_deco', hours: 50, months: 'Апр–Сен', priority: 'высокий', supervisor: 'SAFIA Campus', safety: '—', bonus: 600_000, status: 'open', interested: [], approved: [] },
  ],
  set: (list) => set({ list }),
}))

export interface Weights { skill: number; avail: number; value: number; pref: number; move: number }
export const DEFAULT_W: Weights = { skill: 40, avail: 20, value: 20, pref: 15, move: 15 }

/** Explainable match score. Never uses protected attributes or personality inferences. */
export function matchScore(e: Employee, o: Opportunity, w: Weights) {
  const lv = e.skills[o.op] ?? 0
  const el = eligibility(e, o.op)
  const isMentor = o.id === 'O6'
  const skill = isMentor ? (lv >= 4 ? 1 : 0) : lv >= 3 ? 1 : lv >= 2 ? 0.8 : 0
  const avail = e.contractHours >= 176 ? 1 : 0.6
  const value = OP[o.op].tier === 'skilled' ? 1 : 0.6
  const pref = e.preferred === 'none' ? 0.6 : 1
  const move = o.dept !== e.dept && OP[o.op].dept !== 'shared' ? 1 : 0
  const parts = { skill: skill * w.skill, avail: avail * w.avail, value: value * w.value, pref: pref * w.pref, move: -move * w.move }
  const ok = (isMentor ? lv >= 4 : el.ok)
  return { ok, reasons: el.reasons, parts, score: Object.values(parts).reduce((a, b) => a + b, 0) }
}
