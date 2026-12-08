'use client';
/* =====================================================================
   "Find your travel partner" for one booking (/my-trips/partner/<ref>/), logged-in customers only.
   Steps: eligible booking → advance paid → partner profile → join the pool of this departure →
   travellers on the same date (send requests) / requests for you (accept or decline) → final match → predefined chat.
   Sending and accepting show the disclaimer (final match, amounts, no contact details) and need the box ticked.
   ===================================================================== */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { I } from '@/components/icons';
import { inr, fmtDate } from '@/lib/format';
import { PATHS, VIEW_PATHS } from '@/lib/routes';
import { useUI } from '@/components/providers/UIProvider';
import { useMe } from '@/lib/client/account';
import { partnerApi } from '@/lib/client/partner';
import { fileToJpeg } from '@/lib/partner/state';
import { readProof } from '@/lib/booking/files';
import { LoginButton } from '@/components/layout/ChromeClient';

const GENDER = { female: 'Woman', male: 'Man', other: 'Other' };
const FOOD = { veg: 'Vegetarian', nonveg: 'Non-veg', vegan: 'Vegan', jain: 'Jain', any: 'Eats anything' };
const HABIT = { no: 'No', sometimes: 'Sometimes', yes: 'Yes' };
const PREF = { any: 'Anyone', female: 'Women', male: 'Men' };
const ID_TYPE = { aadhaar: 'Aadhaar', passport: 'Passport', dl: 'Driving licence', voter: 'Voter ID', pan: 'PAN' };
const range = (a, b) => (b && b !== a ? `${fmtDate(a)} – ${fmtDate(b)}` : fmtDate(a));
const linkBtn = { background: 'none', border: 0, padding: 0, fontSize: 'inherit' };

/* ---------- a traveller card ---------- */
function Person({ m, children, compact }) {
  return (
    <article className="tp-card">
      <div className="tp-top">{m.photo ? <img className="tp-av" src={m.photo} alt="" /> : <span className="tp-av tp-av-x">{(m.firstName || '?').charAt(0)}</span>}
        <div><b className="tp-name">{m.firstName}{m.age ? `, ${m.age}` : ''}</b><small className="muted">{[GENDER[m.gender], m.city].filter(Boolean).join(' · ')}</small>
          {m.compatible ? <span className="stat" style={{ marginTop: '4px' }}>Matches your preferences</span> : null}</div></div>
      {compact ? null : <>
        {m.bio ? <p className="tp-bio">{m.bio}</p> : null}
        <ul className="tp-facts">
          {m.languages && m.languages.length ? <li><b>Speaks</b>{m.languages.join(', ')}</li> : null}
          <li><b>Food</b>{FOOD[m.food] || '—'}</li><li><b>Smoking · drinking</b>{HABIT[m.smoking] || '—'} · {HABIT[m.drinking] || '—'}</li>
          {m.styles && m.styles.length ? <li><b>Likes</b>{m.styles.join(', ')}</li> : null}
          <li><b>Looking for</b>{PREF[m.prefGender] || 'Anyone'}, {m.prefAgeMin}–{m.prefAgeMax}</li>
        </ul></>}
      {children ? <div className="tp-act">{children}</div> : null}
    </article>
  );
}

/* ---------- disclaimer: send a request ---------- */
function SendRequest({ refNo, m, onDone }) {
  const ui = useUI();
  const [mode, setMode] = useState('each'), [q, setQ] = useState(null), [ok, setOk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { partnerApi.quote(refNo, m.pool).then(setQ, e => setErr(e.message)); }, [refNo, m.pool]);
  const send = async () => {
    if (!ok) return setErr('Please tick the box to confirm.');
    setBusy(true); setErr('');
    try { await partnerApi.request(refNo, m.pool, mode); ui.closeModal(); ui.toast(`Request sent to ${m.firstName}`); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="form">
      <Person m={m} compact />
      <p className="pl-l" style={{ margin: '4px 0 0' }}>Remaining balance</p>
      <div className="ropts">
        <label className="ropt"><input type="radio" name="tp-pay" checked={mode === 'each'} onChange={() => setMode('each')} /><span><b>Each pays their own</b><small>You pay your balance{q ? ` (${inr(q.myBalance)})` : ''}; {m.firstName} pays theirs.</small></span></label>
        <label className="ropt"><input type="radio" name="tp-pay" checked={mode === 'both'} onChange={() => setMode('both')} /><span><b>I will pay for both</b><small>{q ? `Your balance ${inr(q.myBalance)} + ${m.firstName}'s balance ${inr(q.theirBalance)} = ${inr(q.myBalance + q.theirBalance)}` : 'Your balance and theirs'}. You stay responsible for paying it; if it is not paid in time, {m.firstName} is told and can pay their own.</small></span></label>
      </div>
      <div className="tp-warn"><b>Before you send</b><ul><li>If {m.firstName} accepts, you are <b>matched for this trip and it is final</b> — it cannot be changed.</li><li>All your other pending requests then expire.</li><li>No phone numbers or emails are shared, before or after the match. You chat with predefined messages only.</li></ul></div>
      <label className="chk"><input type="checkbox" checked={ok} onChange={e => { setOk(e.target.checked); setErr(''); }} /> I understand the match is final and agree to these terms.</label>
      <p className="err" aria-live="polite">{err}</p>
      <button type="button" className="btn btn-o" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send request'}</button>
    </div>
  );
}

/* ---------- disclaimer: accept a request ---------- */
function AcceptRequest({ r, balance, onDone }) {
  const ui = useUI();
  const [ok, setOk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    if (!ok) return setErr('Please tick the box to confirm.');
    setBusy(true); setErr('');
    try { await partnerApi.respond(r.id, 'accept'); ui.closeModal(); ui.toast(`You are matched with ${r.person.firstName}!`); onDone(); } catch (e) { setErr(e.message); onDone(); } finally { setBusy(false); }
  };
  return (
    <div className="form">
      <Person m={r.person} compact />
      <div className="tp-warn"><b>Before you accept</b><ul><li>You and {r.person.firstName} become <b>travel partners for this trip — final</b>, it cannot be changed.</li>
        <li>{r.payMode === 'both' ? <>{r.person.firstName} has offered to pay your remaining balance ({inr(balance)}). Your booking stays your responsibility: if it is not paid in time you are told and can pay it yourself.</> : <>Each of you pays your own balance — yours is {inr(balance)}.</>}</li>
        <li>Every other pending request of both of you expires.</li><li>No phone numbers or emails are shared. You chat with predefined messages only.</li></ul></div>
      <label className="chk"><input type="checkbox" checked={ok} onChange={e => { setOk(e.target.checked); setErr(''); }} /> I understand the match is final and agree to these terms.</label>
      <p className="err" aria-live="polite">{err}</p>
      <button type="button" className="btn btn-o" disabled={busy} onClick={go}>{busy ? 'Accepting…' : `Accept ${r.person.firstName} as my partner`}</button>
    </div>
  );
}

/* ---------- partner profile form ---------- */
function ProfileForm({ data, onSaved, onCancel }) {
  const cur = data.profile, ch = data.choices;
  const [f, setF] = useState(() => ({
    firstName: cur ? cur.firstName : '', age: cur ? cur.age : '', gender: cur ? cur.gender : '', city: cur ? cur.city : '', bio: cur ? cur.bio : '',
    languages: cur ? cur.languages : [], food: cur ? cur.food : '', smoking: cur ? cur.smoking : 'no', drinking: cur ? cur.drinking : 'no', styles: cur ? cur.styles : [],
    prefGender: cur ? cur.prefGender : 'any', prefAgeMin: cur ? cur.prefAgeMin : 18, prefAgeMax: cur ? cur.prefAgeMax : 60,
    idType: cur ? cur.idType : '', idLast4: cur ? cur.idLast4 : '', emergencyName: cur ? cur.emergencyName : '', emergencyPhone: cur ? cur.emergencyPhone : '', consent: !!(cur && cur.consentAt),
  }));
  const photoIn = useRef(null);
  const [photo, setPhoto] = useState(''), [idFile, setIdFile] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setErr(''); };
  const tog = (k, v, max) => setF(x => ({ ...x, [k]: x[k].includes(v) ? x[k].filter(y => y !== v) : x[k].length >= max ? x[k] : [...x[k], v] }));
  const pickPhoto = async e => { const file = e.target.files[0]; if (!file) return; try { setPhoto(await fileToJpeg(file, 600, true)); } catch (x) { setErr(x.message); } };
  const pickId = async e => { const file = e.target.files[0]; if (!file) return; try { setIdFile((await readProof(file)).file); } catch (x) { setErr(x.message); } };
  const save = async e => {
    e.preventDefault();
    if (!f.firstName.trim() || !f.gender || !f.city.trim() || !f.age) return setErr('First name, age, gender and city are required.');
    if (+f.age < 18) return setErr('Trip Partner is for travellers aged 18 or more.');
    if (!cur && !idFile) return setErr('Upload a photo of your government ID (seen only by our team).');
    if (!f.consent) return setErr('Please agree to show your profile to travellers on the same trip.');
    setBusy(true); setErr('');
    try { await partnerApi.saveProfile({ ...f, photo: photo || undefined, idFile: idFile || undefined }); onSaved(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <form className="form box" noValidate onSubmit={save} id="tp-profile">
      <h3 style={{ margin: 0 }}>{cur ? 'Edit your partner profile' : 'Create your partner profile'}</h3>
      <p className="muted" style={{ margin: 0, fontSize: '13.5px' }}>Travellers on the same date see your first name, age, gender, city, photo and the details below. Your full name, mobile, email, ID and emergency contact are seen only by our team.{data.settings.approval === 'admin' ? ' Our team checks every profile before it is shown.' : ''}</p>
      <div className="tp-photo">{photo || (cur && cur.photo) ? <img className="tp-av" src={photo || cur.photo} alt="" /> : <span className="tp-av tp-av-x">{(f.firstName || '?').charAt(0)}</span>}<button type="button" className="btn btn-ghost btn-sm" onClick={() => photoIn.current.click()}>{photo || (cur && cur.photo) ? 'Change photo' : 'Add a photo'}</button><input ref={photoIn} type="file" accept="image/*" hidden onChange={pickPhoto} /><small className="muted">A clear photo of you — no group photos.</small></div>
      <div className="row2"><label>First name<input value={f.firstName} onChange={e => set('firstName', e.target.value)} maxLength={40} autoComplete="given-name" /></label><label>Age<input type="number" min="18" max="99" value={f.age} onChange={e => set('age', e.target.value)} /></label></div>
      <div className="row2"><label>Gender<select value={f.gender} onChange={e => set('gender', e.target.value)}><option value="">Choose</option>{ch.gender.map(g => <option key={g} value={g}>{GENDER[g]}</option>)}</select></label><label>City<input value={f.city} onChange={e => set('city', e.target.value)} maxLength={60} autoComplete="address-level2" /></label></div>
      <label>About you (short)<textarea value={f.bio} onChange={e => set('bio', e.target.value)} maxLength={400} placeholder="What kind of traveller are you? No phone numbers, emails or social handles."></textarea></label>
      <p className="pl-l" style={{ margin: 0 }}>Languages you speak</p><div className="pchips">{ch.languages.map(l => <button type="button" key={l} className={f.languages.includes(l) ? 'on' : undefined} onClick={() => tog('languages', l, 6)}>{l}</button>)}</div>
      <p className="pl-l" style={{ margin: 0 }}>Travel style (up to 5)</p><div className="pchips">{ch.styles.map(l => <button type="button" key={l} className={f.styles.includes(l) ? 'on' : undefined} onClick={() => tog('styles', l, 5)}>{l}</button>)}</div>
      <div className="row2"><label>Food<select value={f.food} onChange={e => set('food', e.target.value)}><option value="">Choose</option>{ch.food.map(x => <option key={x} value={x}>{FOOD[x]}</option>)}</select></label>
        <label>Smoking<select value={f.smoking} onChange={e => set('smoking', e.target.value)}>{ch.smoking.map(x => <option key={x} value={x}>{HABIT[x]}</option>)}</select></label></div>
      <div className="row2"><label>Drinking<select value={f.drinking} onChange={e => set('drinking', e.target.value)}>{ch.drinking.map(x => <option key={x} value={x}>{HABIT[x]}</option>)}</select></label>
        <label>Partner I prefer<select value={f.prefGender} onChange={e => set('prefGender', e.target.value)}>{ch.prefGender.map(x => <option key={x} value={x}>{PREF[x]}</option>)}</select></label></div>
      <div className="row2"><label>Partner age from<input type="number" min="18" max="99" value={f.prefAgeMin} onChange={e => set('prefAgeMin', e.target.value)} /></label><label>to<input type="number" min="18" max="99" value={f.prefAgeMax} onChange={e => set('prefAgeMax', e.target.value)} /></label></div>
      <h4 style={{ margin: '6px 0 0' }}>Seen only by our team</h4>
      <div className="row2"><label>ID type<select value={f.idType} onChange={e => set('idType', e.target.value)}><option value="">Choose</option>{ch.idType.map(x => <option key={x} value={x}>{ID_TYPE[x]}</option>)}</select></label><label>Last 4 characters of the ID<input value={f.idLast4} onChange={e => set('idLast4', e.target.value.slice(0, 4))} maxLength={4} /></label></div>
      <label>Photo or PDF of your ID{cur && cur.hasId ? ' (uploaded — choose a file only to replace it)' : ''}<input type="file" accept="image/*,application/pdf" onChange={pickId} /></label>
      <div className="row2"><label>Emergency contact name<input value={f.emergencyName} onChange={e => set('emergencyName', e.target.value)} maxLength={80} /></label><label>Emergency contact mobile<input value={f.emergencyPhone} onChange={e => set('emergencyPhone', e.target.value)} inputMode="tel" maxLength={20} /></label></div>
      <label className="chk"><input type="checkbox" checked={f.consent} onChange={e => set('consent', e.target.checked)} /> I agree to show my partner profile to travellers on the same trip. TripPartner connects travellers and does not guarantee anyone&apos;s behaviour.</label>
      <p className="err" aria-live="polite">{err}</p>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}><button className="btn btn-o" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>{onCancel ? <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button> : null}</div>
    </form>
  );
}

/* ---------- predefined chat ---------- */
function Chat({ match }) {
  const ui = useUI();
  const [msgs, setMsgs] = useState(match.chat || []), [busy, setBusy] = useState(false);
  const last = useRef(0), box = useRef(null);
  last.current = msgs.length ? msgs[msgs.length - 1].id : 0;
  const poll = useCallback(() => partnerApi.chat(match.id, last.current).then(n => { if (n.length) setMsgs(m => [...m, ...n.filter(x => !m.some(y => y.id === x.id))]); }, () => {}), [match.id]);
  useEffect(() => { const t = setInterval(poll, 15000); return () => clearInterval(t); }, [poll]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.length]);
  const say = async id => { setBusy(true); try { await partnerApi.say(match.id, id); await poll(); } catch (e) { ui.toast(e.message); } finally { setBusy(false); } };
  return (
    <div className="box tp-chat-box"><h3 style={{ margin: '0 0 4px' }}>Trip chat with {match.person.firstName}</h3><p className="muted" style={{ margin: '0 0 10px', fontSize: '13px' }}>Pick a message to send. Typing is turned off so that no contact details are shared.</p>
      <div className="tp-chat" ref={box}>{msgs.length ? msgs.map(m => <div key={m.id} className={'tp-msg' + (m.me ? ' me' : '')}><span>{m.text}</span><small>{new Date(m.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></div>) : <p className="muted" style={{ textAlign: 'center', margin: '18px 0' }}>Say hello to {match.person.firstName} 👋</p>}</div>
      <div className="pchips" style={{ marginTop: '10px' }}>{match.messages.map(m => <button type="button" key={m.id} disabled={busy} onClick={() => say(m.id)}>{m.text}</button>)}</div></div>
  );
}

/* ---------- date shift (admin switch) ---------- */
function DateShift({ data, onDone }) {
  const ui = useUI();
  const [pick, setPick] = useState(''), [ok, setOk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const d = data.otherDates.find(x => x.id === pick);
  const go = async () => {
    if (!d) return setErr('Choose a date.');
    if (!ok) return setErr('Please tick the box to confirm.');
    setBusy(true); setErr('');
    try { const r = await partnerApi.shift(data.booking.ref, d.id); ui.toast(`Moved to ${fmtDate(r.date)}`); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <details className="box"><summary style={{ cursor: 'pointer', fontWeight: 700 }}>No partner yet? Move to another date</summary>
      <p className="muted" style={{ fontSize: '13px' }}>Same trip, double sharing. Your pending requests expire when you move. Any price difference is added to your balance.</p>
      <div className="ropts">{data.otherDates.map(x => <label className="ropt" key={x.id}><input type="radio" name="tp-shift" checked={pick === x.id} onChange={() => { setPick(x.id); setErr(''); }} /><span><b>{range(x.date, x.end)}</b><small>{x.open ? `${x.open} open for a partner` : 'Nobody open for a partner yet'}{x.left != null ? ` · ${x.left} seats left` : ''} · {x.diff > 0 ? `${inr(x.diff)} more` : x.diff < 0 ? `${inr(-x.diff)} less` : 'same price'}</small></span></label>)}</div>
      {d ? <label className="chk" style={{ marginTop: '10px' }}><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> Move my booking to {range(d.date, d.end)}. New total {inr(d.total)}.</label> : null}
      <p className="err" aria-live="polite">{err}</p>
      {d ? <button type="button" className="btn btn-o btn-sm" disabled={busy} onClick={go}>{busy ? 'Moving…' : 'Move my booking'}</button> : null}
    </details>
  );
}

/* ---------- the page ---------- */
export default function FindPartner({ refNo }) {
  const ui = useUI(), { ready, customer } = useMe();
  const [data, setData] = useState(null), [err, setErr] = useState(''), [edit, setEdit] = useState(false), [only, setOnly] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(() => partnerApi.overview(refNo).then(d => { setData(d); setErr(''); }, e => setErr(e.status === 404 ? 'This booking is not in your account. Log in with the mobile number or email you booked with.' : e.message)), [refNo]);
  useEffect(() => { if (customer) load(); else setData(null); }, [customer, load]);

  const head = data ? data.booking : null;
  const hero = (
    <section className="acct-hero"><div className="wrap"><div className="acct-id"><span className="ico-me big">{I.users}</span><div><h1>Find your travel partner</h1>
      <p>{head ? `${head.pkgTitle} · ${range(head.date, head.end)} · ${head.ref}` : `Booking ${refNo}`}</p></div><Link className="btn btn-ghost" href={VIEW_PATHS.account}>My Trips</Link></div></div></section>
  );
  let body;
  if (!ready) body = <p className="muted">Loading…</p>;
  else if (!customer) body = <div className="box"><h3>Log in to continue</h3><p className="muted">Use the mobile number or email you booked with.</p><LoginButton className="btn btn-o">Login with OTP</LoginButton></div>;
  else if (err) body = <div className="box"><p>{err}</p><Link className="btn btn-ghost" href={VIEW_PATHS.account}>Back to My Trips</Link></div>;
  else if (!data) body = <p className="muted">Loading…</p>;
  else {
    const d = data, b = d.booking, prof = d.profile, pool = d.pool;
    const act = async (fn, msg) => { setBusy(true); try { await fn(); if (msg) ui.toast(msg); await load(); } catch (e) { ui.toast(e.message); } finally { setBusy(false); } };
    if (!d.eligible.ok && !pool) body = <div className="box"><h3>Trip Partner is not available for this booking</h3><p className="muted">{d.eligible.why}</p></div>;
    else if (pool && pool.status === 'Matched' && d.match) {
      const m = d.match;
      body = (
        <div className="grid g2" style={{ alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: '16px' }}><div className="box tp-matched"><span className="stat">Matched · final</span><h2 style={{ margin: '8px 0 4px' }}>You and {m.person.firstName} are travel partners</h2><p className="muted" style={{ margin: 0 }}>For {b.pkgTitle}, {range(b.date, b.end)}. You will share a double room. Meet at the pickup point — contact details are not shared.</p>
            {m.payer ? <p className="tp-warn" style={{ marginTop: '10px' }}>{m.payer === 'me' ? `You offered to pay both balances (yours ${inr(b.balance)} + ${m.person.firstName}'s).` : `${m.person.firstName} offered to pay your balance (${inr(b.balance)}). If it is not paid in time we will tell you, and you can pay it yourself.`}</p> : null}
            {b.balance > 0 ? <Link className="btn btn-o btn-sm" style={{ marginTop: '10px' }} href={PATHS.pay(b.ref)}>{I.wallet} Pay balance {inr(b.balance)}</Link> : null}</div>
            <Person m={m.person} /></div>
          <Chat match={m} />
        </div>
      );
    } else if (!d.advancePaid && !pool) body = <div className="box"><h3>Pay the advance first</h3><p className="muted">The partner pool is open to travellers with a confirmed seat. Pay the {inr(b.adv)} advance — once it is verified you can create your profile and meet the travellers on this date.</p><Link className="btn btn-o" href={PATHS.pay(b.ref)}>{I.wallet} Pay advance</Link></div>;
    else if (!prof || edit) body = <ProfileForm data={d} onSaved={() => { setEdit(false); ui.toast('Profile saved'); load(); }} onCancel={prof ? () => setEdit(false) : null} />;
    else {
      const status = prof.status === 'Pending' ? <p className="tp-warn">Your profile is waiting for approval by our team. Until then other travellers do not see you and you cannot send requests.</p>
        : prof.status === 'Rejected' ? <p className="tp-warn">Your profile needs a change: <b>{prof.rejectReason}</b>. <button type="button" className="link-arrow" style={linkBtn} onClick={() => setEdit(true)}>Edit profile</button></p> : null;
      const me = <Person m={{ ...prof, compatible: false }} compact><button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(true)}>Edit profile</button></Person>;
      if (!pool || !['Open', 'Matched'].includes(pool.status)) {
        body = (
          <div className="grid g2" style={{ alignItems: 'start' }}><div className="box"><h3 style={{ marginTop: 0 }}>{pool && pool.status === 'Left' ? 'Rejoin the partner pool' : 'Join the partner pool'}</h3>
            <p className="muted">You will see the other solo travellers on {fmtDate(b.date)} who are looking for a partner, and they will see your profile. Requests close on {fmtDate(d.settings.cutoff)}.</p>{status}
            {pool && pool.status === 'Removed' ? <p className="tp-warn">Our team removed this booking from the partner pool. Please contact support.</p>
              : d.settings.requestsOpen ? <button type="button" className="btn btn-o" disabled={busy || prof.status === 'Rejected'} onClick={() => act(() => partnerApi.join(b.ref), 'You are open for a partner on this date')}>Open for a partner</button> : <p className="muted">Partner requests for this date have closed.</p>}</div>{me}</div>
        );
      } else {
        const members = d.members.filter(m => !only || m.compatible), rec = d.received.filter(r => r.status === 'Pending'), sent = d.sent.filter(r => r.status === 'Pending'), past = [...d.sent, ...d.received].filter(r => r.status !== 'Pending');
        const canAct = prof.status === 'Approved' && d.settings.requestsOpen;
        body = (
          <div style={{ display: 'grid', gap: '20px' }}>
            <div className="tp-bar"><span className="stat">Open for a partner</span><span className="muted">Requests close {fmtDate(d.settings.cutoff)}{d.settings.maxPending ? ` · up to ${d.settings.maxPending} pending requests at a time` : ''}</span>
              <button type="button" className="link-arrow" style={{ ...linkBtn, marginLeft: 'auto' }} disabled={busy} onClick={() => { if (confirm('Leave the partner pool for this trip? Your pending requests expire.')) act(() => partnerApi.leave(b.ref), 'You left the partner pool'); }}>Leave pool</button></div>
            {status}
            {rec.length ? <section><h2 className="tp-h">Requests for you <span className="num">{rec.length}</span></h2><div className="grid g3">{rec.map(r => (
              <Person key={r.id} m={r.person}>{r.payMode === 'both' ? <p className="tp-offer">{r.person.firstName} offers to pay your balance too</p> : null}
                <button type="button" className="btn btn-o btn-sm" disabled={!canAct || busy} onClick={() => ui.openModal(<AcceptRequest r={r} balance={b.balance} onDone={load} />, `Accept ${r.person.firstName}?`, 'A match is final')}>Accept…</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act(() => partnerApi.respond(r.id, 'decline'), 'Request declined')}>Decline</button></Person>
            ))}</div></section> : null}
            <section><div className="tp-h-row"><h2 className="tp-h">Travellers on {fmtDate(b.date)} <span className="num">{d.members.length}</span></h2>{d.members.some(m => m.compatible) ? <label className="chk" style={{ margin: 0 }}><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> Only those who match my preferences</label> : null}</div>
              {members.length ? <div className="grid g3">{members.map(m => (
                <Person key={m.pool} m={m}>{m.request ? (m.request.dir === 'sent'
                  ? <><span className="muted" style={{ fontSize: '13px' }}>Request sent — waiting</span><button type="button" className="link-arrow" style={linkBtn} disabled={busy} onClick={() => act(() => partnerApi.withdraw(m.request.id), 'Request withdrawn')}>Withdraw</button></>
                  : <span className="muted" style={{ fontSize: '13px' }}>Sent you a request — see above</span>)
                  : <button type="button" className="btn btn-o btn-sm" disabled={!canAct || busy} onClick={() => ui.openModal(<SendRequest refNo={b.ref} m={m} onDone={load} />, `Send ${m.firstName} a request`, 'Read before you send')}>Send request…</button>}</Person>
              ))}</div> : <div className="empty">{d.members.length ? 'Nobody matches your preferences yet — untick the filter to see everyone.' : 'You are the first one on this date. We will email you when someone sends you a request; other travellers who book this date will see your profile.'}</div>}</section>
            {sent.length ? <section><h2 className="tp-h">Your pending requests <span className="num">{sent.length}</span></h2><ul className="checks">{sent.map(r => <li key={r.id}>{I.clock}<span><b>{r.person.firstName}</b> · {r.payMode === 'both' ? 'you offered to pay both' : 'each pays own'} · <button type="button" className="link-arrow" style={linkBtn} disabled={busy} onClick={() => act(() => partnerApi.withdraw(r.id), 'Request withdrawn')}>Withdraw</button></span></li>)}</ul></section> : null}
            {past.length ? <details><summary style={{ cursor: 'pointer' }} className="muted">Earlier requests ({past.length})</summary><ul className="checks" style={{ marginTop: '8px' }}>{past.map(r => <li key={r.id}>{I.dot || I.check}<span>{d.sent.includes(r) ? `To ${r.person.firstName}` : `From ${r.person.firstName}`} · {r.status}{r.reason ? ` — ${r.reason}` : ''}</span></li>)}</ul></details> : null}
            <div className="grid g2" style={{ alignItems: 'start' }}>{me}{d.settings.dateShift && d.otherDates.length ? <DateShift data={d} onDone={load} /> : null}</div>
          </div>
        );
      }
    }
  }
  return <>{hero}<section className="sec-tight"><div className="wrap">{body}</div></section></>;
}
