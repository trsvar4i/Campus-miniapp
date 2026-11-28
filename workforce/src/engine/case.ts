// Official SAFIA Shojinka case data and every configurable assumption the models use.
// Each value carries its provenance so the UI can say where a number comes from.

export type Provenance = 'official' | 'assumption' | 'synthetic' | 'target' | 'simulated' | 'measured'

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  official: 'Данные кейса',
  assumption: 'Допущение',
  synthetic: 'Синтетика',
  target: 'Целевое',
  simulated: 'Расчёт модели',
  measured: 'Измерено',
}

export const MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек']
export const MONTHS_FULL = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']

export const CASE = {
  permanent: 420,
  peakFTE: 600,
  lowFTE: 300,
  peakDeficit: 180,
  lowUnused: 120,
  seasonalHires: 180,
  multiSkilledShare: 0.12,
  salary: 4_500_000,
  advertising: 600_000,
  onboarding: 2_500_000,
  hireCost: 3_100_000,
  seasonalTurnover3m: 0.6,
  rampWeeks: 3,
  defectExperienced: 0.015,
  defectNew: 0.045,
  waitPeakMin: 55,
  waitLowMin: 20,
  demandIndex: [85, 80, 100, 70, 60, 50, 45, 50, 70, 80, 90, 100],
  dept: {
    conf: { peak: 100, low: 40 },
    cul: { peak: 100, low: 75 },
  },
}

export type DeptId = 'conf' | 'cul'
export const DEPTS: DeptId[] = ['conf', 'cul']
export const DEPT_NAME: Record<DeptId, string> = { conf: 'Кондитерский', cul: 'Кулинария' }

/** Editable assumptions. Defaults are documented in the methodology page. */
export interface Assumptions {
  seed: number
  shiftMinutes: number
  hoursPerFTEMonth: number
  /** Overtime cap as share of permanent FTE (must be validated against local labour rules). */
  overtimeCap: number
  overtimePremium: number
  /** Output value of one FTE-month, used only to price defects. */
  outputValuePerFTE: number
  unmetPenalty: number
  transferCost: number
  courseCost: number
  traineeTimeFTE: number
  mentorTimeFTE: number
  traineesPerMentor: number
  advanceShare: number
  advanceStorageCost: number
  reserveMax: number
  reserveRetainer: number
  reserveActivation: number
  reserveTurnover3m: number
  kaizenShareOfIdle: number
  /** Proposed waiting target at peak (min/shift); 55 = no improvement. */
  waitTargetPeak: number
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  seed: 2026,
  shiftMinutes: 480,
  hoursPerFTEMonth: 176,
  overtimeCap: 0.08,
  overtimePremium: 1.5,
  outputValuePerFTE: 20_000_000,
  unmetPenalty: 30_000_000,
  transferCost: 150_000,
  courseCost: 1_500_000,
  traineeTimeFTE: 0.35,
  mentorTimeFTE: 0.1,
  traineesPerMentor: 2,
  advanceShare: 0.08,
  advanceStorageCost: 600_000,
  reserveMax: 100,
  reserveRetainer: 2_000_000,
  reserveActivation: 800_000,
  reserveTurnover3m: 0.25,
  kaizenShareOfIdle: 0.3,
  waitTargetPeak: 35,
}

export const ASSUMPTION_META: Record<keyof Assumptions, { label: string; unit: string; note: string }> = {
  seed: { label: 'Seed синтетики', unit: '', note: 'Детерминированная генерация сотрудников' },
  shiftMinutes: { label: 'Длительность смены', unit: 'мин', note: 'Нужна для пересчёта ожидания в FTE' },
  hoursPerFTEMonth: { label: 'Часов в FTE-месяце', unit: 'ч', note: 'Настраивается; не является нормой ТК' },
  overtimeCap: { label: 'Лимит сверхурочных', unit: '% от FTE', note: 'Проверить по трудовому законодательству РУз' },
  overtimePremium: { label: 'Коэффициент оплаты сверхурочных', unit: '×', note: 'Допущение' },
  outputValuePerFTE: { label: 'Стоимость выпуска на FTE-месяц', unit: 'UZS', note: 'Только для оценки потерь от брака' },
  unmetPenalty: { label: 'Штраф за невыполненный спрос', unit: 'UZS / FTE-мес', note: 'Утраченная маржа; нет в кейсе' },
  transferCost: { label: 'Стоимость перевода', unit: 'UZS / FTE-мес', note: 'Координация и адаптация' },
  courseCost: { label: 'Стоимость квалификации', unit: 'UZS', note: 'Курс + практическая аттестация' },
  traineeTimeFTE: { label: 'Время обучаемого', unit: 'FTE-мес', note: '≈ 60 ч на квалификацию' },
  mentorTimeFTE: { label: 'Время наставника', unit: 'FTE-мес / обучаемого', note: '≈ 18 ч' },
  traineesPerMentor: { label: 'Обучаемых на наставника', unit: 'чел / мес', note: 'Ограничение мощности обучения' },
  advanceShare: { label: 'Доля опережающего производства', unit: '% спроса', note: 'Только заморозка полуфабрикатов, ≤ 1 мес' },
  advanceStorageCost: { label: 'Хранение задела', unit: 'UZS / FTE-мес', note: 'Холодильные мощности' },
  reserveMax: { label: 'Макс. гибкий резерв', unit: 'чел', note: 'Возвращающиеся сезонные сотрудники' },
  reserveRetainer: { label: 'Удерживающая выплата резерву', unit: 'UZS / чел / год', note: 'Бонус за возвращение' },
  reserveActivation: { label: 'Активация резерва', unit: 'UZS / чел', note: 'Короткий повторный онбординг' },
  reserveTurnover3m: { label: 'Текучесть резерва за 3 мес', unit: '%', note: 'Допущение; кейс: 60% у новичков' },
  kaizenShareOfIdle: { label: 'Доля простоя на кайдзен', unit: '%', note: 'Предлагаемое распределение' },
  waitTargetPeak: { label: 'Целевое ожидание в пик', unit: 'мин / смену', note: 'Целевое; требует хронометража' },
}

// ---------- derived demand model ----------

/** Seasonality scale s ∈ [-0.1, 1]: 0 at index 50 (representative low season), 1 at index 100.
 *  Together with PEAK_SPLIT it reproduces both 600 FTE (Dec) and 300 FTE (Jun, Aug) exactly. */
export function seasonScale(index: number) {
  return (index - 50) / 50
}

/** Peak FTE split that makes the department low-season indices (40 %, 75 %) reproduce the 300 FTE total:
 *  0.40·c + 0.75·(600 − c) = 300  ⇒  c = 428.57. */
export const PEAK_SPLIT: Record<DeptId, number> = {
  conf: (0.75 * CASE.peakFTE - CASE.lowFTE) / (0.75 - 0.4),
  cul: CASE.peakFTE - (0.75 * CASE.peakFTE - CASE.lowFTE) / (0.75 - 0.4),
}

export function deptIndex(dept: DeptId, totalIndex: number) {
  const { peak, low } = CASE.dept[dept]
  return low + (peak - low) * seasonScale(totalIndex)
}

/** Baseline required FTE per department and month (includes measured waiting time). */
export function baselineDeptFTE(dept: DeptId, month: number, demandIndex: number[] = [...CASE.demandIndex]) {
  return (PEAK_SPLIT[dept] * deptIndex(dept, demandIndex[month])) / 100
}

/** Waiting minutes per shift interpolated between low (20) and peak (55) by demand. */
export function waitMinutes(index: number, waitPeak = CASE.waitPeakMin) {
  const s = Math.max(0, Math.min(1, seasonScale(index)))
  return CASE.waitLowMin + (waitPeak - CASE.waitLowMin) * s
}

/** Required FTE after a waiting-time improvement: the same direct labour, fewer lost minutes. */
export function adjustedFTE(baseFTE: number, index: number, a: Pick<Assumptions, 'shiftMinutes' | 'waitTargetPeak'>) {
  const before = waitMinutes(index)
  const after = waitMinutes(index, a.waitTargetPeak)
  return (baseFTE * (a.shiftMinutes - before)) / (a.shiftMinutes - after)
}

/** Monthly attrition rate that produces the given 3-month cumulative turnover. */
export function monthlyAttrition(turnover3m: number) {
  return 1 - Math.pow(1 - turnover3m, 1 / 3)
}

/** Lost capacity per new hire: linear ramp to full productivity over N weeks ≈ N/2 weeks lost. */
export function rampLossFTE(weeks = CASE.rampWeeks) {
  return weeks / 2 / 4.33
}

export const fmtUZS = (v: number, digits = 1) => {
  const a = Math.abs(v)
  if (a >= 1e9) return `${(v / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: digits })} млрд`
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: digits })} млн`
  return v.toLocaleString('ru-RU', { maximumFractionDigits: 0 })
}
export const fmtN = (v: number, digits = 0) => v.toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: digits })
export const fmtPct = (v: number, digits = 0) => `${(v * 100).toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`
