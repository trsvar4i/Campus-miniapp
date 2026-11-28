/// <reference lib="webworker" />
import loadHighs from 'highs'
import wasmUrl from 'highs/runtime?url'

const ready = loadHighs({ locateFile: () => wasmUrl })

self.onmessage = async (ev: MessageEvent) => {
  const { id, lp, options } = ev.data
  try {
    const highs = await ready
    const r = highs.solve(lp, options) as unknown as { Status: string; ObjectiveValue: number; Columns: Record<string, { Primal: number }>; Info?: { mip_gap?: number } }
    const Columns: Record<string, { Primal: number }> = {}
    for (const [k, c] of Object.entries(r.Columns ?? {})) Columns[k] = { Primal: c.Primal }
    ;(self as unknown as Worker).postMessage({ id, result: { Status: r.Status, ObjectiveValue: r.ObjectiveValue, Columns, MipGap: r.Info?.mip_gap } })
  } catch (e) {
    ;(self as unknown as Worker).postMessage({ id, error: String(e) })
  }
}
