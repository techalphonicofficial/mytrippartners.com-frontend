'use client';
/* =====================================================================
   "Find your travel partner" for one booking (/my-trips/partner/<ref>/), logged-in customers only.
   Steps: eligible booking → advance paid → partner profile → join the pool of this departure →
   travellers on the same date (send requests) / requests for you (accept or decline) → final match → predefined chat.
   Sending and accepting show the disclaimer (final match, amounts, no contact details) and need the box ticked.
   Safety: every traveller card has "Report / block"; the matched partner can be reported (our team can end the match).
   Cards show "ID verified" (checked by our team) and the star average from past partners.
   ===================================================================== */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { I } from '@/components/icons';
import { inr, fmtDate } from '@/lib/format';
import { PATHS, VIEW_PATHS } from '@/lib/routes';
import { useUI } from '@/components/providers/UIProvider';
import { useMe } from '@/lib/client/account';
import { partnerApi } from '@/lib/client/partner';
import { payOptions, payOnline } from '@/lib/client/pay';
import { fileToJpeg, readProof } from '@/lib/booking/files';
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
          <span className="tp-badges">{m.verified ? <span className="tp-ver" title="Our team checked this traveller’s government ID">{I.shield || I.tick} ID verified</span> : null}{m.rating ? <span className="tp-rate" title={`Average from ${m.rating.n} past travel partner${m.rating.n === 1 ? '' : 's'}`}>★ {m.rating.avg} <small>({m.rating.n})</small></span> : null}</span>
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
/* nobody else is open on this date: either you are the first, or everyone else has already paired up */
function Alone({ d }) {
  const pairs = (d.date && d.date.matchedPairs) || 0;
  const closed = [...d.sent, ...d.received].filter(r => r.status === 'Expired' && /another traveller|One of you found a partner/.test(r.reason || ''));
  const names = [...new Set(closed.map(r => r.person && r.person.firstName).filter(Boolean))];
  if (!pairs) return <div className="empty">You are the first one open for a partner on this date. Travellers who book this date will see your profile, and we email you as soon as someone opens for a partner or sends you a request.</div>;
  return (
    <div className="box" style={{ display: 'grid', gap: '10px' }}>
      <h3 style={{ margin: 0 }}>Everyone else on this date has a partner right now</h3>
      <p style={{ margin: 0 }}><b className="num">{pairs}</b> {pairs === 1 ? 'pair has' : 'pairs have'} already matched on {fmtDate(d.booking.date)}, so nobody is free to send a request to at the moment.
        {names.length ? <> Your request with <b>{names.join(', ')}</b> closed because {names.length === 1 ? 'they' : 'they each'} matched with another traveller.</> : null}</p>
      <ul className="checks" style={{ margin: 0 }}>
        <li>{I.clock}<span><b>You stay open for a partner.</b> When a new traveller books this date and opens for a partner, they show up here and we email you straight away.</span></li>
        <li>{I.users || I.tick}<span>Know someone who would join? Share the trip with them — a friend who books this date can match with you.</span></li>
        <li>{I.tick}<span>Your seat is safe either way. If no partner joins, you travel as booked and share a room only with travellers of the same gender, assigned by our team.</span></li>
      </ul>
    </div>
  );
}

/* ---------- report / block ---------- */
/* target: { pool } (traveller on my date / request) or { match } (my partner) */
function ReportForm({ person, target, reasons, onDone }) {
  const ui = useUI(), matched = !!target.match;
  const [reason, setReason] = useState(''), [note, setNote] = useState(''), [block, setBlock] = useState(!matched), [endAsk, setEndAsk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    if (!reason && !block) return setErr('Choose what happened.');
    if (reason === 'other' && !note.trim()) return setErr('Tell us briefly what happened.');
    setBusy(true); setErr('');
    try {
      await partnerApi.report({ ...target, reason, note, block, endAsk });
      ui.closeModal();
      ui.toast(reason ? (block ? `Reported and blocked ${person.firstName}. Our team will look into it.` : 'Thank you — our team will look into it.') : `${person.firstName} is blocked`);
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="form">
      <Person m={person} compact />
      <p className="pl-l" style={{ margin: '4px 0 0' }}>What happened?{!matched ? ' (optional if you only want to block)' : ''}</p>
      <div className="ropts">{Object.entries(reasons || {}).map(([k, l]) => <label className="ropt" key={k}><input type="radio" name="tp-rep" checked={reason === k} onChange={() => { setReason(k); setErr(''); }} /><span><b>{l}</b></span></label>)}</div>
      <label>Tell our team more (private)<textarea value={note} onChange={e => { setNote(e.target.value); setErr(''); }} maxLength={600} rows={3} placeholder="What was said or done, and when. Only our team reads this."></textarea></label>
      {matched
        ? <label className="chk"><input type="checkbox" checked={endAsk} onChange={e => setEndAsk(e.target.checked)} /> I do not want to travel with {person.firstName} — please ask the team to end our match.</label>
        : <label className="chk"><input type="checkbox" checked={block} onChange={e => { setBlock(e.target.checked); setErr(''); }} /> Block {person.firstName}: you will not see each other on Trip Partner and cannot send requests to each other.</label>}
      <p className="muted" style={{ margin: 0, fontSize: '13px' }}>{person.firstName} is not told who reported them. In an emergency during the trip, call the Trip Captain or our helpline straight away.</p>
      <p className="err" aria-live="polite">{err}</p>
      <button type="button" className="btn btn-o" disabled={busy} onClick={go}>{busy ? 'Sending…' : reason || matched ? 'Send report' : 'Block'}</button>
    </div>
  );
}
const reportBtn = (ui, person, target, reasons, onDone) => <button type="button" className="tp-report" onClick={() => ui.openModal(<ReportForm person={person} target={target} reasons={reasons} onDone={onDone} />, `Report or block ${person.firstName}`, 'Private — only our team sees it')}>Report / block</button>;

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
        <label className="ropt"><input type="radio" name="tp-pay" checked={mode === 'both'} onChange={() => setMode('both')} /><span><b>I will pay for both</b><small>{q ? `Your balance ${inr(q.myBalance)} + ${m.firstName}'s balance ${inr(q.theirBalance)} = ${inr(q.myBalance + q.theirBalance)}` : 'Your balance and theirs'}. You stay responsible for paying it; if it is not paid in time, {m.firstName} is told and can pay their own. If {m.firstName} cancels later, the refundable part of what you paid for them comes back to you (as per the cancellation policy); if you cancel, what you already paid for {m.firstName} stays with their booking.</small></span></label>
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
        <li>{r.payMode === 'both' ? <>{r.person.firstName} has offered to pay your remaining balance ({inr(balance)}). Your booking stays your responsibility: if it is not paid in time you are told and can pay it yourself. If you cancel, the refundable part of what {r.person.firstName} paid for you goes back to {r.person.firstName}, not to you.</> : <>Each of you pays your own balance — yours is {inr(balance)}.</>}</li>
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
/* Predefined chat as a conversation: plain messages ("say"), questions with ready answers ("ask") and one-tap
   answers to the partner's questions (key "<question>.<n>"). Typing stays off so no contact details are shared. */
const when = at => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function Chat({ match }) {
  const ui = useUI(), name = match.person.firstName;
  const [msgs, setMsgs] = useState(match.chat || []), [busy, setBusy] = useState(false), [tab, setTab] = useState(null);
  const last = useRef(0), box = useRef(null);
  last.current = msgs.length ? msgs[msgs.length - 1].id : 0;
  const poll = useCallback(() => partnerApi.chat(match.id, last.current).then(n => { if (n.length) setMsgs(m => [...m, ...n.filter(x => !m.some(y => y.id === x.id))]); }, () => {}), [match.id]);
  useEffect(() => { const t = setInterval(poll, 15000); return () => clearInterval(t); }, [poll]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.length]);
  const send = async key => { setBusy(true); try { await partnerApi.say(match.id, key); await poll(); } catch (e) { ui.toast(e.message); } finally { setBusy(false); } };

  const list = match.messages || [], says = list.filter(m => m.type !== 'ask'), asks = list.filter(m => m.type === 'ask'), byId = new Map(asks.map(q => [q.id, q]));
  /* latest ask of each question by each side, and whether the other side answered after it */
  const answeredAfter = (m, mine) => msgs.some(x => x.id > m.id && x.re && x.re.id === m.ask && x.me === mine);
  const latest = mine => { const o = new Map(); msgs.forEach(m => { if (m.ask && m.me === mine) o.set(m.ask, m); }); return o; };
  const pending = [...latest(false).values()].filter(m => !answeredAfter(m, true) && byId.has(m.ask));
  const waiting = new Set([...latest(true).values()].filter(m => !answeredAfter(m, false)).map(m => m.ask));
  const cur = tab || (pending.length ? 'reply' : msgs.length ? 'ask' : 'say');
  const topics = [...new Set(asks.map(q => q.topic || 'More'))];

  return (
    <div className="box tp-chat-box"><h3 style={{ margin: '0 0 4px' }}>Trip chat with {name}</h3><p className="muted" style={{ margin: '0 0 10px', fontSize: '13px' }}>Ask {name} a question, answer theirs with one tap, or say hello. Typing is turned off so that no contact details are shared.</p>
      <div className="tp-chat" ref={box} aria-live="polite">{msgs.length ? msgs.map(m => (
        <div key={m.id} className={'tp-msg' + (m.me ? ' me' : '') + (m.ask ? ' ask' : '')}>
          {m.re ? <span className="tp-re">↩ {m.re.text}</span> : null}
          {m.ask ? <span className="tp-qlabel">{I.users} Question</span> : null}
          <span>{m.text}</span>
          <small>{when(m.at)}{m.ask && m.me ? (answeredAfter(m, false) ? ' · answered' : ' · waiting for an answer') : ''}</small>
        </div>)) : <p className="muted" style={{ textAlign: 'center', margin: '18px 0' }}>Say hello to {name} 👋 — then ask a question to get to know each other.</p>}</div>

      <div className="tp-tabs" role="tablist" aria-label="What to send">
        <button type="button" role="tab" aria-selected={cur === 'reply'} className={cur === 'reply' ? 'on' : ''} onClick={() => setTab('reply')}>Reply{pending.length ? <b>{pending.length}</b> : null}</button>
        <button type="button" role="tab" aria-selected={cur === 'ask'} className={cur === 'ask' ? 'on' : ''} onClick={() => setTab('ask')}>Ask {name}</button>
        <button type="button" role="tab" aria-selected={cur === 'say'} className={cur === 'say' ? 'on' : ''} onClick={() => setTab('say')}>Say</button>
      </div>

      {cur === 'reply' ? (pending.length ? <div className="tp-reply">{pending.map(m => { const q = byId.get(m.ask); return (
        <div key={m.id} className="tp-q"><p><b>{name} asked:</b> {q.text}</p>
          <div className="pchips">{q.answers.map((a, i) => <button type="button" key={i} disabled={busy} onClick={() => send(`${q.id}.${i + 1}`)}>{a}</button>)}</div></div>); })}</div>
        : <p className="muted tp-empty">No questions waiting. Ask {name} something!</p>) : null}

      {cur === 'ask' ? <div className="tp-ask">{topics.map(tp => (
        <div key={tp}><h4>{tp}</h4><div className="pchips">{asks.filter(q => (q.topic || 'More') === tp).map(q => {
          const w = waiting.has(q.id);
          return <button type="button" key={q.id} disabled={busy || w} title={w ? `Waiting for ${name} to answer` : ''} onClick={() => send(q.id)}>{q.text}{w ? ' ⏳' : ''}</button>;
        })}</div></div>))}</div> : null}

      {cur === 'say' ? <div className="pchips">{says.map(m => <button type="button" key={m.id} disabled={busy} onClick={() => send(m.id)}>{m.text}</button>)}</div> : null}
    </div>
  );
}

/* ---------- date shift (admin switch) ---------- */
/* matched pair where I offered to pay both: one online payment covers my balance and my partner's */
function PayBoth({ refNo, onDone }) {
  const ui = useUI();
  const [o, setO] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { let on = true; payOptions(refNo).then(x => on && setO(x), () => {}); return () => { on = false; }; }, [refNo]);
  const both = o && o.both;
  if (!both || !both.payerIsMe) return null;
  if (!both.open) return <p className="muted" style={{ margin: '10px 0 0', fontSize: '13px' }}>The last day to pay for {both.partner} ({fmtDate(both.fallback)}) has passed — each of you now pays your own balance.</p>;
  if (!(both.partnerBalance > 0)) return null;
  if (o.paid < o.booking.adv) return <p className="muted" style={{ margin: '10px 0 0', fontSize: '13px' }}>Pay your advance first; then you can pay both balances together.</p>;
  const go = async () => {
    setBusy(true); setErr('');
    try { const r = await payOnline(ui, { ref: refNo, purpose: 'both' }); if (r.ok) { ui.toast('Both balances paid — thank you!'); onDone(); } else if (!r.cancelled) setErr(r.error || 'Payment failed.'); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div style={{ marginTop: '10px' }}>
      <button type="button" className="btn btn-o btn-sm" disabled={busy} onClick={go}>{I.wallet} {busy ? 'Opening…' : `Pay both balances ${inr(o.balance + both.partnerBalance)}`}</button>
      <p className="muted" style={{ margin: '6px 0 0', fontSize: '13px' }}>Yours {inr(o.balance)} + {both.partner}’s {inr(both.partnerBalance)}. Open until {fmtDate(both.fallback)}; after that each of you pays your own.</p>
      {err ? <p className="err" role="alert">{err}</p> : null}
    </div>
  );
}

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
            {b.balance <= 0 ? <p className="tp-ok" style={{ marginTop: '10px' }}>{I.tick} Your trip is fully paid.</p> : m.payer ? <p className="tp-warn" style={{ marginTop: '10px' }}>{m.payer === 'me' ? `You offered to pay both balances (yours ${inr(b.balance)} + ${m.person.firstName}'s).` : `${m.person.firstName} offered to pay your balance (${inr(b.balance)}). If it is not paid in time we will tell you, and you can pay it yourself.`}</p> : null}
            {m.payer === 'me' && b.balance > 0 ? <PayBoth refNo={b.ref} onDone={load} /> : null}
            {b.balance > 0 ? <Link className="btn btn-ghost btn-sm" style={{ marginTop: '10px' }} href={PATHS.pay(b.ref)}>{I.wallet} Pay only my balance {inr(b.balance)}</Link> : null}</div>
            <Person m={m.person}>{reportBtn(ui, m.person, { match: m.id }, d.reportReasons, load)}</Person></div>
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
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act(() => partnerApi.respond(r.id, 'decline'), 'Request declined')}>Decline</button>{reportBtn(ui, r.person, { pool: r.pool }, d.reportReasons, load)}</Person>
            ))}</div></section> : null}
            <section><div className="tp-h-row"><h2 className="tp-h">Travellers on {fmtDate(b.date)} <span className="num">{d.members.length}</span></h2>{d.members.some(m => m.compatible) ? <label className="chk" style={{ margin: 0 }}><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> Only those who match my preferences</label> : null}</div>
              {members.length ? <div className="grid g3">{members.map(m => (
                <Person key={m.pool} m={m}>{m.request ? (m.request.dir === 'sent'
                  ? <><span className="muted" style={{ fontSize: '13px' }}>Request sent — waiting</span><button type="button" className="link-arrow" style={linkBtn} disabled={busy} onClick={() => act(() => partnerApi.withdraw(m.request.id), 'Request withdrawn')}>Withdraw</button></>
                  : <span className="muted" style={{ fontSize: '13px' }}>Sent you a request — see above</span>)
                  : <button type="button" className="btn btn-o btn-sm" disabled={!canAct || busy} onClick={() => ui.openModal(<SendRequest refNo={b.ref} m={m} onDone={load} />, `Send ${m.firstName} a request`, 'Read before you send')}>Send request…</button>}{reportBtn(ui, m, { pool: m.pool }, d.reportReasons, load)}</Person>
              ))}</div> : d.members.length ? <div className="empty">Nobody matches your preferences yet — untick the filter to see everyone.</div> : <Alone d={d} />}</section>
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
