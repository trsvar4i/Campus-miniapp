// Minimal CPLEX-LP text builder + solver bridge (HiGHS compiled to WebAssembly).

export type Sense = '<=' | '>=' | '='
type Term = [number, string]

export class LP {
  private cost = new Map<string, number>()
  private vars = new Map<string, { lb: number; ub: number; kind: 'c' | 'i' | 'b' }>()
  private rows: string[] = []
  private nameCount = 0
  constructor(public sense: 'Minimize' | 'Maximize' = 'Minimize') {}

  v(name: string, opt: { lb?: number; ub?: number; int?: boolean; bin?: boolean; cost?: number } = {}) {
    if (!this.vars.has(name)) {
      this.vars.set(name, { lb: opt.lb ?? 0, ub: opt.bin ? 1 : opt.ub ?? Infinity, kind: opt.bin ? 'b' : opt.int ? 'i' : 'c' })
    }
    if (opt.cost) this.cost.set(name, (this.cost.get(name) ?? 0) + opt.cost)
    return name
  }
  has(name: string) {
    return this.vars.has(name)
  }
  addCost(name: string, c: number) {
    this.cost.set(name, (this.cost.get(name) ?? 0) + c)
  }
  c(terms: Term[], sense: Sense, rhs: number, name?: string) {
    const merged = new Map<string, number>()
    for (const [k, x] of terms) merged.set(x, (merged.get(x) ?? 0) + k)
    const t = [...merged].filter(([, k]) => Math.abs(k) > 1e-12)
    if (!t.length) return
    const id = name ?? `r${++this.nameCount}`
    this.rows.push(` ${id}: ${expr(t.map(([x, k]) => [k, x]))} ${sense} ${num(rhs)}`)
  }
  toString() {
    const obj = [...this.cost].filter(([, k]) => k !== 0).map(([x, k]) => [k, x] as Term)
    // keep every variable in the model even if it has zero cost
    const objText = obj.length ? expr(obj) : `0 ${[...this.vars.keys()][0]}`
    const bounds: string[] = []
    for (const [n, b] of this.vars) {
      if (b.kind === 'b') continue
      const ub = b.ub === Infinity ? '+inf' : num(b.ub)
      bounds.push(` ${num(b.lb)} <= ${n} <= ${ub}`)
    }
    const gens = [...this.vars].filter(([, b]) => b.kind === 'i').map(([n]) => n)
    const bins = [...this.vars].filter(([, b]) => b.kind === 'b').map(([n]) => n)
    return [
      this.sense,
      ` obj: ${objText}`,
      'Subject To',
      ...this.rows,
      'Bounds',
      ...bounds,
      ...(gens.length ? ['General', ...wrap(gens)] : []),
      ...(bins.length ? ['Binary', ...wrap(bins)] : []),
      'End',
    ].join('\n')
  }
  get size() {
    const ints = [...this.vars.values()].filter((v) => v.kind !== 'c').length
    return { vars: this.vars.size, ints, rows: this.rows.length }
  }
}

function num(x: number) {
  if (!Number.isFinite(x)) return x > 0 ? '1e30' : '-1e30'
  return String(Math.round(x * 1e9) / 1e9)
}
function expr(t: Term[]) {
  const parts: string[] = []
  t.forEach(([k, x], i) => {
    const s = k < 0 ? '-' : '+'
    const a = Math.abs(k)
    const coef = a === 1 ? '' : `${num(a)} `
    parts.push(i === 0 ? `${k < 0 ? '- ' : ''}${coef}${x}` : `${s} ${coef}${x}`)
  })
  const lines: string[] = []
  for (let i = 0; i < parts.length; i += 10) lines.push(parts.slice(i, i + 10).join(' '))
  return lines.join('\n   ')
}
function wrap(names: string[]) {
  const out: string[] = []
  for (let i = 0; i < names.length; i += 12) out.push(' ' + names.slice(i, i + 12).join(' '))
  return out
}

export interface SolveResult {
  status: string
  objective: number
  values: Record<string, number>
  gap: number | null
  ms: number
  size: { vars: number; ints: number; rows: number }
}
export type RawSolve = (lp: string, options: Record<string, unknown>) => Promise<{ Status: string; ObjectiveValue: number; Columns: Record<string, { Primal: number }>; MipGap?: number }>

let backend: RawSolve | null = null
export function setSolverBackend(fn: RawSolve) {
  backend = fn
}

let worker: Worker | null = null
let seq = 0
type RawOut = Awaited<ReturnType<RawSolve>>
const pending = new Map<number, (v: RawOut) => void>()
function browserSolve(lp: string, options: Record<string, unknown>) {
  if (!worker) {
    worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (ev: MessageEvent) => {
      const { id, result, error } = ev.data
      const res = pending.get(id)
      pending.delete(id)
      res?.(error ? { Status: 'Failed: ' + error, ObjectiveValue: NaN, Columns: {} } : result)
    }
  }
  const id = ++seq
  return new Promise<RawOut>((resolve) => {
    pending.set(id, resolve)
    worker!.postMessage({ id, lp, options })
  })
}

export async function solve(model: LP, options: Record<string, unknown> = {}): Promise<SolveResult> {
  const t0 = performance.now()
  const text = model.toString()
  const raw = await (backend ?? browserSolve)(text, { output_flag: false, time_limit: 20, mip_rel_gap: 0.005, ...options })
  const values: Record<string, number> = {}
  for (const [k, c] of Object.entries(raw.Columns ?? {})) values[k] = c.Primal
  return {
    status: raw.Status,
    objective: raw.ObjectiveValue,
    values,
    gap: typeof raw.MipGap === 'number' && Number.isFinite(raw.MipGap) ? raw.MipGap : null,
    ms: performance.now() - t0,
    size: model.size,
  }
}

export const STATUS_RU: Record<string, string> = {
  Optimal: 'Оптимально',
  'Time limit reached': 'Лимит времени — допустимое решение',
  Infeasible: 'Недопустимо',
  Unbounded: 'Неограничено',
}
export const isUsable = (s: string) => s === 'Optimal' || s === 'Time limit reached'
