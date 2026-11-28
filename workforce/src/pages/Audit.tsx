import { useStore } from '../store'
import { Page, Panel } from '../ui/kit'

export default function Audit() {
  const audit = useStore((s) => s.audit)
  const set = useStore((s) => s.set)
  return (
    <Page title="Журнал действий" lead="Кто и что менял: навыки, сценарии, запуски оптимизации, публикации.">
      <Panel pad={false} right={audit.length ? <button className="btn sm ghost" onClick={() => set({ audit: [] })}>Очистить демо-журнал</button> : null} title={`${audit.length} записей`}>
        {audit.length === 0 ? <div className="empty">Пока пусто. Запустите оптимизацию или измените навык в матрице.</div> : (
          <table className="tbl">
            <thead><tr><th>Время</th><th>Роль</th><th>Действие</th></tr></thead>
            <tbody>{audit.map((x, i) => <tr key={i}><td className="num muted" style={{ whiteSpace: 'nowrap' }}>{new Date(x.ts).toLocaleString('ru-RU')}</td><td className="muted">{x.who}</td><td>{x.action}</td></tr>)}</tbody>
          </table>
        )}
      </Panel>
    </Page>
  )
}
