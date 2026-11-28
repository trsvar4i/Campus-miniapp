import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, STATIC_DEMO, sum } from '../api';
import { ProductImg } from '../components/ui';
import { t, useLang } from '../i18n';
import { useStore } from '../store';
import { haptic, setMainButton } from '../tg';
import type { AssistantMessage } from '../types';

export default function Assistant() {
  const { cart, draft, addItems, push, reset, itemById, toast } = useStore();
  const lang = useLang();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(!STATIC_DEMO);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const working = useRef(false);

  useEffect(() => {
    if (STATIC_DEMO) return;
    let active = true;
    api.assistantChat().then((chat) => {
      if (!active) return;
      setMessages(chat.messages);
      setAvailable(chat.available);
    }).catch((failure) => {
      if (active) setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [loadAttempt]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages, pending]);

  const cartSize = Object.values(cart).reduce((total, qty) => total + qty, 0);
  const cartTotal = Object.entries(cart).reduce((total, [id, qty]) => total + qty * (itemById.get(id)?.price ?? 0), 0);
  useEffect(() => {
    if (draft && cartSize) return setMainButton(`${t('Перейти в корзину')} — ${sum(cartTotal)}`, () => push({ name: 'checkout' }));
  }, [draft, cartSize, cartTotal, push, lang]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || working.current || !available) return;
    working.current = true;
    const previous = messages;
    setMessages([...previous, { role: 'user', text: message }]);
    setInput('');
    setError('');
    setPending(true);
    try {
      setMessages((await api.assistantSend(message, lang)).messages);
      haptic.impact();
    } catch (failure) {
      setMessages(previous);
      setInput(message);
      setError((failure as Error).message);
    } finally {
      working.current = false;
      setPending(false);
    }
  }

  async function newChat() {
    if (working.current) return;
    working.current = true;
    setPending(true);
    setError('');
    try {
      await api.assistantReset();
      setMessages([]);
      setInput('');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      working.current = false;
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(input);
  }

  function add(ids: string[]) {
    const added = addItems(ids);
    if (added) haptic.success();
    toast(added ? 'Добавлено в корзину.' : 'Проверьте наличие и лимит в 10 штук на одну позицию.', added ? 'success' : 'error');
  }

  const latest = messages.at(-1);
  const suggestions = messages.length === 0
    ? ['Комбо до 75 000 сум', 'Что взять к кофе?']
    : latest?.role === 'assistant' && latest.offers.length
      ? ['Замени напиток', 'Предложи дешевле', 'Покажи другой вариант'] : [];

  return (
    <section className="assistant">
      <header className="assistant-head">
        <h1>{t('Ассистент SAFIA')}</h1>
        {!!messages.length && <button className="chip" disabled={pending} onClick={newChat}>{t('Новый чат')}</button>}
      </header>
      <div className="assistant-feed" role="log" aria-label={t('Ассистент SAFIA')} aria-busy={pending}>
        <p className="assistant-message">{t('Расскажите, чего хочется и на какой бюджет рассчитываете. Предложу вариант из меню, и мы сможем его изменить.')}</p>
        {messages.map((message, index) => <div key={index}>
          <p className={`assistant-message${message.role === 'user' ? ' assistant-user' : ''}`}>{message.text}</p>
          {message.role === 'assistant' && message.offers.map((offer) => (
            <article className="assistant-combo" key={offer.items.map(({ id }) => id).join('|')}>
              <div className="assistant-row">
                <h2>{offer.title || t('Комбо')}</h2>
                {offer.remaining !== null && <small>{t('Останется {amount}', { amount: sum(offer.remaining) })}</small>}
              </div>
              {offer.items.map((item) => <div className="assistant-line" key={item.id}>
                <div className="assistant-thumb"><ProductImg src={item.image} alt="" /></div>
                <span>{item.name}</span><b>{sum(item.price)}</b>
              </div>)}
              <div className="assistant-row"><strong>{sum(offer.total)}</strong>
                <button className="btn btn-primary btn-sm" onClick={() => add(offer.items.map(({ id }) => id))}>{t('В корзину')}</button>
              </div>
            </article>
          ))}
        </div>)}
        {(loading || pending) && <p className="assistant-message muted">{t(loading ? 'Загружаем чат…' : 'Ассистент готовит ответ…')}</p>}
        <div ref={end} />
      </div>
      <footer className="assistant-dock">
        {error && <p className="small" role="alert">{t(error)}</p>}
        {!loading && !available && (error
          ? <button className="btn btn-ghost btn-sm" onClick={() => {
            setLoading(true); setError(''); setLoadAttempt((attempt) => attempt + 1);
          }}>{t('Повторить')}</button>
          : <p className="small">{t(STATIC_DEMO ? 'Для чата нужна версия с сервером.' : 'Чат недоступен. На сервере нужно настроить OPENAI_API_KEY.')}</p>)}
        {available && !!suggestions.length && <div className="assistant-chips">
          {suggestions.map((suggestion) => <button className="chip" key={suggestion} disabled={pending}
            onClick={() => send(t(suggestion))}>{t(suggestion)}</button>)}
        </div>}
        <form className="assistant-form" onSubmit={submit}>
          <input value={input} onChange={(event) => setInput(event.target.value)} maxLength={1000} disabled={!available || pending}
            aria-label={t('Сообщение ассистенту')} placeholder={t('Напишите сообщение…')} />
          <button className="btn btn-primary btn-sm" disabled={!available || pending || !input.trim()}>{t('Отправить')}</button>
        </form>
        {cartSize > 0 && <button className="btn btn-ghost btn-sm" onClick={() => draft ? push({ name: 'checkout' }) : reset({ name: 'home' })}>
          {draft ? `${t('Перейти в корзину')} (${cartSize})` : t('Продолжить к выбору места')}
        </button>}
      </footer>
    </section>
  );
}
