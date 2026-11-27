import { useState } from 'react';
import { api, sum } from '../api';
import { useStore } from '../store';
import { haptic, openInvoice } from '../tg';
import { BottomBar, FeatureIcon, ProductImg, Stepper } from '../components/ui';

export default function Checkout() {
  const { draft, cart, setQty, itemById, config, clearCart, setDraft, reset, push, back, refreshMe, toast } = useStore();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const hold = config?.holdMinutes ?? 30;

  const lines = Object.entries(cart).map(([id, qty]) => ({ item: itemById.get(id)!, qty })).filter((l) => l.item);
  const total = lines.reduce((s, l) => s + l.item.price * l.qty, 0);

  if (!draft) return null;

  const pay = async () => {
    setBusy(true);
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
          haptic.warning();
          toast(status === 'failed' ? 'Оплата не прошла' : 'Оплата отменена');
          return;
        }
      }
      haptic.success();
      clearCart();
      setDraft(null);
      await refreshMe();
      reset({ name: 'home' });
      push({ name: 'booking', id: booking.id });
    } catch (e) {
      haptic.error();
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
        <div className="row between total"><span>Итого</span><b>{sum(total)}</b></div>
      </section>

      <section className="card rules">
        <h3>Как это работает</h3>
        <ol>
          <li><b>Оплата подтверждает место.</b> Сразу после оплаты место {draft.seatId} закрепляется за вами.</li>
          <li><b>{hold} минут на приход.</b> Таймер стартует с момента бронирования. Покажите QR или назовите код на кассе SAFIA — получите заказ и место.</li>
          <li><b>Не успели — бронь сгорает.</b> Средства не возвращаются: так места не держат те, кто не планирует приходить.</li>
        </ol>
        <label className="check">
          <input type="checkbox" checked={agree} onChange={(e) => { haptic.tap(); setAgree(e.target.checked); }} />
          <span>Понимаю: если не приду за {hold} минут, залог не возвращается</span>
        </label>
      </section>

      {config && !config.paymentsLive && (
        <p className="muted small center">Демо-режим: оплата имитируется. Подключите Click/Payme в @BotFather для реальных платежей.</p>
      )}

      <BottomBar>
        <button className="btn btn-primary btn-split" disabled={!agree || busy || !lines.length} onClick={pay}>
          <span>{busy ? 'Оформляем…' : 'Оплатить залог'}</span>
          <b>{sum(total)}</b>
        </button>
      </BottomBar>
    </div>
  );
}
