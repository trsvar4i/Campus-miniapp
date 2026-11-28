import { lazy, Suspense, useEffect, useState, type ComponentType, type LazyExoticComponent } from 'react'
import {
  LayoutDashboard, BarChart3, Users, Grid3x3, Cpu, CalendarDays, FlaskConical, GraduationCap,
  Landmark, BookOpenCheck, Search, Sun, Moon, Menu, UserRound, Store,
} from 'lucide-react'
import { useStore, roleName, type Role } from './store'
import { MONTHS_FULL } from './engine/case'
import { Palette } from './ui/Palette'
import { Spinner } from './ui/kit'

const Landing = lazy(() => import('./pages/Landing'))
const Overview = lazy(() => import('./pages/Overview'))
const Capacity = lazy(() => import('./pages/Capacity'))
const People = lazy(() => import('./pages/People'))
const Matrix = lazy(() => import('./pages/Matrix'))
const Genome = lazy(() => import('./pages/Genome'))
const Optimizer = lazy(() => import('./pages/Optimizer'))
const Schedule = lazy(() => import('./pages/Schedule'))
const Mobility = lazy(() => import('./pages/Mobility'))
const Scenarios = lazy(() => import('./pages/Scenarios'))
const Training = lazy(() => import('./pages/Training'))
const Retention = lazy(() => import('./pages/Retention'))
const Finance = lazy(() => import('./pages/Finance'))
const Resilience = lazy(() => import('./pages/Resilience'))
const CaseAnswers = lazy(() => import('./pages/CaseAnswers'))
const Roadmap = lazy(() => import('./pages/Roadmap'))
const Method = lazy(() => import('./pages/Method'))
const Audit = lazy(() => import('./pages/Audit'))
const Me = lazy(() => import('./pages/Me'))
const Market = lazy(() => import('./pages/Market'))
const Present = lazy(() => import('./pages/Present'))

type C = LazyExoticComponent<ComponentType>
interface Item { r: string; l: string; i: typeof Users; c?: C; tabs?: { k: string; l: string; c: C }[] }

export const NAV: Item[][] = [
  [
    { r: '/app/overview', l: 'Обзор', i: LayoutDashboard, c: Overview },
  ],
  [
    { r: '/app/capacity', l: 'Спрос и мощность', i: BarChart3, tabs: [
      { k: 'balance', l: 'Баланс по месяцам', c: Capacity },
      { k: 'flows', l: 'Куда уходят часы', c: Mobility },
    ] },
    { r: '/app/optimizer', l: 'Оптимизатор', i: Cpu, c: Optimizer },
    { r: '/app/scenarios', l: 'Сценарии', i: FlaskConical, c: Scenarios },
  ],
  [
    { r: '/app/people', l: 'Сотрудники', i: Users, c: People },
    { r: '/app/skills', l: 'Навыки', i: Grid3x3, tabs: [
      { k: 'matrix', l: 'Матрица', c: Matrix },
      { k: 'map', l: 'Карта навыков', c: Genome },
      { k: 'risk', l: 'Риски и устойчивость', c: Resilience },
    ] },
    { r: '/app/schedule', l: 'Расписание', i: CalendarDays, c: Schedule },
    { r: '/app/training', l: 'Обучение', i: GraduationCap, c: Training },
    { r: '/app/market', l: 'Внутренние задачи', i: Store, c: Market },
  ],
  [
    { r: '/app/finance', l: 'Экономика', i: Landmark, tabs: [
      { k: 'strategies', l: 'Три стратегии', c: Finance },
      { k: 'retention', l: 'Удержание', c: Retention },
    ] },
    { r: '/app/case', l: 'Кейс SAFIA', i: BookOpenCheck, tabs: [
      { k: 'answers', l: 'Ответы на вопросы', c: CaseAnswers },
      { k: 'roadmap', l: 'План внедрения и KPI', c: Roadmap },
      { k: 'method', l: 'Методология', c: Method },
      { k: 'audit', l: 'Журнал действий', c: Audit },
    ] },
  ],
  [{ r: '/app/me', l: 'Мой кабинет', i: UserRound, c: Me }],
]
export const ALL_ITEMS = NAV.flat()
/** Flat list of every reachable screen (for search). */
export const SCREENS = ALL_ITEMS.flatMap((it) => (it.tabs ? it.tabs.map((t) => ({ r: `${it.r}/${t.k}`, l: `${it.l} · ${t.l}`, i: it.i })) : [{ r: it.r, l: it.l, i: it.i }]))

export function BrandMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <path d="M9 21c2 2 4 3 7 3 4 0 7-2 7-5.5S20 14 16 13s-6-1.5-6-4.5S12.5 5 16 5c2.5 0 4.5 1 6 2.5" stroke="#CDAA69" strokeWidth="2.8" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export default function App() {
  const route = useStore((s) => s.route)
  const set = useStore((s) => s.set)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        set({ palette: !useStore.getState().palette })
      } else if (e.key === 'Escape') set({ palette: false })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [set])

  let body
  if (route === '/' || route === '') body = <Landing />
  else if (route.startsWith('/present')) body = <Present />
  else body = <Shell route={route} />
  return (
    <>
      <Suspense fallback={<Spinner label="Загрузка…" />}>{body}</Suspense>
      <Palette />
    </>
  )
}

function Shell({ route }: { route: string }) {
  const go = useStore((s) => s.go)
  const [open, setOpen] = useState(false)
  const item = ALL_ITEMS.find((x) => route === x.r || route.startsWith(x.r + '/')) ?? ALL_ITEMS[0]
  const tabKey = route.slice(item.r.length + 1).split('/')[0]
  const tab = item.tabs ? item.tabs.find((t) => t.k === tabKey) ?? item.tabs[0] : null
  const Page = (tab ? tab.c : item.c)!
  useEffect(() => { document.getElementById('content')?.scrollTo(0, 0) }, [route])
  return (
    <div className="shell">
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="brand" onClick={() => go('/')}>
          <div className="brand-mark"><BrandMark /></div>
          <b>Workforce OS</b>
        </div>
        <nav className="nav">
          {NAV.map((g, gi) => (
            <div key={gi}>
              {gi > 0 && <div className="nav-sep" />}
              {g.map((it) => (
                <button key={it.r} className={`nav-item ${it.r === item.r ? 'active' : ''}`} onClick={() => { go(it.r); setOpen(false) }}>
                  <it.i />
                  {it.l}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <RoleBox />
      </aside>
      {open && <div className="overlay show-m" onClick={() => setOpen(false)} />}
      <div className="main">
        <Topbar onMenu={() => setOpen(true)} />
        <div className="content" id="content">
          {item.tabs && (
            <div className="page" style={{ paddingBottom: 0 }}>
              <div className="tabs" style={{ margin: 0 }}>
                {item.tabs.map((t) => (
                  <button key={t.k} className={t === tab ? 'on' : ''} onClick={() => go(`${item.r}/${t.k}`)}>{t.l}</button>
                ))}
              </div>
            </div>
          )}
          <Suspense fallback={<Spinner label="Загрузка…" />}>
            <Page key={tab ? tab.k : item.r} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}

function RoleBox() {
  const role = useStore((s) => s.role)
  const set = useStore((s) => s.set)
  const go = useStore((s) => s.go)
  return (
    <div className="side-foot">
      <label className="field">
        <span className="tiny faint">Войти как (демо)</span>
        <select className="select" value={role} onChange={(e) => { set({ role: e.target.value as Role }); if (e.target.value === 'employee') go('/app/me') }}>
          {(['executive', 'manager', 'employee'] as Role[]).map((r) => <option key={r} value={r}>{roleName(r).replace(' (демо)', '')}</option>)}
        </select>
      </label>
      <div className="faint">Учебный проект для кейса SAFIA. Сотрудники вымышленные.</div>
    </div>
  )
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const theme = useStore((s) => s.theme)
  const set = useStore((s) => s.set)
  const scenarios = useStore((s) => s.scenarios)
  const activeId = useStore((s) => s.activeId)
  const month = useStore((s) => s.month)
  return (
    <header className="topbar">
      <button className="btn ghost show-m" onClick={onMenu} aria-label="Меню"><Menu /></button>
      <label className="row hide-m" style={{ gap: 6 }}>
        <span className="small faint">Сценарий</span>
        <select className="select" value={activeId} onChange={(e) => set({ activeId: e.target.value })} style={{ maxWidth: 280 }}>
          {scenarios.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="row hide-m" style={{ gap: 6, marginLeft: 8 }}>
        <span className="small faint">Месяц</span>
        <select className="select" value={month} onChange={(e) => set({ month: +e.target.value })}>
          {MONTHS_FULL.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
      </label>
      <div style={{ flex: 1 }} />
      <button className="btn" onClick={() => set({ palette: true })} style={{ color: 'var(--text-3)', gap: 10 }}>
        <Search /> <span className="hide-m">Поиск</span> <kbd className="hide-m">Ctrl K</kbd>
      </button>
      <button className="btn ghost" onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })} title="Сменить тему" aria-label="Сменить тему">
        {theme === 'dark' ? <Sun /> : <Moon />}
      </button>
    </header>
  )
}
