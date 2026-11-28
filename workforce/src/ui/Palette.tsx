import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowRight, MessageCircleQuestion, User, CornerDownLeft } from 'lucide-react'
import { useStore, runPlanFor, PRESETS } from '../store'
import { SCREENS } from '../App'
import { CASE, MONTHS_FULL, DEPTS, fmtUZS, fmtPct, DEPT_NAME, PEAK_SPLIT } from '../engine/case'
import { requiredByMonth, leveling, seasonalSimplified } from '../engine/analytics'
import { peakGaps } from '../engine/training'
import { skillCoverage, isMultiSkilled } from '../engine/synthetic'
import { totalCost } from '../engine/plan'

interface Item { key: string; icon: ReactNode; label: ReactNode; hint?: string; run: () => void }

/** Deterministic intent handling: answers are computed by the engine, never generated. */
function answer(q: string): { text: ReactNode; route?: string } | null {
  const s = q.toLowerCase()
  const st = useStore.getState()
  const monthIdx = MONTHS_FULL.findIndex((m) => s.includes(m.toLowerCase().slice(0, 4)))
  const req = requiredByMonth()
  const plan = st.plans.base
  const ready = plan && typeof plan === 'object' && 'months' in plan ? plan : null

  if (/сезонн|нанять|найм/.test(s)) {
    const m = monthIdx >= 0 ? monthIdx : 11
    const gap = Math.round(req[m] - CASE.permanent)
    let extra = ''
    if (ready) {
      const pm = ready.months[m]
      const r = DEPTS.reduce((a, d) => a + pm.dept[d].reserve, 0)
      const n = DEPTS.reduce((a, d) => a + pm.dept[d].recruits, 0)
      extra = ` Оптимальный план (расчёт HiGHS): резерв ${r}, новых сезонных ${n}, остальное — кайдзен-эффект и сверхурочные.`
    }
    return {
      text: <>{MONTHS_FULL[m]}: потребность <b>{Math.round(req[m])} FTE</b> (кейс, линейное допущение), штат 420 → разрыв <b>{Math.max(0, gap)} FTE</b>.{extra}</>,
      route: '/app/optimizer',
    }
  }
  if (/навык|обуч|летом|квалиф/.test(s)) {
    const g = peakGaps(st.employees).filter((x) => x.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 4)
    return {
      text: <>Наибольший пиковый дефицит квалифицированных (синтетические данные): {g.map((x) => `${x.op.name} — ${Math.round(x.gap)}`).join('; ')}. Обучение лучше ставить на апрель–сентябрь, когда есть свободные часы.</>,
      route: '/app/training',
    }
  }
  const pct = s.match(/(\d+)\s*%/)
  if (pct && /спрос|вырас|увелич/.test(s)) {
    const k = 1 + +pct[1] / 100
    const id = `demand_${pct[1]}`
    const sc = { ...PRESETS[0], id, preset: false, name: `Спрос +${pct[1]}%`, note: 'Создан ассистентом', demandIndex: CASE.demandIndex.map((x) => Math.round(x * k * 10) / 10) }
    st.upsertScenario(sc)
    st.set({ activeId: id })
    runPlanFor(sc, st.a, st.employees)
    st.log(`Ассистент создал сценарий «${sc.name}»`)
    return { text: <>Создан сценарий «Спрос +{pct[1]}%». Декабрь: {Math.round(req[11] * k)} FTE против 420. Решатель пересчитывает план — результат в Оптимизаторе.</>, route: '/app/optimizer' }
  }
  if (/600|выравн|сравн|стратег/.test(s)) {
    const A = leveling(), B = seasonalSimplified()
    return {
      text: <>Выравнивание 600 чел.: <b>{fmtUZS(A.total)} UZS</b>; сезонный найм (упрощённо, как в кейсе): <b>{fmtUZS(B.total)} UZS</b>{ready ? <>; оптимизированный Shojinka: <b>{fmtUZS(totalCost(ready))} UZS</b></> : null}.</>,
      route: '/app/finance',
    }
  }
  if (/дефицит|недостат|нехват|покрыт/.test(s)) {
    const cov = skillCoverage(st.employees, PEAK_SPLIT).filter((c) => c.op.tier === 'skilled').sort((a, b) => a.coverage - b.coverage).slice(0, 3)
    return { text: <>Минимальное покрытие в пик: {cov.map((c) => `${c.op.name} ${fmtPct(c.coverage)}`).join(', ')}.</>, route: '/app/skills/matrix' }
  }
  if (/многопроф|мульти/.test(s)) {
    const n = st.employees.filter(isMultiSkilled).length
    return { text: <>Сейчас многопрофильны {n} из {st.employees.length} ({fmtPct(n / st.employees.length)}). Цель и стоимость — в Обучении.</>, route: '/app/training' }
  }
  if (/кулинар|кондит/.test(s)) {
    const d = /кулинар/.test(s) ? 'cul' : 'conf'
    return { text: <>{DEPT_NAME[d]}: пик 100, спад {CASE.dept[d].low}% (кейс). Летом кондитерский теряет 60% загрузки, кулинария — 25%: кулинария не поглотит всех высвобожденных.</>, route: '/app/capacity/flows' }
  }
  return null
}

export function Palette() {
  const open = useStore((s) => s.palette)
  const set = useStore((s) => s.set)
  const go = useStore((s) => s.go)
  const employees = useStore((s) => s.employees)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [ans, setAns] = useState<ReturnType<typeof answer>>(null)
  useEffect(() => {
    if (open) {
      setQ('')
      setAns(null)
      setSel(0)
    }
  }, [open])

  const items = useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase()
    const pages = SCREENS.filter((p) => !s || p.l.toLowerCase().includes(s)).map((p) => ({
      key: p.r, icon: <p.i size={15} />, label: p.l, hint: 'Перейти', run: () => go(p.r),
    }))
    const emps = s.length > 1 ? employees.filter((e) => e.name.toLowerCase().includes(s) || e.id.toLowerCase().includes(s)).slice(0, 6).map((e) => ({
      key: e.id, icon: <User size={15} />, label: <>{e.name} <span className="faint">· {e.id} · {DEPT_NAME[e.dept]}</span></>, hint: 'Профиль', run: () => go(`/app/people/${e.id}`),
    })) : []
    const ask: Item[] = s.length > 3 ? [{ key: 'ask', icon: <MessageCircleQuestion size={15} />, label: <>Спросить: «{q}»</>, hint: 'Enter', run: () => setAns(answer(q) ?? { text: 'Не понял вопрос. Попробуйте: «Сколько сезонных нужно в декабре?», «Какие навыки развивать летом?», «Что если спрос вырастет на 20%?», «Сравни с 600 сотрудниками».' }) }] : []
    return [...ask, ...pages, ...emps]
  }, [q, employees, go])

  if (!open) return null
  const close = () => set({ palette: false })
  return (
    <>
      <div className="overlay" onClick={close} />
      <div className="palette" role="dialog" aria-label="Командная палитра">
        <input
          autoFocus
          placeholder="Раздел, сотрудник или вопрос — например, «сколько сезонных нужно в декабре?»"
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); setAns(null) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(items.length - 1, x + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(0, x - 1)) }
            if (e.key === 'Enter') {
              const it = items[sel]
              if (!it) return
              it.run()
              if (it.key !== 'ask') close()
            }
          }}
        />
        {ans && (
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
            <div className="row tiny faint" style={{ marginBottom: 6 }}>Ответ посчитан моделью, без нейросети</div>
            <div style={{ fontSize: 14 }}>{ans.text}</div>
            {ans.route && (
              <button className="btn sm" style={{ marginTop: 10 }} onClick={() => { go(ans.route!); close() }}>
                Открыть расчёт <ArrowRight size={13} />
              </button>
            )}
          </div>
        )}
        <div style={{ maxHeight: 380, overflowY: 'auto', padding: '6px 0' }}>
          {items.map((it, i) => (
            <div key={it.key} className={`item ${i === sel ? 'on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => { it.run(); if (it.key !== 'ask') close() }}>
              {it.icon}
              <span style={{ flex: 1 }}>{it.label}</span>
              {i === sel && <span className="faint tiny row"><CornerDownLeft size={12} /> {it.hint}</span>}
            </div>
          ))}
        </div>
        <div className="row faint tiny" style={{ padding: '8px 18px', borderTop: '1px solid var(--line)', gap: 14 }}>
          <span><kbd>↑↓</kbd> выбор</span><span><kbd>Enter</kbd> открыть</span><span><kbd>Esc</kbd> закрыть</span>
        </div>
      </div>
    </>
  )
}
