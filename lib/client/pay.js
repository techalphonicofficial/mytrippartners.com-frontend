'use client';
/* Online payment from the website: GET /pay/REF/options, POST /pay/order, then either the Razorpay checkout
   (live keys on the server) or, in test mode, a "Test payment — Success / Fail" dialog (POST /pay/test).
   payOnline() resolves { ok, bookings } — bookings are the updated public bookings the payment covered. */
import { useState } from 'react';
import { get, post } from './api';
import { inr } from '@/lib/format';

export const payOptions = (ref, phone) => get(`/pay/${encodeURIComponent(ref)}/options${phone ? '?phone=' + encodeURIComponent(phone) : ''}`);

let rzpPromise = null;
const loadRazorpay = () => (rzpPromise ||= new Promise((res, rej) => {
  if (window.Razorpay) return res(window.Razorpay);
  const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.async = true;
  s.onload = () => (window.Razorpay ? res(window.Razorpay) : rej(new Error('Payment window did not load.')));
  s.onerror = () => { rzpPromise = null; rej(new Error('Could not load the payment window. Check your internet and try again.')); };
  document.head.appendChild(s);
}));

function TestPay({ o, done }) {
  const [busy, setBusy] = useState('');
  const go = async result => {
    setBusy(result);
    try { const r = await post('/pay/test', { order: o.order, result }); done(r.ok ? { ok: true, bookings: r.bookings || [] } : { ok: false, error: 'Payment failed. No money was taken — you can try again.' }); }
    catch (e) { setBusy(''); done({ ok: false, error: e.message }); }
  };
  return (
    <div className="tp-testpay">
      <p className="tp-warn"><b>Test mode.</b> No real money moves. Choose what the payment should do.</p>
      <dl className="py-dl"><dt>Amount</dt><dd className="num"><b>{inr(o.amount)}</b></dd><dt>For</dt><dd>{o.description}</dd>{o.covers.length > 1 ? <><dt>Covers</dt><dd>{o.covers.map(c => `${c.booking} (${inr(c.amount)})`).join(' + ')}</dd></> : null}<dt>Order</dt><dd className="num">{o.order}</dd></dl>
      <div className="pl-nav" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => go('fail')}>{busy === 'fail' ? 'Failing…' : 'Fail'}</button>
        <button type="button" className="btn btn-o" disabled={!!busy} onClick={() => go('success')}>{busy === 'success' ? 'Paying…' : `Success — pay ${inr(o.amount)}`}</button>
      </div>
    </div>
  );
}

/* ui: useUI() (modal for test mode). x: { ref, phone, purpose: advance | full | balance | both } */
export async function payOnline(ui, x) {
  const o = await post('/pay/order', x);
  if (o.mode === 'test') {
    return new Promise(res => {
      let settled = false;
      const done = r => { if (settled) return; settled = true; ui.closeModal(); res(r); };
      ui.openModal(<TestPay o={o} done={done} />, 'Test payment', `Booking ${x.ref}`);
    });
  }
  const Rzp = await loadRazorpay();
  return new Promise(res => {
    /* a failed attempt keeps the Razorpay window open for another try; we only finish on success or close */
    let lastErr = '';
    const rz = new Rzp({
      key: o.key, order_id: o.order, amount: o.amount * 100, currency: 'INR', name: o.name, description: o.description, prefill: o.prefill || {},
      handler: async p => {
        try { const r = await post('/pay/verify', { order: p.razorpay_order_id, payment: p.razorpay_payment_id, signature: p.razorpay_signature }); res({ ok: true, bookings: r.bookings || [] }); }
        catch (e) { res({ ok: false, error: e.message, pending: true }); }
      },
      modal: { ondismiss: () => res(lastErr ? { ok: false, error: lastErr } : { ok: false, cancelled: true }) },
    });
    rz.on('payment.failed', r => { lastErr = (r && r.error && r.error.description) || 'Payment failed. No money was taken — you can try again.'; });
    rz.open();
  });
}
