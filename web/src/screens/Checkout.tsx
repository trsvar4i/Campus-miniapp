import { useState } from 'react';
import { api, sum } from '../api';
import { useStore } from '../store';
import { haptic, openInvoice } from '../tg';
import { BottomBar, Checkbox, FeatureIcon, Money, ProductImg, Stepper } from '../components/ui';
import { LatticeLoader } from '../components/lib/lattice-loader';

export default function Checkout() {
  const { draft, cart, setQty, itemById, config, clearCart, setDraft, reset, push, back, refreshMe, toast } = useStore();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  // Экран оплаты: точки «думают», затем складываются в галочку (lattice-loader из библиотеки)
  const [pay, setPay] = useState<null | 'working' | 'done' | 'error'>(null);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const hold = config?.holdMinutes ?? 30;

  const lines = Object.entries(cart).map(([id, qty]) => ({ item: itemById.get(id)!, qty })).filter((l) => l.item);
  const total = lines.reduce((s, l) => s + l.item.price * l.qty, 0);

  if (!draft) return null;

  const submit = async () => {
    setBusy(true);
    setPay('working');
    const started = Date.now(); // в демо оплата мгновенная — даём анимации ожидания хотя бы секунду
    try {
      const { booking, invoiceUrl, demo } = await api.createBooking({
        campusId: draft.campusId, seatId: draft.seatId,
        items: lines.map((l) => ({ id: l.item.id, qty: l.qty })),
      });
      if (demo) {
        await api.payDemo(booking.id);
      } else if (invoiceUrl) {
        const status = await openInvoice(invoiceUrl);
        if (status === 'cancelled' || status === 'failed') {
          await api.cancel(booking.id).catch(() => {});
          setPay(null);
          haptic.warning();
          toast(status === 'failed' ? 'Оплата не прошла' : 'Оплата отменена', status === 'failed' ? 'error' : 'warning');
          return;
        }
      }
      await wait(Math.max(0, 1100 - (Date.now() - started)));
      haptic.success();
      setPay('done');
      await wait(1200);
      clearCart();
      setDraft(null);
      await refreshMe();
      reset({ name: 'home' });
      push({ name: 'booking', id: booking.id });
    } catch (e) {
      haptic.error();
      setPay('error');
      await wait(1300);
      setPay(null);
      toast((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div className="page has-bottom">
      <h1 className="title">Подтверждение</h1>

      <section className="card seat-summary">
        <div className="seat-big">{draft.seatId}</div>
        <div className="grow">
          <b>{draft.zone}</b>
          <div className="features compact">
            {draft.features.map((f) => <span key={f} className="feature"><FeatureIcon name={f} /> {config?.features[f]}</span>)}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="row between"><b>Залог — ваш заказ</b><button className="link" onClick={back}>Изменить</button></div>
        <div className="lines">
          {lines.map(({ item, qty }) => (
            <div key={item.id} className="line">
              <div className="line-img"><ProductImg src={item.image} alt={item.name} w={128} /></div>
              <div className="grow">
                <div className="line-name">{item.name}</div>
                <div className="muted small">{sum(item.price)}</div>
              </div>
              <Stepper value={qty} onChange={(v) => setQty(item.id, v)} />
            </div>
          ))}
        </div>
        <div className="row between total"><span>Итого</span><b><Money value={total} /></b></div>
      </section>

      <section className="card rules">
        <h3>Как это работает</h3>
        <ol className="steps">
          <li>
            <b>Оплатите залог</b>
            <span>Место {draft.seatId} сразу закрепляется за вами.</span>
          </li>
          <li>
            <b>Придите за {hold} минут</b>
            <span>Покажите QR на кассе SAFIA — получите заказ и займёте место.</span>
          </li>
          <li className="warn">
            <b>Не успели — бронь сгорает</b>
            <span>Залог не возвращается, место освобождается для других.</span>
          </li>
        </ol>
        <Checkbox checked={agree} onChange={setAgree}>
          Понимаю: если не приду за {hold} минут, залог не возвращается
        </Checkbox>
        <p className="muted small">Оплачивая, вы соглашаетесь с <button className="link small" onClick={() => push({ name: 'legal', doc: 'offer' })}>публичной офертой</button>.</p>
      </section>

      {config && !config.paymentsLive && (
        <p className="muted small center">Демо-режим: оплата имитируется. Подключите Click/Payme в @BotFather для реальных платежей.</p>
      )}

      {pay && (
        <div className="pay-overlay" role="dialog" aria-modal="true" aria-label="Оплата залога">
          <div className={`pay-card s-${pay}`}>
            <LatticeLoader
              status={pay}
              grid={4}
              pattern="sweep"
              cellSize={14}
              gap={6}
              fontSize={16}
              showTimer={false}
              color="var(--gold-deep)"
              doneColor="var(--green)"
              errorColor="var(--red)"
              label="Оплачиваем залог"
              doneLabel={`Место ${draft.seatId} ваше`}
              errorLabel="Оплата не прошла"
            />
            <p className="muted small">{pay === 'done' ? `У вас ${hold} минут, чтобы прийти` : pay === 'error' ? 'Деньги не списаны' : 'Не закрывайте приложение'}</p>
          </div>
        </div>
      )}

      <BottomBar>
        <button className="btn btn-primary btn-split" disabled={!agree || busy || !lines.length} onClick={submit}>
          <span>{busy ? 'Оформляем…' : 'Оплатить залог'}</span>
          <b><Money value={total} /></b>
        </button>
      </BottomBar>
    </div>
  );
}
