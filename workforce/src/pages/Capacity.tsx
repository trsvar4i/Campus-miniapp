import { useMemo, useState } from 'react'
import { useStore, useScenario, usePlan } from '../store'
import { CASE, DEPTS, DEPT_NAME, MONTHS, MONTHS_FULL, fmtN, fmtUZS, waitMinutes, baselineDeptFTE, adjustedFTE } from '../engine/case'
import { requiredByMonth } from '../engine/analytics'
import { opsForDept } from '../engine/synthetic'
import { Page, Panel, Chart, useColors, baseOption, axis, Seg, Kpi } from '../ui/kit'

type Unit = 'fte' | 'hours' | 'uzs'

export default function Capacity() {
  const c = useColors()
  const a = useStore((s) => s.a)
  const month = useStore((s) => s.month)
  const sc = useScenario()
  const { plan } = usePlan()
  const [unit, setUnit] = useState<Unit>('fte')
  const req = requiredByMonth(sc.demandIndex)
  const k = unit === 'fte' ? 1 : unit === 'hours' ? a.hoursPerFTEMonth : CASE.salary
  const unitName = unit === 'fte' ? 'FTE' : unit === 'hours' ? 'чел.-ч' : 'UZS'
  const fmt = (v: number) => (unit === 'uzs' ? fmtUZS(v) : fmtN(v))

  const annual = useMemo(() => {
    const series = (f: (m: number) => number) => MONTHS.map((_, m) => +(f(m) * k).toFixed(2))
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis', valueFormatter: (v: unknown) => `${fmt(Number(v))} ${unitName}` },
      xAxis: { type: 'category', data: MONTHS, ...axis(c) },
      yAxis: { type: 'value', ...axis(c), axisLabel: { color: c.text3, formatter: (v: number) => fmt(v) } },
      series: [
        { name: 'Штат занят', type: 'bar', stack: 'cap', data: series((m) => Math.min(CASE.permanent, req[m])), itemStyle: { color: c.neutral }, barWidth: '56%' },
        { name: 'Штат свободен', type: 'bar', stack: 'cap', data: series((m) => Math.max(0, CASE.permanent - req[m])), itemStyle: { color: c.train } },
        { name: 'Не хватает людей', type: 'bar', stack: 'cap', data: series((m) => Math.max(0, req[m] - CASE.permanent)), itemStyle: { color: c.crit } },
      ],
    }
  }, [c, req, k, unit])

  // capacity waterfall for the focus month (FTE), no double counting:
  // theoretical = leave + training + waiting + direct production + remaining
  const wf = useMemo(() => {
    const perm = CASE.permanent
    const leave = perm * 0.06
    const training = plan ? DEPTS.reduce((s, d) => s + plan.months[month].dept[d].trainingTime + plan.months[month].dept[d].mentorTime, 0) : 0
    const avail = perm - leave - training
    const need = Math.min(avail, req[month] * (1 - 0))
    const wait = (need * waitMinutes(sc.demandIndex[month])) / a.shiftMinutes
    const direct = need - wait
    const remaining = Math.max(0, avail - need)
    const steps = [
      { n: 'Весь штат', v: perm, kind: 'total' },
      { n: 'Отпуска', v: -leave, kind: 'neg' },
      { n: 'Обучение', v: -training, kind: 'neg' },
      { n: 'Доступно', v: avail, kind: 'total' },
      { n: 'Простои на линии', v: -wait, kind: 'neg' },
      { n: 'Работа на линии', v: direct, kind: 'total' },
      { n: 'Свободно', v: remaining, kind: 'rest' },
    ]
    let run = 0
    const base: number[] = [], val: number[] = [], colors: string[] = []
    for (const s of steps) {
      if (s.kind === 'total') {
        base.push(0); val.push(s.v); colors.push(c.dark ? '#6b5847' : '#bfa985'); run = s.v
      } else if (s.kind === 'neg') {
        run += s.v; base.push(run); val.push(-s.v); colors.push(s.n.startsWith('Ожид') ? c.crit : c.train)
      } else { base.push(0); val.push(s.v); colors.push(c.ok) }
    }
    return {
      steps,
      option: {
        ...baseOption(c),
        tooltip: { ...baseOption(c).tooltip, trigger: 'axis', formatter: (p: { dataIndex: number }[]) => `${steps[p[1]?.dataIndex ?? p[0].dataIndex].n}: <b>${fmtN(Math.abs(steps[p[1]?.dataIndex ?? p[0].dataIndex].v), 1)} FTE</b>` },
        grid: { left: 8, right: 12, top: 14, bottom: 4, containLabel: true },
        xAxis: { type: 'category', data: steps.map((s) => s.n), ...axis(c), axisLabel: { color: c.text3, fontSize: 10, interval: 0, width: 80, overflow: 'break' } },
        yAxis: { type: 'value', ...axis(c) },
        series: [
          { type: 'bar', stack: 'w', data: base, itemStyle: { color: 'transparent' }, silent: true },
          { type: 'bar', stack: 'w', data: val.map((v, i) => ({ value: +v.toFixed(1), itemStyle: { color: colors[i] } })), barWidth: '55%', label: { show: true, position: 'top', color: c.text2, formatter: (p: { value: number }) => fmtN(p.value) } },
        ],
      },
    }
  }, [c, plan, month, req, sc, a])

  // department calendar heatmap: required FTE by department and month
  const heat = useMemo(() => {
    const data: [number, number, number][] = []
    DEPTS.forEach((d, y) => MONTHS.forEach((_, m) => data.push([m, y, +baselineDeptFTE(d, m, sc.demandIndex).toFixed(0)])))
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, formatter: (p: { value: [number, number, number] }) => `${DEPT_NAME[DEPTS[p.value[1]]]}, ${MONTHS_FULL[p.value[0]]}: <b>${p.value[2]} FTE</b>` },
      grid: { left: 8, right: 8, top: 4, bottom: 4, containLabel: true },
      xAxis: { type: 'category', data: MONTHS, ...axis(c), splitArea: { show: false } },
      yAxis: { type: 'category', data: DEPTS.map((d) => DEPT_NAME[d]), ...axis(c) },
      visualMap: { show: false, min: 100, max: 430, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 160, itemWidth: 10, textStyle: { color: c.text3 }, inRange: { color: c.dark ? ['#2a231e', '#7a6040', '#cdaa69'] : ['#f6efe2', '#dcc08b', '#9b7838'] } },
      series: [{ type: 'heatmap', data, label: { show: true, color: c.text, fontSize: 11 }, itemStyle: { borderColor: c.surface, borderWidth: 2 } }],
    }
  }, [c, sc])

  // Yamazumi: operation workload at the focus month vs takt (stations), per department
  const [ydept, setYdept] = useState<'conf' | 'cul'>('conf')
  const yam = useMemo(() => {
    const ops = opsForDept(ydept)
    const fte = baselineDeptFTE(ydept, month, sc.demandIndex)
    const w = waitMinutes(sc.demandIndex[month]) / a.shiftMinutes
    return {
      ...baseOption(c),
      tooltip: { ...baseOption(c).tooltip, trigger: 'axis', valueFormatter: (v: unknown) => `${fmtN(Number(v), 1)} FTE` },
      xAxis: { type: 'category', data: ops.map((o) => o.name.replace(/ \((конд|кул)\.\)/, '')), ...axis(c), axisLabel: { color: c.text3, rotate: 35, fontSize: 10 } },
      yAxis: { type: 'value', ...axis(c), name: 'FTE' },
      series: [
        { name: 'Работа', type: 'bar', stack: 'y', data: ops.map((o) => +((o.share[ydept] ?? 0) * fte * (1 - w)).toFixed(1)), itemStyle: { color: c.gold } },
        { name: 'Простои', type: 'bar', stack: 'y', data: ops.map((o) => +((o.share[ydept] ?? 0) * fte * w).toFixed(1)), itemStyle: { color: c.crit, opacity: 0.75 } },
      ],
    }
  }, [c, ydept, month, sc, a])

  const peakAfter = adjustedFTE(CASE.peakFTE, 100, a)
  return (
    <Page
      title="Спрос и мощность"
      lead="Сколько человеко-часов нужно по месяцам и сколько их есть у штата."
      actions={<Seg<Unit> value={unit} onChange={setUnit} options={[{ v: 'fte', l: 'FTE' }, { v: 'hours', l: 'Чел.-часы' }, { v: 'uzs', l: 'UZS' }]} />}
    >
      <div className="kpis">
        <Kpi label="Годовая потребность" value={fmt(req.reduce((s, x) => s + x, 0) * k)} unit={unitName} sub="сумма за 12 месяцев" prov="official" />
        <Kpi label="Мощность штата" value={fmt(CASE.permanent * 12 * k)} unit={unitName} sub="420 человек × 12 месяцев" prov="official" />
        <Kpi label="Уходит на простои на линии" value={fmt(req.reduce((s, x, m) => s + (x * waitMinutes(sc.demandIndex[m])) / a.shiftMinutes, 0) * k)} unit={unitName} sub="20–55 минут за смену" prov="official" />
        <Kpi label="Пик, если сократить простои" value={fmtN(peakAfter)} unit="FTE" sub={`вместо 600, при ${a.waitTargetPeak} мин простоя`} prov="target" />
      </div>
      <Panel title={`Нужно людей по месяцам, ${unitName}`} prov="official">
        <Chart option={annual as never} height={360} />
      </Panel>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <Panel title={`Куда уходит время штата · ${MONTHS_FULL[month]}, FTE`} prov="assumption">
          <Chart option={wf.option as never} height={290} />
          <div className="small faint">Отпуска приняты за 6% — это допущение.</div>
        </Panel>
        <Panel title="Сколько людей нужно каждому цеху, FTE" prov="official">
          <Chart option={heat as never} height={180} />
          <div className="small muted" style={{ marginTop: 10 }}>
            В пик кондитерскому нужно {fmtN(baselineDeptFTE('conf', 11))} человек, кулинарии — {fmtN(baselineDeptFTE('cul', 11))}. Только при таком делении летние уровни цехов из кейса (40% и 75%) дают ровно 300 FTE.
          </div>
        </Panel>
      </div>
      <Panel title={`Загрузка операций · ${MONTHS_FULL[month]}, FTE`} style={{ marginTop: 16 }} right={<Seg value={ydept} onChange={setYdept} options={[{ v: 'conf', l: 'Кондитерский' }, { v: 'cul', l: 'Кулинария' }]} />}>
        <div className="small muted" style={{ marginBottom: 4 }}>Красное — простои. Пока нет хронометража, они распределены по операциям пропорционально.</div>
        <Chart option={yam as never} height={300} />
      </Panel>
    </Page>
  )
}
