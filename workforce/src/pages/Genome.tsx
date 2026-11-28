import { useEffect, useMemo, useRef, useState } from 'react'
import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY, type SimulationNodeDatum } from 'd3-force'
import { useStore } from '../store'
import { DEPT_NAME, PEAK_SPLIT, fmtN, fmtPct } from '../engine/case'
import { OPERATIONS, OP, LEVEL_NAME, isMultiSkilled, skillCoverage, type Employee } from '../engine/synthetic'
import { redundancy } from '../engine/analytics'
import { applyTraining } from '../engine/training'
import { Page, Panel, Seg, Kpi, Slider, useColors } from '../ui/kit'

interface N extends SimulationNodeDatum { id: string; kind: 'dept' | 'op' | 'emp'; label: string; r: number; e?: Employee; dept?: string; tier?: string }
interface L { source: N | string; target: N | string; lv: number }

export default function Genome() {
  const base = useStore((s) => s.employees)
  const rows = useStore((s) => s.trainingRows)
  const go = useStore((s) => s.go)
  const c = useColors()
  const [view, setView] = useState<'now' | 'target'>('now')
  const [focus, setFocus] = useState<string>('')
  const [q, setQ] = useState('')
  const [lost, setLost] = useState(0)
  const [hover, setHover] = useState<N | null>(null)
  const emps = useMemo(() => (view === 'target' && rows ? applyTraining(base, rows) : base), [view, rows, base])

  // fragility: remove N most-connected experts (deterministic: highest number of expert skills, then ID)
  const removed = useMemo(() => {
    const ex = emps.filter((e) => Object.values(e.skills).some((l) => l >= 3)).sort((a, b) => Object.values(b.skills).filter((l) => l >= 3).length - Object.values(a.skills).filter((l) => l >= 3).length || a.id.localeCompare(b.id))
    return new Set(ex.slice(0, lost).map((e) => e.id))
  }, [emps, lost])
  const live = emps.filter((e) => !removed.has(e.id))
  const cov = skillCoverage(live, PEAK_SPLIT)
  const red = redundancy(live)

  const graph = useMemo(() => {
    const nodes: N[] = [
      { id: 'D_conf', kind: 'dept', label: DEPT_NAME.conf, r: 16, fx: -260, fy: 0 },
      { id: 'D_cul', kind: 'dept', label: DEPT_NAME.cul, r: 16, fx: 260, fy: 0 },
      ...OPERATIONS.map((o) => ({ id: o.id, kind: 'op' as const, label: o.name, r: 7, dept: o.dept, tier: o.tier })),
      ...emps.map((e) => ({ id: e.id, kind: 'emp' as const, label: e.name, r: isMultiSkilled(e) ? 3.4 : 2.4, e, dept: e.dept })),
    ]
    const links: L[] = []
    for (const o of OPERATIONS) {
      if (o.dept === 'shared') { links.push({ source: o.id, target: 'D_conf', lv: 9 }); links.push({ source: o.id, target: 'D_cul', lv: 9 }) }
      else links.push({ source: o.id, target: `D_${o.dept}`, lv: 9 })
    }
    for (const e of emps) for (const [o, l] of Object.entries(e.skills)) if (l >= 1) links.push({ source: e.id, target: o, lv: l })
    return { nodes, links }
  }, [emps])

  const canvas = useRef<HTMLCanvasElement>(null)
  const tf = useRef({ x: 0, y: 0, k: 1 })
  const state = useRef({ focus, q, removed, hover: null as N | null, c })
  state.current = { focus, q, removed, hover, c }

  useEffect(() => {
    const cv = canvas.current!
    const ctx = cv.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    const resize = () => {
      cv.width = cv.clientWidth * dpr
      cv.height = cv.clientHeight * dpr
      if (!tf.current.x) tf.current = { x: cv.clientWidth / 2, y: cv.clientHeight / 2, k: Math.min(1, cv.clientWidth / 1100) }
    }
    resize()
    const sim = forceSimulation<N>(graph.nodes)
      .force('link', forceLink<N, L>(graph.links).id((d) => d.id).distance((l) => (l.lv === 9 ? 110 : 26 + (4 - l.lv) * 6)).strength((l) => (l.lv === 9 ? 0.5 : l.lv >= 2 ? 0.35 : 0.06)))
      .force('charge', forceManyBody<N>().strength((d) => (d.kind === 'op' ? -260 : d.kind === 'dept' ? -400 : -9)))
      .force('collide', forceCollide<N>().radius((d) => d.r + 1.2))
      .force('x', forceX<N>(0).strength(0.02))
      .force('y', forceY<N>(0).strength(0.04))
      .alphaDecay(0.025)
    const draw = () => {
      const { focus, q, removed, hover, c } = state.current
      const t = tf.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight)
      ctx.translate(t.x, t.y)
      ctx.scale(t.k, t.k)
      const ql = q.toLowerCase()
      const hit = (n: N) => {
        if (focus) {
          if (n.kind === 'op') return n.id === focus || (focus.startsWith('D_') && (n.dept === focus.slice(2) || n.dept === 'shared'))
          if (n.kind === 'emp') return focus.startsWith('D_') ? n.dept === focus.slice(2) : (n.e!.skills[focus] ?? 0) >= 1
          return n.id === focus || !focus.startsWith('D_')
        }
        if (ql) return n.label.toLowerCase().includes(ql) || n.id.toLowerCase().includes(ql)
        return true
      }
      for (const l of graph.links) {
        const s = l.source as N, d = l.target as N
        if (s.x === undefined || d.x === undefined) continue
        const on = hit(s) && hit(d)
        const dim = (focus || ql) && !on
        if (removed.has(s.id)) continue
        ctx.strokeStyle = l.lv === 9 ? c.line : l.lv === 1 ? c.train : l.lv >= 4 ? c.goldDeep : (OP[d.id]?.dept !== 'shared' && OP[d.id]?.dept !== s.dept ? c.rose : (c.dark ? 'rgba(205,170,105,0.35)' : 'rgba(150,115,60,0.35)'))
        ctx.globalAlpha = dim ? 0.04 : l.lv === 1 ? 0.5 : l.lv === 9 ? 0.6 : 0.55
        ctx.lineWidth = l.lv === 9 ? 1.2 : l.lv >= 3 ? 0.9 : 0.6
        if (l.lv === 1) ctx.setLineDash([2, 2])
        ctx.beginPath(); ctx.moveTo(s.x, s.y!); ctx.lineTo(d.x, d.y!); ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.globalAlpha = 1
      for (const n of graph.nodes) {
        if (n.x === undefined) continue
        const on = hit(n)
        const gone = removed.has(n.id)
        ctx.globalAlpha = (focus || ql) && !on ? 0.12 : 1
        if (n.kind === 'emp') {
          ctx.fillStyle = gone ? c.crit : isMultiSkilled(n.e!) ? c.gold : (c.dark ? '#7d6e60' : '#a8957f')
          ctx.beginPath(); ctx.arc(n.x, n.y!, n.r, 0, Math.PI * 2); ctx.fill()
        } else if (n.kind === 'op') {
          const cv2 = covOf(n.id)
          ctx.fillStyle = c.surface
          ctx.strokeStyle = n.tier === 'skilled' ? (cv2 < 0.75 ? c.crit : cv2 < 1 ? c.warn : c.ok) : c.muted
          ctx.lineWidth = 2.2
          ctx.beginPath(); ctx.arc(n.x, n.y!, n.r + (n.tier === 'skilled' ? 2 : 0), 0, Math.PI * 2); ctx.fill(); ctx.stroke()
          ctx.fillStyle = c.text
          ctx.font = '600 11px Manrope Variable, sans-serif'
          ctx.fillText(n.label.replace(/ \((конд|кул)\.\)/, ''), n.x + 12, n.y! + 4)
        } else {
          ctx.fillStyle = c.dark ? '#f6f0e6' : '#30251f'
          ctx.beginPath(); ctx.arc(n.x, n.y!, n.r, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = c.text
          ctx.font = '700 13px Manrope Variable, sans-serif'
          ctx.fillText(n.label.toUpperCase(), n.x - 40, n.y! - 24)
        }
        if (hover && hover.id === n.id) {
          ctx.strokeStyle = c.gold; ctx.lineWidth = 2
          ctx.beginPath(); ctx.arc(n.x, n.y!, n.r + 4, 0, Math.PI * 2); ctx.stroke()
        }
      }
      ctx.globalAlpha = 1
    }
    const covMap = new Map<string, number>()
    function covOf(id: string) { return covMap.get(id) ?? 1 }
    ;(cv as unknown as { setCov: (m: Map<string, number>) => void }).setCov = (m) => { covMap.clear(); m.forEach((v, k) => covMap.set(k, v)) }
    sim.on('tick', draw)
    let raf = 0
    const loop = () => { draw(); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)

    // interaction: pan, zoom, hover, click
    let drag: { x: number; y: number } | null = null
    const pick = (ev: MouseEvent) => {
      const rect = cv.getBoundingClientRect()
      const t = tf.current
      const x = (ev.clientX - rect.left - t.x) / t.k, y = (ev.clientY - rect.top - t.y) / t.k
      let best: N | null = null, bd = 12 / t.k
      for (const n of graph.nodes) {
        const d = Math.hypot((n.x ?? 0) - x, (n.y ?? 0) - y)
        if (d < Math.max(bd, n.r + 2)) { bd = d; best = n }
      }
      return best
    }
    const onDown = (ev: MouseEvent) => { drag = { x: ev.clientX, y: ev.clientY } }
    const onMove = (ev: MouseEvent) => {
      if (drag) {
        tf.current.x += ev.clientX - drag.x; tf.current.y += ev.clientY - drag.y
        drag = { x: ev.clientX, y: ev.clientY }
      } else {
        const n = pick(ev)
        setHover(n)
        cv.style.cursor = n ? 'pointer' : 'grab'
      }
    }
    const onUp = (ev: MouseEvent) => {
      const moved = drag && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 3
      drag = null
      if (moved) return
      const n = pick(ev)
      if (!n) return
      if (n.kind === 'emp') go(`/app/people/${n.id}`)
      else setFocus((f) => (f === n.id ? '' : n.id))
    }
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault()
      const rect = cv.getBoundingClientRect()
      const t = tf.current
      const k = Math.max(0.3, Math.min(4, t.k * (ev.deltaY < 0 ? 1.12 : 0.89)))
      const mx = ev.clientX - rect.left, my = ev.clientY - rect.top
      t.x = mx - ((mx - t.x) * k) / t.k; t.y = my - ((my - t.y) * k) / t.k; t.k = k
    }
    cv.addEventListener('mousedown', onDown)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    cv.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('resize', resize)
    return () => {
      sim.stop(); cancelAnimationFrame(raf)
      cv.removeEventListener('mousedown', onDown); window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp)
      cv.removeEventListener('wheel', onWheel); window.removeEventListener('resize', resize)
    }
  }, [graph, go])

  useEffect(() => {
    const m = new Map(cov.map((x) => [x.op.id, x.coverage]))
    ;(canvas.current as unknown as { setCov?: (m: Map<string, number>) => void })?.setCov?.(m)
  }, [cov])

  const multi = live.filter(isMultiSkilled).length
  const skilledCov = cov.filter((x) => x.op.tier === 'skilled')
  const backupShare = red.filter((r) => r.backup > 0).length / red.length
  const critical = red.filter((r) => r.op.tier === 'skilled' && (r.singlePoint || (cov.find((x) => x.op.id === r.op.id)?.coverage ?? 1) < 0.75))

  return (
    <Page title="Карта навыков" lead="Кто какие операции умеет. Наведите на точку или операцию, колесом мыши — масштаб.">
      <div className="kpis" style={{ marginBottom: 16 }}>
        <Kpi label="Умеют 2+ операции" value={fmtPct(multi / live.length)} sub={`${multi} из ${live.length} человек`} prov={view === 'target' ? 'target' : 'synthetic'} />
        <Kpi label="Операции с подменой" value={fmtPct(backupShare)} sub="есть кто подменит из другой операции" prov="synthetic" />
        <Kpi label="Рискованных операций" value={critical.length} sub="мало людей или 1 наставник" prov="simulated" tone={critical.length ? 'down' : 'up'} />
        <Kpi label="Сложные операции закрыты в пик на" value={fmtPct(skilledCov.reduce((s, x) => s + Math.min(1, x.coverage), 0) / skilledCov.length)} sub="без обучения" prov="simulated" />
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px', alignItems: 'start' }}>
        <Panel pad={false}>
          <div className="row wrap" style={{ padding: 12, gap: 10, borderBottom: '1px solid var(--line)' }}>
            <Seg value={view} onChange={setView} options={[{ v: 'now', l: 'Сейчас' }, { v: 'target', l: 'После обучения' }]} />
            <input className="input" placeholder="Найти сотрудника или операцию" value={q} onChange={(e) => { setQ(e.target.value); setFocus('') }} style={{ width: 220 }} />
            <select className="select" value={focus} onChange={(e) => setFocus(e.target.value)}>
              <option value="">Подсветка: всё</option>
              <option value="D_conf">Цех: кондитерский</option>
              <option value="D_cul">Цех: кулинария</option>
              {OPERATIONS.map((o) => <option key={o.id} value={o.id}>Навык: {o.name}</option>)}
            </select>
            {(focus || q) && <button className="btn sm ghost" onClick={() => { setFocus(''); setQ('') }}>Сбросить</button>}
          </div>
          <div style={{ position: 'relative' }}>
            <canvas ref={canvas} style={{ width: '100%', height: 620, display: 'block', cursor: 'grab' }} />
            {hover && (
              <div className="panel small" style={{ position: 'absolute', left: 12, bottom: 12, padding: '8px 10px', maxWidth: 340, pointerEvents: 'none' }}>
                {hover.kind === 'emp' ? (
                  <><b>{hover.e!.name}</b> <span className="faint">{hover.id} · {DEPT_NAME[hover.e!.dept]}</span>
                    <div className="muted">{Object.entries(hover.e!.skills).map(([o, l]) => `${OP[o].name}: ${LEVEL_NAME[l]}`).join(' · ')}</div></>
                ) : hover.kind === 'op' ? (() => { const x = cov.find((y) => y.op.id === hover.id)!; return <><b>{hover.label}</b><div className="muted">Квалиф. {x.qualified} · эксперты {x.experts} · наставники {x.mentors} · стажёры {x.trainees}<br />Пиковая потребность {fmtN(x.required)} → покрытие {fmtPct(x.coverage)}</div></> })() : <b>{hover.label}</b>}
              </div>
            )}

          </div>
          <div className="legend" style={{ padding: '10px 14px', borderTop: '1px solid var(--line)' }}>
            <span><i style={{ background: c.gold, borderRadius: 5 }} />умеет 2+ операции</span>
            <span><i style={{ background: c.dark ? '#7d6e60' : '#a8957f', borderRadius: 5 }} />одна операция</span>
            <span><i style={{ background: c.rose }} />допуск в другой цех</span>
            <span><i style={{ background: c.train }} />учится</span>
            <span className="faint">колесо мыши — масштаб, перетаскивание — сдвиг</span>
          </div>
        </Panel>
        <div className="stack" style={{ gap: 14 }}>
          <Panel title="Что если уйдут опытные">
            <Slider label="Убрать самых опытных экспертов" value={lost} min={0} max={40} onChange={setLost} fmt={(v) => `${v} чел.`} />
            <div className="small muted" style={{ marginTop: 6 }}>Убирает самых опытных экспертов, чтобы показать, где система держится на нескольких людях. Это проверка, а не прогноз.</div>
          </Panel>
          <Panel title="Рискованные операции">
            {critical.length === 0 ? <div className="small muted">Нет навыков ниже порога.</div> : critical.map((r) => {
              const x = cov.find((y) => y.op.id === r.op.id)!
              return (
                <div className="check" key={r.op.id}>
                  <span className="dot" style={{ background: x.coverage < 0.75 ? 'var(--crit)' : 'var(--warn)' }} />
                  <div>
                    <b>{r.op.name}</b>
                    <div className="small muted">
                      {x.qualified} из {fmtN(x.required)} в пик · экспертов {r.experts} · наставников {r.mentors}
                      {r.mentors <= 1 && ' · обучение упирается в 1 наставника'}
                    </div>
                  </div>
                </div>
              )
            })}
          </Panel>
        </div>
      </div>
    </Page>
  )
}
