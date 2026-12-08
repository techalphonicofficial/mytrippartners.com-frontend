'use client';
/* Self check-in for one booking (PRD 10): opens once the booking is fully paid. The traveller confirms every
   traveller's name, gender and age and adds an emergency contact (someone not travelling). The room type shows
   once the company has allotted rooms; roommates are met at the pickup point. GET / POST /me/checkin/<ref>. */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { I } from '@/components/icons';
import { inr, fmtDate } from '@/lib/format';
import { PATHS, VIEW_PATHS } from '@/lib/routes';
import { get, post } from '@/lib/client/api';
import { useMe, syncTrips } from '@/lib/client/account';
import { useUI } from '@/components/providers/UIProvider';
import { LoginButton } from '@/components/layout/ChromeClient';

const ROOM = { solo: 'Solo room', double: 'Double room', triple: 'Triple room', quad: 'Quad room' };

export default function Checkin({ refNo }) {
  const ui = useUI(), { ready, customer } = useMe();
  const [d, setD] = useState(null), [err, setErr] = useState(''), [form, setForm] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const load = useCallback(() => get(`/me/checkin/${encodeURIComponent(refNo)}`).then(x => {
    setD(x); setErr('');
    setForm({ travellers: x.travellers.map(t => ({ name: t.name || '', gender: t.gender || '', age: t.age || '' })), emergency: { name: x.emergency.name || '', phone: x.emergency.phone || '' } });
  }, e => setErr(e.status === 404 ? 'This booking is not in your account. Log in with the mobile number or email you booked with.' : e.message)), [refNo]);
  useEffect(() => { if (customer) load(); else setD(null); }, [customer, load]);

  const setT = (i, k) => e => { const v = e.target.value; setForm(f => ({ ...f, travellers: f.travellers.map((t, j) => (j === i ? { ...t, [k]: v } : t)) })); setMsg(''); };
  const setE = k => e => { const v = e.target.value; setForm(f => ({ ...f, emergency: { ...f.emergency, [k]: v } })); setMsg(''); };
  const submit = async e => {
    e.preventDefault();
    for (const [i, t] of form.travellers.entries()) {
      if (!t.name.trim()) return setMsg(`Enter the full name of traveller ${i + 1}.`);
      if (!t.gender) return setMsg(`Choose the gender of ${t.name}.`);
      if (!(+t.age >= 1)) return setMsg(`Enter the age of ${t.name}.`);
    }
    if (!form.emergency.name.trim() || form.emergency.phone.replace(/\D/g, '').slice(-10).length !== 10) return setMsg('Add an emergency contact with a 10-digit mobile number.');
    setBusy(true);
    try { await post(`/me/checkin/${encodeURIComponent(refNo)}`, form); ui.toast('You are checked in — see you at the pickup point!'); syncTrips().catch(() => {}); await load(); }
    catch (x) { setMsg(x.message); }
    setBusy(false);
  };

  const hero = (
    <section className="acct-hero"><div className="wrap"><div className="acct-id"><span className="ico-me big">{I.tick}</span><div><h1>Check in for your trip</h1>
      <p>{d ? `${d.pkgTitle} · ${fmtDate(d.date)} · ${d.ref}` : `Booking ${refNo}`}</p></div><Link className="btn btn-ghost" href={VIEW_PATHS.account}>My Trips</Link></div></div></section>
  );
  let body;
  if (!ready) body = <p className="muted">Loading…</p>;
  else if (!customer) body = <div className="box"><h3>Log in to check in</h3><p className="muted">Use the mobile number or email you booked with.</p><LoginButton className="btn btn-o">Login with OTP</LoginButton></div>;
  else if (err) body = <div className="box"><p>{err}</p><Link className="btn btn-ghost" href={VIEW_PATHS.account}>Back to My Trips</Link></div>;
  else if (!d || !form) body = <p className="muted">Loading…</p>;
  else if (d.cancelled) body = <div className="box"><h3>This booking is cancelled</h3></div>;
  else if (!d.open) body = <div className="box"><h3>Check-in opens once your trip is fully paid</h3><p className="muted">Balance due: <b className="num">{inr(d.balance)}</b>. Pay it and come back here to check in.</p><Link className="btn btn-o" href={PATHS.pay(d.ref)}>{I.wallet} Pay balance {inr(d.balance)}</Link></div>;
  else body = (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      <form className="box form" onSubmit={submit} noValidate>
        {d.checkin ? <p className="tp-ok" style={{ marginBottom: '12px' }}>{I.tick} Checked in on {new Date(d.checkin.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{d.checkin.mode !== 'self' ? ' by your trip captain' : ''}. You can still correct the details.</p> : null}
        {form.travellers.map((t, i) => (
          <fieldset key={i} className="ck-tr"><legend>Traveller {i + 1}{i === 0 ? ' (you)' : ''}</legend>
            <label>Full name (as on ID)<input value={t.name} onChange={setT(i, 'name')} autoComplete={i === 0 ? 'name' : 'off'} maxLength={80} required /></label>
            <div className="row2"><label>Gender<select value={t.gender} onChange={setT(i, 'gender')} required><option value="">Choose</option><option value="F">Female</option><option value="M">Male</option><option value="O">Other</option></select></label>
              <label>Age<input type="number" min="1" max="120" inputMode="numeric" value={t.age} onChange={setT(i, 'age')} required /></label></div>
          </fieldset>
        ))}
        <fieldset className="ck-tr"><legend>Emergency contact</legend><p className="muted" style={{ margin: '0 0 8px', fontSize: '13px' }}>Someone who is not on this trip. We call them only in an emergency.</p>
          <div className="row2"><label>Name<input value={form.emergency.name} onChange={setE('name')} maxLength={80} required /></label><label>Mobile number<input type="tel" inputMode="numeric" maxLength={14} value={form.emergency.phone} onChange={setE('phone')} required /></label></div></fieldset>
        <p className="err" role="alert">{msg}</p>
        <button className="btn btn-o" type="submit" disabled={busy}>{busy ? 'Saving…' : d.checkin ? 'Save changes' : <>Check in {I.arrow}</>}</button>
      </form>
      <aside className="box"><h3 style={{ marginTop: 0 }}>At the pickup point</h3>
        <ul className="muted" style={{ paddingLeft: '18px', fontSize: '14px', display: 'grid', gap: '6px' }}><li>Carry the original ID of every traveller (Aadhaar, passport, driving licence or voter ID).</li><li>Your trip captain confirms the list and hands over the room details.</li><li>Rooms the company assigns are always same gender; a travel partner you matched with shares your room.</li></ul>
        <h3>Your room</h3>{d.rooms.length ? <p>{d.rooms.map(r => ROOM[r.type] || r.type).join(', ')} — you meet your roommates at the pickup point.</p> : <p className="muted">Rooms are allotted before departure. You meet your roommates at the pickup point.</p>}</aside>
    </div>
  );
  return <>{hero}<section className="sec-tight"><div className="wrap">{body}</div></section></>;
}
