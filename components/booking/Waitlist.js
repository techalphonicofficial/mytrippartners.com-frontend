'use client';
/* "Join the waitlist" on a sold-out departure: name + mobile or email (prefilled when logged in).
   We tell everyone waiting when a seat frees up; seats go to whoever books first. POST /waitlist. */
import { useState } from 'react';
import { fmtDate } from '@/lib/format';
import { post } from '@/lib/client/api';
import { useMe } from '@/lib/client/account';
import { useUI } from '@/components/providers/UIProvider';

function WaitlistForm({ dep, title, onDone }) {
  const ui = useUI(), { customer } = useMe();
  const [f, setF] = useState({ name: (customer && customer.name) || '', phone: (customer && customer.phone) || '', email: (customer && customer.email) || '', seats: 1 });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = k => e => { setF(x => ({ ...x, [k]: e.target.value })); setErr(''); };
  const go = async e => {
    e.preventDefault();
    if (!f.name.trim()) return setErr('Enter your name.');
    const ph = f.phone.replace(/\D/g, '').slice(-10);
    if (f.phone.trim() && ph.length !== 10) return setErr('Enter a 10-digit mobile number.');
    if (!ph && !f.email.trim()) return setErr('Enter your mobile number or email so we can tell you.');
    setBusy(true);
    try {
      const r = await post('/waitlist', { dep: dep.id, name: f.name, phone: f.phone, email: f.email, seats: f.seats });
      ui.closeModal(); ui.toast(r.already ? 'You are already on the waitlist for this date' : 'You are on the waitlist — we will tell you when a seat opens'); onDone && onDone();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <form className="form" onSubmit={go} noValidate>
      <p className="muted" style={{ margin: 0, fontSize: '14px' }}>{title ? <><b>{title}</b> · </> : null}{fmtDate(dep.date)} is sold out. Join the waitlist and we will message you as soon as a seat opens — seats go to whoever books first.</p>
      <label>Your name<input value={f.name} onChange={set('name')} maxLength={80} autoComplete="name" /></label>
      <div className="row2"><label>Mobile<input value={f.phone} onChange={set('phone')} inputMode="tel" maxLength={14} autoComplete="tel" /></label><label>Email (optional)<input type="email" value={f.email} onChange={set('email')} maxLength={160} autoComplete="email" /></label></div>
      <label>Seats you need<select value={f.seats} onChange={set('seats')}>{[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <p className="err" aria-live="polite">{err}</p>
      <button className="btn btn-o" disabled={busy}>{busy ? 'Joining…' : 'Join the waitlist'}</button>
    </form>
  );
}

/* the button (only for sold-out dates of the live list) */
export default function WaitlistButton({ dep, live, title, className = 'btn btn-ghost btn-sm', style }) {
  const ui = useUI();
  const [done, setDone] = useState(false);
  if (!live || !dep || dep.status !== 'Sold out') return null;
  if (done) return <small className="muted" style={style}>On the waitlist ✓</small>;
  return <button type="button" className={className} style={style} onClick={() => ui.openModal(<WaitlistForm dep={dep} title={title} onDone={() => setDone(true)} />, 'Join the waitlist', 'Sold out')}>Join waitlist</button>;
}
