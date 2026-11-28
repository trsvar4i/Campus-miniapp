// Deterministic synthetic workforce. These are NOT real SAFIA employees.
import { CASE, DEPTS, PEAK_SPLIT, type DeptId, deptIndex } from './case'

export type OpTier = 'basic' | 'skilled'
export interface Operation {
  id: string
  name: string
  dept: DeptId | 'shared'
  tier: OpTier
  /** share of the department's staffing requirement (shared ops: per department) */
  share: Partial<Record<DeptId, number>>
  cert?: 'sanitary' | 'hotfood' | 'equipment'
  /** operations that make good cross-training targets */
  near: string[]
  /** stations per shift (machine / workplace capacity) */
  stations: number
}

export const OPERATIONS: Operation[] = [
  { id: 'c_prep', name: 'Подготовка сырья (конд.)', dept: 'conf', tier: 'basic', share: { conf: 0.1 }, near: ['c_mix', 'c_dough', 'k_prep'], stations: 40 },
  { id: 'c_mix', name: 'Замес', dept: 'conf', tier: 'skilled', share: { conf: 0.07 }, cert: 'equipment', near: ['c_dough', 'c_bake'], stations: 24 },
  { id: 'c_dough', name: 'Тесто', dept: 'conf', tier: 'skilled', share: { conf: 0.1 }, near: ['c_mix', 'c_bake'], stations: 36 },
  { id: 'c_bake', name: 'Выпечка', dept: 'conf', tier: 'skilled', share: { conf: 0.09 }, cert: 'equipment', near: ['c_cool', 'c_dough'], stations: 28 },
  { id: 'c_cool', name: 'Охлаждение', dept: 'conf', tier: 'basic', share: { conf: 0.05 }, near: ['c_asm', 'c_bake'], stations: 20 },
  { id: 'c_asm', name: 'Сборка тортов', dept: 'conf', tier: 'basic', share: { conf: 0.12 }, near: ['c_deco', 'c_pack'], stations: 44 },
  { id: 'c_deco', name: 'Декор тортов', dept: 'conf', tier: 'skilled', share: { conf: 0.14 }, near: ['c_asm', 'c_qc'], stations: 50 },
  { id: 'c_pack', name: 'Упаковка (конд.)', dept: 'conf', tier: 'basic', share: { conf: 0.16 }, near: ['c_asm', 'k_pack', 's_disp'], stations: 60 },
  { id: 'c_qc', name: 'Контроль качества (конд.)', dept: 'conf', tier: 'skilled', share: { conf: 0.05 }, near: ['c_deco', 'k_qc'], stations: 18 },
  { id: 'k_prep', name: 'Подготовка сырья (кул.)', dept: 'cul', tier: 'basic', share: { cul: 0.14 }, cert: 'sanitary', near: ['k_cold', 'c_prep'], stations: 26 },
  { id: 'k_cold', name: 'Холодный цех', dept: 'cul', tier: 'skilled', share: { cul: 0.18 }, cert: 'sanitary', near: ['k_prep', 'k_port'], stations: 34 },
  { id: 'k_hot', name: 'Горячий цех', dept: 'cul', tier: 'skilled', share: { cul: 0.2 }, cert: 'hotfood', near: ['k_cold', 'k_port'], stations: 36 },
  { id: 'k_port', name: 'Порционирование', dept: 'cul', tier: 'basic', share: { cul: 0.14 }, cert: 'sanitary', near: ['k_pack', 'k_cold'], stations: 28 },
  { id: 'k_pack', name: 'Упаковка (кул.)', dept: 'cul', tier: 'basic', share: { cul: 0.16 }, cert: 'sanitary', near: ['k_port', 'c_pack'], stations: 32 },
  { id: 'k_qc', name: 'Контроль качества (кул.)', dept: 'cul', tier: 'skilled', share: { cul: 0.06 }, cert: 'sanitary', near: ['k_hot', 'c_qc'], stations: 12 },
  { id: 's_wh', name: 'Склад', dept: 'shared', tier: 'basic', share: { conf: 0.04, cul: 0.04 }, near: ['s_disp'], stations: 30 },
  { id: 's_disp', name: 'Отгрузка', dept: 'shared', tier: 'basic', share: { conf: 0.03, cul: 0.04 }, near: ['s_wh', 'c_pack', 'k_pack'], stations: 26 },
  { id: 's_clean', name: 'Санобработка', dept: 'shared', tier: 'basic', share: { conf: 0.03, cul: 0.02 }, cert: 'sanitary', near: ['s_wh'], stations: 20 },
  { id: 's_doc', name: 'Документация', dept: 'shared', tier: 'skilled', share: { conf: 0.02, cul: 0.02 }, near: ['c_qc', 'k_qc'], stations: 10 },
]
export const OP = Object.fromEntries(OPERATIONS.map((o) => [o.id, o])) as Record<string, Operation>

export const LEVEL_NAME = ['Не обучен', 'Стажёр', 'Квалифицирован', 'Эксперт', 'Наставник']

/** ops an employee of a department may be approved for */
export function opsForDept(d: DeptId) {
  return OPERATIONS.filter((o) => o.dept === d || o.dept === 'shared')
}

/** skilled-share of a department's requirement */
export function skilledShare(d: DeptId) {
  return OPERATIONS.filter((o) => o.tier === 'skilled').reduce((s, o) => s + (o.share[d] ?? 0), 0)
}

export interface Employee {
  id: string
  name: string
  dept: DeptId
  primary: string
  skills: Record<string, number> // op -> level 0..4
  experience: number // years
  contractHours: number // per month
  shifts: 'any' | 'morning' | 'evening'
  mobility: boolean // consented to cross-department work
  sanitaryExpiry: string // ISO date
  hotfoodCert: boolean
  preferred: 'morning' | 'evening' | 'none'
  leaveDays: number[] // day-of-week indices unavailable in the demo week
  trainingHistory: { op: string; month: string; result: 'qualified' | 'in_progress' }[]
}

// mulberry32
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FIRST = ['Дилноза', 'Азиз', 'Шахноза', 'Бахтиёр', 'Мадина', 'Жасур', 'Нигора', 'Отабек', 'Зарина', 'Санжар', 'Гулнора', 'Тимур', 'Малика', 'Улугбек', 'Феруза', 'Рустам', 'Камола', 'Шерзод', 'Ойбек', 'Севара', 'Лола', 'Фаррух', 'Нодира', 'Акмаль', 'Дилшод', 'Сабина', 'Ислом', 'Мохира', 'Эльдор', 'Гульчехра', 'Анвар', 'Диёра', 'Бобур', 'Наргиза', 'Сардор', 'Юлдуз']
const LAST = 'АБВГДЕЖЗИКЛМНОПРСТУФХШЮЯ'

/** Permanent staff split proportionally to the annual average departmental requirement. */
export function homeSplit(total = CASE.permanent): Record<DeptId, number> {
  const avg = (d: DeptId) => CASE.demandIndex.reduce((s, x) => s + (PEAK_SPLIT[d] * deptIndex(d, x)) / 100, 0) / 12
  const a = avg('conf'), b = avg('cul')
  const conf = Math.round((total * a) / (a + b))
  return { conf, cul: total - conf }
}

function pickWeighted<T>(r: () => number, items: T[], w: number[]) {
  const sum = w.reduce((a, b) => a + b, 0)
  let x = r() * sum
  for (let i = 0; i < items.length; i++) {
    x -= w[i]
    if (x <= 0) return items[i]
  }
  return items[items.length - 1]
}

export function generateWorkforce(seed = 2026, total = CASE.permanent): Employee[] {
  const r = rng(seed)
  const split = homeSplit(total)
  const out: Employee[] = []
  let n = 0
  for (const d of DEPTS) {
    const ops = opsForDept(d)
    // deterministic primary allocation by largest remainder so shares hold exactly
    const raw = ops.map((o) => (o.share[d] ?? 0) * split[d])
    const base = raw.map(Math.floor)
    let rest = split[d] - base.reduce((a, b) => a + b, 0)
    const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0])
    for (const [, i] of order) if (rest-- > 0) base[i]++
    ops.forEach((o, i) => {
      for (let k = 0; k < base[i]; k++) {
        n++
        const lv = pickWeighted(r, [1, 2, 3, 4], [0.04, 0.58, 0.28, 0.1])
        const exp = lv === 1 ? r() * 0.8 : lv === 2 ? 1 + r() * 4 : lv === 3 ? 3 + r() * 6 : 6 + r() * 10
        const today = new Date('2026-11-28')
        const exp_days = Math.floor(r() * 360) - 20
        const sanitary = new Date(today.getTime() + exp_days * 86400000).toISOString().slice(0, 10)
        out.push({
          id: `E${String(n).padStart(4, '0')}`,
          name: `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}.`,
          dept: d,
          primary: o.id,
          skills: { [o.id]: lv },
          experience: Math.round(exp * 10) / 10,
          contractHours: r() < 0.08 ? 132 : 176,
          shifts: pickWeighted(r, ['any', 'morning', 'evening'] as const, [0.8, 0.14, 0.06]),
          mobility: r() < 0.55,
          sanitaryExpiry: sanitary,
          hotfoodCert: o.id === 'k_hot' ? true : r() < 0.06,
          preferred: pickWeighted(r, ['morning', 'evening', 'none'] as const, [0.45, 0.15, 0.4]),
          leaveDays: r() < 0.1 ? [Math.floor(r() * 7)] : [],
          trainingHistory: [],
        })
      }
    })
  }
  // multi-skilled: exactly round(12% × N) employees qualified (level ≥ 2) in a second distinct operation
  const target = Math.round(CASE.multiSkilledShare * total)
  const idx = out.map((_, i) => i).filter((i) => out[i].skills[out[i].primary] >= 2)
  shuffle(idx, r)
  let made = 0
  for (const i of idx) {
    if (made >= target) break
    const e = out[i]
    const cand = OP[e.primary].near.filter((x) => {
      const o = OP[x]
      return (o.dept === e.dept || o.dept === 'shared' || e.mobility) && x !== e.primary
    })
    if (!cand.length) continue
    const sec = cand[Math.floor(r() * cand.length)]
    if (OP[sec].cert === 'hotfood' && !e.hotfoodCert) continue
    e.skills[sec] = r() < 0.2 ? 3 : 2
    e.trainingHistory.push({ op: sec, month: `202${4 + Math.floor(r() * 2)}-0${1 + Math.floor(r() * 8)}`, result: 'qualified' })
    made++
  }
  // ~9 % are trainees (level 1) in an additional operation
  for (const e of out) {
    if (r() < 0.09) {
      const cand = OP[e.primary].near.filter((x) => e.skills[x] === undefined && (OP[x].dept === e.dept || OP[x].dept === 'shared'))
      if (cand.length) {
        const op = cand[Math.floor(r() * cand.length)]
        e.skills[op] = 1
        e.trainingHistory.push({ op, month: '2026-10', result: 'in_progress' })
      }
    }
  }
  return out
}

function shuffle<T>(a: T[], r: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
}

export const qualifiedOps = (e: Employee) => Object.entries(e.skills).filter(([, l]) => l >= 2).map(([o]) => o)
export const isMultiSkilled = (e: Employee) => qualifiedOps(e).length >= 2
export const isCrossDept = (e: Employee) => qualifiedOps(e).some((o) => OP[o].dept !== 'shared' && OP[o].dept !== e.dept)

/** Eligibility with explicit, explainable rules. */
export function eligibility(e: Employee, opId: string, onDate = '2026-12-01') {
  const o = OP[opId]
  const reasons: { ok: boolean; text: string }[] = []
  const lv = e.skills[opId] ?? 0
  if (lv >= 2) reasons.push({ ok: true, text: `Квалификация: ${LEVEL_NAME[lv]}` })
  else if (lv === 1) reasons.push({ ok: false, text: 'Стажёр — не засчитывается как квалифицированный' })
  else reasons.push({ ok: false, text: 'Нужно обучение и практическая аттестация' })
  if (o.dept !== 'shared' && o.dept !== e.dept) {
    reasons.push(e.mobility ? { ok: true, text: 'Согласие на работу в другом цехе' } : { ok: false, text: 'Нет согласия на межцеховую мобильность' })
  }
  if (o.cert === 'sanitary' || o.cert === 'hotfood') {
    const ok = e.sanitaryExpiry >= onDate
    reasons.push({ ok, text: ok ? `Санкнижка до ${e.sanitaryExpiry}` : `Санкнижка истекла ${e.sanitaryExpiry} — нужно продление` })
  }
  if (o.cert === 'hotfood') reasons.push(e.hotfoodCert ? { ok: true, text: 'Допуск к горячему цеху' } : { ok: false, text: 'Нет допуска к горячему цеху' })
  if (o.cert === 'equipment' && lv < 2) reasons.push({ ok: false, text: 'Нет допуска к оборудованию' })
  return { ok: reasons.every((x) => x.ok), reasons }
}

/** Skill coverage: qualified permanent heads vs peak requirement per operation. */
export function skillCoverage(emps: Employee[], peakFTE: Record<DeptId, number>) {
  return OPERATIONS.map((o) => {
    const required = DEPTS.reduce((s, d) => s + (o.share[d] ?? 0) * peakFTE[d], 0)
    const qualified = emps.filter((e) => (e.skills[o.id] ?? 0) >= 2).length
    const experts = emps.filter((e) => (e.skills[o.id] ?? 0) >= 3).length
    const mentors = emps.filter((e) => (e.skills[o.id] ?? 0) >= 4).length
    const trainees = emps.filter((e) => e.skills[o.id] === 1).length
    return { op: o, required, qualified, experts, mentors, trainees, coverage: qualified / required }
  })
}
