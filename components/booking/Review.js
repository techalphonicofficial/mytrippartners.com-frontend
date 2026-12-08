'use client';
/* "Rate your trip" for one booking (/my-trips/review/<ref>/), after the trip has ended. Logged-in customers only.
   The trip review is checked by our team before it shows on the website. A Trip Partner traveller also rates their
   partner (1–5 stars + a private note for our team); the average shows on that partner's profile on later trips.
   GET / POST /me/review/<ref>. */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { I } from '@/components/icons';
import { fmtDate } from '@/lib/format';
import { VIEW_PATHS } from '@/lib/routes';
import { get, post } from '@/lib/client/api';
import { useMe } from '@/lib/client/account';
import { useUI } from '@/components/providers/UIProvider';
import { LoginButton } from '@/components/layout/ChromeClient';

const WORDS = ['', 'Poor', 'Below average', 'Good', 'Very good', 'Excellent'];

function Stars({ value, onChange, label }) {
  return (
    <div className="rv-stars" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''} — ${WORDS[n]}`} className={n <= value ? 'on' : ''} onClick={() => onChange(n)}>★</button>
      ))}
      <span className="muted">{value ? WORDS[value] : 'Tap to rate'}</span>
    </div>
  );
}

export default function Review({ refNo }) {
  const ui = useUI(), { ready, customer } = useMe();
  const [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const [f, setF] = useState({ rating: 0, text: '', city: '', partnerRating: 0, partnerNote: '' });
  const load = useCallback(() => get(`/me/review/${encodeURIComponent(refNo)}`).then(x => { setD(x); setErr(''); },
    e => setErr(e.status === 404 ? 'This booking is not in your account. Log in with the mobile number or email you booked with.' : e.message)), [refNo]);
  useEffect(() => { if (customer) load(); else setD(null); }, [customer, load]);
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setMsg(''); };

  const submit = async e => {
    e.preventDefault();
    const needTrip = !d.reviewed, needPartner = d.partner && d.partner.rated == null;
    if (needTrip && !f.rating) return setMsg('Choose 1 to 5 stars for the trip.');
    if (needTrip && f.text.trim().length < 10) return setMsg('Write a few words about the trip (10 characters or more).');
    if (!needTrip && needPartner && !f.partnerRating) return setMsg(`Choose 1 to 5 stars for ${d.partner.name}.`);
    setBusy(true);
    try {
      await post(`/me/review/${encodeURIComponent(refNo)}`, { ...(needTrip ? { rating: f.rating, text: f.text, city: f.city } : {}), ...(needPartner && f.partnerRating ? { partnerRating: f.partnerRating, partnerNote: f.partnerNote } : {}) });
      ui.toast('Thank you for your review!'); await load();
    } catch (x) { setMsg(x.message); }
    setBusy(false);
  };

  const hero = (
    <section className="acct-hero"><div className="wrap"><div className="acct-id"><span className="ico-me big">★</span><div><h1>Rate your trip</h1>
      <p>{d ? `${d.pkgTitle} · ${fmtDate(d.date)} · ${d.ref}` : `Booking ${refNo}`}</p></div><Link className="btn btn-ghost" href={VIEW_PATHS.account}>My Trips</Link></div></div></section>
  );
  let body;
  if (!ready) body = <p className="muted">Loading…</p>;
  else if (!customer) body = <div className="box"><h3>Log in to rate your trip</h3><p className="muted">Use the mobile number or email you booked with.</p><LoginButton className="btn btn-o">Login with OTP</LoginButton></div>;
  else if (err) body = <div className="box"><p>{err}</p><Link className="btn btn-ghost" href={VIEW_PATHS.account}>Back to My Trips</Link></div>;
  else if (!d) body = <p className="muted">Loading…</p>;
  else if (d.cancelled) body = <div className="box"><h3>This booking was cancelled</h3></div>;
  else if (!d.open) body = <div className="box"><h3>You can rate this trip once it has ended</h3><p className="muted">Come back after {fmtDate(d.end)} — we will also send you a link.</p></div>;
  else if (d.reviewed && (!d.partner || d.partner.rated != null)) body = (
    <div className="box"><p className="tp-ok">{I.tick} Thank you! You rated this trip <b>{'★'.repeat(d.reviewed.rating)}</b>{d.partner ? <> and {d.partner.name} <b>{'★'.repeat(d.partner.rated)}</b></> : null}.</p>
      <p className="muted" style={{ marginBottom: 0 }}>{d.reviewed.status === 'Approved' ? 'Your review is live on our website.' : 'Our team checks every review before it shows on the website.'}</p></div>
  );
  else body = (
    <form className="box form rv-form" onSubmit={submit} noValidate>
      {!d.reviewed ? <>
        <h3 style={{ margin: 0 }}>How was {d.pkgTitle}?</h3>
        <Stars value={f.rating} onChange={v => set('rating', v)} label="Your rating of the trip" />
        <label>Your review<textarea value={f.text} onChange={e => set('text', e.target.value)} maxLength={1000} rows={5} placeholder="What did you like? Hotels, food, the trip captain, the places… Anything we could do better?"></textarea></label>
        <label>Your city (optional)<input value={f.city} onChange={e => set('city', e.target.value)} maxLength={60} autoComplete="address-level2" /></label>
        <p className="muted" style={{ margin: 0, fontSize: '13px' }}>Shown on our website with your first name after our team checks it.</p>
      </> : <p className="tp-ok" style={{ margin: 0 }}>{I.tick} You rated this trip <b>{'★'.repeat(d.reviewed.rating)}</b> — thank you!</p>}
      {d.partner && d.partner.rated == null ? (
        <div className="rv-partner">
          <div className="tp-top">{d.partner.photo ? <img className="tp-av" src={d.partner.photo} alt="" /> : <span className="tp-av tp-av-x">{d.partner.name.charAt(0)}</span>}
            <div><b className="tp-name">How was {d.partner.name} as a travel partner?</b><small className="muted">Only the star average is shown to travellers on later trips.</small></div></div>
          <Stars value={f.partnerRating} onChange={v => set('partnerRating', v)} label={`Your rating of ${d.partner.name}`} />
          <label>Anything our team should know? (private, optional)<textarea value={f.partnerNote} onChange={e => set('partnerNote', e.target.value)} maxLength={400} rows={2}></textarea></label>
        </div>
      ) : d.partner ? <p className="tp-ok" style={{ margin: 0 }}>{I.tick} You rated {d.partner.name} <b>{'★'.repeat(d.partner.rated)}</b>.</p> : null}
      <p className="err" aria-live="polite">{msg}</p>
      <button className="btn btn-o" disabled={busy}>{busy ? 'Sending…' : 'Send my review'}</button>
    </form>
  );
  return <>{hero}<section className="sec-tight"><div className="wrap" style={{ maxWidth: '760px' }}>{body}</div></section></>;
}
