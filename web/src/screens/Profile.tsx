import { useStore } from '../store';
import { Icon } from '../components/ui';
import { useFavs } from '../favs';

const ROLE: Record<string, string> = { student: 'Студент', pupil: 'Ученик лицея', staff: 'Преподаватель', guest: 'Гость' };

export default function Profile() {
  const { user, config, push } = useStore();
  const favs = useFavs();
  if (!user) return null;
  const initials = (user.fullName || user.firstName || '?').split(' ').map((w) => w[0]).join('').slice(0, 2);
  return (
    <div className="page with-tabs">
      <section className="profile-head">
        <div className="avatar">{initials}</div>
        <h1>{user.fullName}</h1>
        <p className="muted">{ROLE[user.role || 'student']}{user.institution ? ` · ${user.institution}` : ''}</p>
      </section>

      <section className="card list">
        <div className="list-row"><span>Телефон</span><b>{user.phone}</b></div>
        {user.username && <div className="list-row"><span>Telegram</span><b>@{user.username}</b></div>}
        <div className="list-row"><span>Избранное в меню</span><b>{favs.length}</b></div>
      </section>

      <section className="card rules">
        <h3>Правила SAFIA Campus</h3>
        <ul>
          <li><Icon name="chair" /> Место бронируется только через приложение.</li>
          <li><Icon name="cup" /> Залог — любое блюдо или напиток из меню SAFIA. Заказ выдаётся на кассе при чек-ине.</li>
          <li><Icon name="timer" /> На приход — {config?.holdMinutes ?? 30} минут с момента бронирования. Потом бронь сгорает, деньги не возвращаются.</li>
          <li><Icon name="power" /> После чек-ина место ваше до {config?.sessionHours ?? 3} часов. Можно освободить раньше.</li>
          <li><Icon name="quiet" /> В тихой зоне — без звонков. Для созвонов есть капсулы.</li>
          <li><Icon name="one" /> Одновременно — одна активная бронь.</li>
        </ul>
      </section>

      <section className="card list">
        <a className="list-row" href="https://safiabakery.uz/ru" target="_blank" rel="noreferrer"><span>Сайт SAFIA</span><b>›</b></a>
        <a className="list-row" href="https://safiabakery.uz/ru/locations" target="_blank" rel="noreferrer"><span>Филиалы SAFIA</span><b>›</b></a>
        <a className="list-row" href="https://safiabakery.uz/ru/loyalty" target="_blank" rel="noreferrer"><span>Программа лояльности</span><b>›</b></a>
        <a className="list-row" href="https://safiabakery.uz/ru/news" target="_blank" rel="noreferrer"><span>Новости и акции</span><b>›</b></a>
        <a className="list-row" href="tel:+998781134040"><span>Поддержка</span><b>+998 78 113 40 40</b></a>
        <button className="list-row" onClick={() => push({ name: 'legal', doc: 'offer' })}><span>Публичная оферта</span><b>›</b></button>
        <button className="list-row" onClick={() => push({ name: 'legal', doc: 'privacy' })}><span>Политика конфиденциальности</span><b>›</b></button>
        <button className="list-row" onClick={() => push({ name: 'staff' })}><span>Режим сотрудника</span><b>›</b></button>
      </section>
    </div>
  );
}
