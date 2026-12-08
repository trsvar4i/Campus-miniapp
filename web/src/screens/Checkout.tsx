import { useState } from 'react';
import { api, sum } from '../api';
import { useStore } from '../store';
import { haptic, openInvoice } from '../tg';
import { BottomBar, Checkbox, FeatureIcon, Money, ProductImg, Stepper } from '../components/ui';
import { LatticeLoader } from '../components/lib/lattice-loader';
import { dayMonth, t } from '../i18n';
import { BALANCE_DAYS, BLOCK_DAYS, STRIKE_LIMIT } from '../../../server/src/wallet.js';

export default function Checkout() {
  const { draft, cart, setQty, itemById, config, clearCart, setDraft, reset, push, back, refreshMe, toast, wallet } = useStore();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  // Экран оплаты: точки «думают», затем складываются в галочку (lattice-loader из библиотеки)
  const [pay, setPay] = useState<null | 'working' | 'done' | 'error'>(null);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const hold = config?.holdMinutes ?? 30;

  const lines = Object.entries(cart).map(([id, qty]) => ({ item: itemById.get(id)!, qty })).filter((l) => l.item);
  const total = lines.reduce((s, l) => s + l.item.price * l.qty, 0);

  const bonus = Math.min(wallet?.balance ?? 0, total);
  const toPay = total - bonus;
  const blockedUntil = wallet?.blockedUntil ?? null;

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
          toast(status === 'failed' ? t('Оплата не прошла') : t('Оплата отменена'), status === 'failed' ? 'error' : 'warning');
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
      <h1 className="title">{t('Подтверждение')}</h1>

      <section className="card seat-summary">
        <div className="seat-big">{draft.seatId}</div>
        <div className="grow">
          <b>{t(draft.zone)}</b>
          <div className="features compact">
            {draft.features.map((f) => <span key={f} className="feature"><FeatureIcon name={f} /> {t(config?.features[f] ?? f)}</span>)}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="row between"><b>{t('Залог — ваш заказ')}</b><button className="link" onClick={back}>{t('Изменить')}</button></div>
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
        <div className="row between total"><span>{t('Итого')}</span><b><Money value={total} /></b></div>
        {bonus > 0 && (
          <>
            <div className="row between"><span>{t('С баланса SAFIA')}</span><b className="bonus">−{sum(bonus)}</b></div>
            <div className="row between"><span>{t('К оплате')}</span><b><Money value={toPay} /></b></div>
          </>
        )}
      </section>

      <section className="card rules">
        <h3>{t('Как это работает')}</h3>
        <ol className="steps">
          <li>
            <b>{t('Оплатите залог')}</b>
            <span>{t('Место {seat} сразу закрепляется за вами.', { seat: draft.seatId })}</span>
          </li>
          <li>
            <b>{t('Придите за {n} минут', { n: hold })}</b>
            <span>{t('Покажите QR на кассе SAFIA — получите заказ и займёте место.')}</span>
          </li>
          <li>
            <b>{t('Место ваше на {n} часа', { n: config?.sessionHours ?? 3 })}</b>
            <span>{t('Даже при минимальном заказе — учитесь и работайте спокойно, можно освободить раньше.')}</span>
          </li>
          <li className="warn">
            <b>{t('Не успели — деньги не сгорят')}</b>
            <span>{t('Место освободится для других, а сумма перейдёт на ваш баланс SAFIA на {days} дней.', { days: BALANCE_DAYS })}</span>
          </li>
        </ol>
        <Checkbox checked={agree} onChange={setAgree}>
          {t('Понимаю: {limit} неявки за месяц закрывают бронь на {days} дней', { limit: STRIKE_LIMIT, days: BLOCK_DAYS })}
        </Checkbox>
        <p className="muted small">{t('Оплачивая, вы соглашаетесь с')} <button className="link small" onClick={() => push({ name: 'legal', doc: 'offer' })}>{t('публичной офертой')}</button>.</p>
      </section>

      {blockedUntil && (
        <section className="card rules-mini">
          <p>{t('Бронь временно закрыта: {n} неявки за месяц. Снова можно с {date}.', { n: wallet?.noShows ?? STRIKE_LIMIT, date: dayMonth(blockedUntil) })}</p>
        </section>
      )}

      {config && !config.paymentsLive && (
        <p className="muted small center">{t('Демо-режим: оплата имитируется. Подключите Click/Payme в @BotFather для реальных платежей.')}</p>
      )}

      {pay && (
        <div className="pay-overlay" role="dialog" aria-modal="true" aria-label={t('Оплата залога')}>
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
              label={t('Оплачиваем залог')}
              doneLabel={t('Место {seat} ваше', { seat: draft.seatId })}
              errorLabel={t('Оплата не прошла')}
            />
            <p className="muted small">{pay === 'done' ? t('У вас {n} минут, чтобы прийти', { n: hold }) : pay === 'error' ? t('Деньги не списаны') : t('Не закрывайте приложение')}</p>
          </div>
        </div>
      )}

      <BottomBar>
        <button className="btn btn-primary btn-split" disabled={!agree || busy || !lines.length || Boolean(blockedUntil)} onClick={submit}>
          <span>{busy ? t('Оформляем…') : toPay ? t('Оплатить залог') : t('Забронировать')}</span>
          <b><Money value={toPay} /></b>
        </button>
      </BottomBar>
    </div>
  );
}
