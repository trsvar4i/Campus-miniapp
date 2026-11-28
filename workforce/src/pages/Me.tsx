import { useState } from 'react'
import { CalendarDays, GraduationCap, Store, Bell, Plane } from 'lucide-react'
import { useStore } from '../store'
import { useMarket, matchScore, DEFAULT_W } from '../market'
import { DEPT_NAME, MONTHS_FULL } from '../engine/case'
import { OP, LEVEL_NAME, eligibility, qualifiedOps } from '../engine/synthetic'
import { DAYS, SHIFT_NAME } from '../engine/schedule'
import { Page, Panel } from '../ui/kit'

export default function Me() {
  const emps = useStore((s) => s.employees)
  const published = useStore((s) => s.published)
  const rows = useStore((s) => s.trainingRows)
  const log = useStore((s) => s.log)
  const { list, set } = useMarket()
  const candidates = published ? [...new Set(published.assigns.map((a) => a.emp))].filter((id) => !id.startsWith('S')) : []
  const [id, setId] = useState(candidates[0] ?? emps.find((e) => Object.keys(e.skills).length > 1)?.id ?? 'E0001')
  const e = emps.find((x) => x.id === id) ?? emps[0]
  const shifts = (published?.assigns.filter((a) => a.emp === e.id) ?? []).sort((a, b) => a.day - b.day)
  const train = rows?.find((r) => r.id === e.id)
  const opps = list.filter((o) => matchScore(e, o, DEFAULT_W).ok)
  const [leave, setLeave] = useState<{ day: number; sent: boolean }>({ day: 4, sent: false })
  const expSoon = e.sanitaryExpiry < '2027-01-15'

  return (
    <Page title="Мой кабинет" lead="Так видит систему сотрудник: свои смены, навыки, обучение и задачи." actions={
      <select className="select" value={id} onChange={(ev) => setId(ev.target.value)} title="Демо: выбор сотрудника">
        {(candidates.length ? emps.filter((x) => candidates.includes(x.id)) : emps).slice(0, 200).map((x) => <option key={x.id} value={x.id}>{x.name} · {x.id}</option>)}
      </select>
    }>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 420px) minmax(0, 1fr)', alignItems: 'start' }}>
        <div className="panel" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '22px 20px', background: '#241d19', color: '#f6f0e6' }}>
            <div className="small" style={{ color: '#cdaa69', fontWeight: 600 }}>Паспорт навыков</div>
            <div style={{ fontSize: 22, fontWeight: 650, marginTop: 6 }}>{e.name}</div>
            <div style={{ fontSize: 12, color: '#a79d92' }}>{e.id} · {DEPT_NAME[e.dept]} · стаж {e.experience} г.</div>
            <div className="stack" style={{ marginTop: 16, gap: 8 }}>
              {Object.entries(e.skills).sort((a, b) => b[1] - a[1]).map(([o, l]) => (
                <div key={o} className="row between" style={{ fontSize: 13 }}>
                  <span>{OP[o].name}</span>
                  <span className="row" style={{ gap: 3 }}>{[1, 2, 3, 4].map((k) => <i key={k} style={{ width: 16, height: 5, borderRadius: 2, background: k <= l ? '#cdaa69' : 'rgba(255,255,255,.14)' }} />)}<span style={{ width: 92, textAlign: 'right', color: '#a79d92', fontSize: 11 }}>{LEVEL_NAME[l]}</span></span>
                </div>
              ))}
            </div>
            <div className="row" style={{ marginTop: 16, gap: 8, flexWrap: 'wrap' }}>
              <span className="badge" style={{ color: expSoon ? '#d4a04e' : '#a79d92', borderColor: 'rgba(255,255,255,.15)' }}>Санкнижка до {e.sanitaryExpiry}</span>
              {e.hotfoodCert && <span className="badge" style={{ color: '#a79d92', borderColor: 'rgba(255,255,255,.15)' }}>Допуск: горячий цех</span>}
              <span className="badge" style={{ color: '#a79d92', borderColor: 'rgba(255,255,255,.15)' }}>{qualifiedOps(e).length} квалиф.</span>
            </div>
          </div>
          <div style={{ padding: 16 }} className="stack">
            <div className="label row"><CalendarDays size={13} /> Мои смены на неделю</div>
            {shifts.length ? shifts.map((s) => (
              <div key={s.day} className="row between" style={{ padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 5 }}>
                <b>{DAYS[s.day]}</b><span className="muted small">{SHIFT_NAME[s.shift]}</span><span className="small">{OP[s.op].name}</span>
              </div>
            )) : <div className="small muted">Опубликованного расписания для вас пока нет. Его публикует начальник цеха после утверждения.</div>}
          </div>
        </div>
        <div className="stack" style={{ gap: 14 }}>
          <Panel title={<span className="row"><Bell size={14} /> Уведомления</span>}>
            <div className="stack small">
              {published && shifts.length > 0 && <div className="note ok">Опубликован график: {DEPT_NAME[published.dept]}, {MONTHS_FULL[published.month]}.</div>}
              {expSoon && <div className="note">Санкнижка истекает {e.sanitaryExpiry} — без неё нельзя на операции с допуском.</div>}
              {train && <div className="note">Назначено обучение: {OP[train.op].name}, старт в {MONTHS_FULL[train.month].toLowerCase()}.</div>}
              {!published && !expSoon && !train && <div className="muted">Новых уведомлений нет.</div>}
            </div>
          </Panel>
          <Panel title={<span className="row"><GraduationCap size={14} /> Развитие</span>}>
            {train ? (
              <div className="small"><b>{OP[train.op].name}</b> · из операции «{OP[train.from].name}»<div className="muted">Старт: {MONTHS_FULL[train.month]} · готовность: {MONTHS_FULL[train.ready]} · после практической аттестации наставником.</div></div>
            ) : <div className="small muted">Пока нет назначенного обучения. Доступные направления рядом с вашими навыками:</div>}
            <div className="row wrap" style={{ marginTop: 8 }}>
              {OP[e.primary].near.filter((o) => !(e.skills[o] >= 2)).map((o) => {
                const el = eligibility({ ...e, skills: { ...e.skills, [o]: 2 } }, o)
                return <span key={o} className="chip" title={el.reasons.map((r) => r.text).join('; ')}>{OP[o].name}{!el.ok && <span className="faint"> · нужен допуск</span>}</span>
              })}
            </div>
          </Panel>
          <Panel title={<span className="row"><Store size={14} /> Подходящие задачи</span>}>
            {opps.length === 0 ? <div className="small muted">Сейчас нет задач под ваши допуски.</div> : opps.map((o) => (
              <div key={o.id} className="row between" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
                <div><b className="small">{o.title}</b><div className="tiny faint">{o.hours} ч · {o.months}{o.bonus ? ` · доплата ${o.bonus.toLocaleString('ru-RU')} UZS` : ''}</div></div>
                <button className="btn sm" disabled={o.interested.includes(e.id)} onClick={() => { set(list.map((x) => (x.id === o.id ? { ...x, interested: [...x.interested, e.id] } : x))); log(`${e.id} проявил интерес к «${o.title}»`) }}>{o.interested.includes(e.id) ? 'Интерес отправлен' : 'Интересно'}</button>
              </div>
            ))}
          </Panel>
          <Panel title={<span className="row"><Plane size={14} /> Заявка на отгул</span>}>
            <div className="row wrap">
              <select className="select" value={leave.day} onChange={(ev) => setLeave({ day: +ev.target.value, sent: false })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
              <button className="btn" disabled={leave.sent} onClick={() => { setLeave({ ...leave, sent: true }); log(`${e.id}: заявка на отгул (${DAYS[leave.day]})`) }}>{leave.sent ? 'Отправлено руководителю' : 'Отправить'}</button>
            </div>
            <div className="small faint" style={{ marginTop: 6 }}>Решение принимает руководитель; оптимизатор учтёт отгул при следующем расписании.</div>
          </Panel>
        </div>
      </div>
    </Page>
  )
}
