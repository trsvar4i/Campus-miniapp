import { useStore } from '../store';
import { Icon } from '../components/ui';
import { useFavs } from '../favs';
import { t } from '../i18n';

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
        <p className="muted">{t(ROLE[user.role || 'student'])}{user.institution ? ` · ${user.institution}` : ''}</p>
      </section>

      <section className="card list">
        <div className="list-row"><span>{t('Телефон')}</span><b>{user.phone}</b></div>
        {user.username && <div className="list-row"><span>Telegram</span><b>@{user.username}</b></div>}
        <div className="list-row"><span>{t('Избранное в меню')}</span><b>{favs.length}</b></div>
      </section>

      <section className="card rules">
        <h3>{t('Правила SAFIA Campus')}</h3>
        <ul>
          <li><Icon name="chair" /> {t('Место бронируется только через приложение.')}</li>
          <li><Icon name="cup" /> {t('Залог — любое блюдо или напиток из меню SAFIA. Заказ выдаётся на кассе при чек-ине.')}</li>
          <li><Icon name="timer" /> {t('На приход — {n} минут с момента бронирования. Потом бронь сгорает, деньги не возвращаются.', { n: config?.holdMinutes ?? 30 })}</li>
          <li><Icon name="power" /> {t('После чек-ина место ваше до {n} часов. Можно освободить раньше.', { n: config?.sessionHours ?? 3 })}</li>
          <li><Icon name="quiet" /> {t('В тихой зоне — без звонков. Для созвонов есть капсулы.')}</li>
          <li><Icon name="one" /> {t('Одновременно — одна активная бронь.')}</li>
        </ul>
      </section>

      <section className="card list">
        <a className="list-row" href="https://safiabakery.uz/ru" target="_blank" rel="noreferrer"><span>Сайт SAFIA</span><b>›</b></a>
        <a className="list-row" href="https://safiabakery.uz/ru/locations" target="_blank" rel="noreferrer"><span>Филиалы SAFIA</span><b>›</b></a>
        <a className="list-row" href="https://safiabakery.uz/ru/loyalty" target="_blank" rel="noreferrer"><span>Программа лояльности</span><b>›</b></a>
        <a className="list-row" href="https://safiabakery.uz/ru/news" target="_blank" rel="noreferrer"><span>Новости и акции</span><b>›</b></a>
        <a className="list-row" href="tel:+998781134040"><span>{t('Поддержка')}</span><b>+998 78 113 40 40</b></a>
        <button className="list-row" onClick={() => push({ name: 'legal', doc: 'offer' })}><span>{t('Публичная оферта')}</span><b>›</b></button>
        <button className="list-row" onClick={() => push({ name: 'legal', doc: 'privacy' })}><span>{t('Политика конфиденциальности')}</span><b>›</b></button>
        <button className="list-row" onClick={() => push({ name: 'staff' })}><span>{t('Режим сотрудника')}</span><b>›</b></button>
      </section>
    </div>
  );
}
