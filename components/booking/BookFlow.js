'use client';
/* Book Now flow (original system.js bookPage + bkInit/bkDraw/bkRead/bkValidate/bkSummary, the coupon
   apply of improve.js + api.js, and the "pay advance" call-to-action payproof.js adds after confirming).
   Steps: Trip → Travellers → Add-ons → Review & pay. The state survives leaving and coming back to the
   same package during the visit (like the original BK.s). On confirm the booking is saved on the device
   (My Trips) and sent to the dashboard (POST /bookings).
   Packages with open fixed departures are booked on a departure: the customer picks a date (live seats left
   from GET /departures) and a room-sharing type; the server holds the seats and returns the final price.
   Other packages keep the free-date flow (any date, hotel category, children), sent with the offline outbox. */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { I, withProps } from '@/components/icons';
import { img, inr, waLink, fmtDate, cx } from '@/lib/format';
import { PATHS, VIEW_PATHS } from '@/lib/routes';
import { DB, refNo } from '@/lib/client/storage';
import { get, post, send } from '@/lib/client/api';
import { useMounted } from '@/lib/client/hooks';
import { useMe } from '@/lib/client/account';
import { usePartnerCounts, partnerPath } from '@/lib/client/partner';
import PartnerCount from '@/components/partner/PartnerCount';
import { addonList, bkCalc, bkValidate, couponCheck, newBooking, minDeparture, CITIES, HOTELS, HOTEL_LABEL, PAY_METHODS, LIMITS, SHARING, SHARING_LABEL, ROOM_CAP, autoRooms, roomsPeople, roomsLabel } from '@/lib/booking/calc';
import StatusTrack from './StatusTrack';
import WaitlistButton from './Waitlist';

const STEPS = ['Trip', 'Travellers', 'Add-ons', 'Review & pay'];
let saved = null;               /* BK.s — kept for this visit */
const serverCoupons = {};       /* backend answers to POST /coupon, by code */
const SHIELD = withProps(I.shield, { width: '14', height: '14', style: { verticalAlign: '-2px' } });

const range = d => (d.end && d.end !== d.date ? `${fmtDate(d.date)} – ${fmtDate(d.end)}` : fmtDate(d.date));
const fromPrice = d => { const v = Object.values(d.prices || {}).filter(x => x > 0); return v.length ? Math.min(...v) : 0; };
const timeOf = ms => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
/* seats-left line of a departure (live list only; the site model has no seat counts) */
function seatNote(d, live) {
  if (!live) return d.open ? 'Checking seats…' : 'Booking closed';
  if (d.status === 'Sold out') return 'Sold out';
  if (!d.bookable) return d.status === 'Booking closed' ? 'Booking closed' : 'Not open for booking';
  if (!d.seats) return 'Seats available';
  return `${d.left} seat${d.left === 1 ? '' : 's'} left${d.status === 'Filling fast' ? ' · filling fast' : ''}`;
}

function Summary({ p, intl, s, set, dep }) {
  const c = bkCalc(p, intl, s, set, dep);
  return (
    <>
      <h3>Price summary</h3>
      <table className="jb-t"><tbody>
        {c.split ? c.split.map(r => <tr key={r.type}><td>{r.n} {r.type} room{r.n > 1 ? 's' : ''} · {r.people} × {inr(r.pp)}</td><td className="num">{inr(r.pp * r.people)}</td></tr>)
          : <tr><td>{s.ad} adult{s.ad > 1 ? 's' : ''} × {inr(c.pp)}{c.dep ? ` (${SHARING_LABEL[s.sharing].toLowerCase()})` : ''}</td><td className="num">{inr(c.adults)}</td></tr>}
        {!c.dep && s.ch ? <tr><td>{s.ch} child{s.ch > 1 ? 'ren' : ''} (extra bed)</td><td className="num">{inr(c.kids)}</td></tr> : null}
        {!c.dep && s.inf ? <tr><td>{s.inf} infant{s.inf > 1 ? 's' : ''}</td><td className="num">Free</td></tr> : null}
        {c.single ? <tr><td>Single-room supplement</td><td className="num">{inr(c.single)}</td></tr> : null}
        {c.disc ? <tr className="disc"><td>Coupon {s.coupon} (−{s.cpct}%)</td><td className="num">− {inr(c.disc)}</td></tr> : null}
        <tr><td>GST {c.gstPct}%</td><td className="num">{inr(c.gst)}</td></tr>
        <tr className="tot"><td>{c.dep ? 'Total' : 'Estimated total'}</td><td className="num">{inr(c.total)}</td></tr>
        <tr><td><b>Pay now ({c.advancePct}% advance)</b></td><td className="num"><b>{inr(c.adv)}</b></td></tr>
      </tbody></table>
      <p className="muted" style={{ fontSize: '12px' }}>{intl ? 'TCS applies on overseas packages as per income-tax rules and is shown in your final invoice. ' : ''}{c.dep ? 'Fixed group departure: price per person for the room sharing you chose. ' : 'Flights not included. Final price is confirmed by your trip expert before payment.'}</p>
    </>
  );
}

/* a group on a fixed departure may mix room types (e.g. 5 = 1 double + 1 triple); the rooms must add up to the group */
function RoomSplit({ s, dep, upd }) {
  const offered = SHARING.filter(([k]) => (dep.prices || {})[k]);
  const on = !!s.rooms, have = roomsPeople(s.rooms), cap = ROOM_CAP[s.sharing] || 2, rest = s.ad % cap;
  const step = (k, d) => upd({ rooms: { ...s.rooms, [k]: Math.max(0, Math.min(10, (+s.rooms[k] || 0) + d)) } });
  if (offered.length < 2 && !rest) return null;
  return (
    <div className="bk-rooms"><label className="chk"><input type="checkbox" checked={on} onChange={e => upd({ rooms: e.target.checked ? autoRooms(s.ad, s.sharing, dep.prices) : null })} /> Choose the rooms for my group (mix room types)</label>
      {on ? <>{offered.map(([k, t]) => <div className="est-row" key={k}><span>{t}<small className="muted" style={{ display: 'block', fontWeight: '500' }}>{inr(dep.prices[k])} per person · {ROOM_CAP[k]} per room</small></span>
        <div className="step"><button type="button" aria-label={`Fewer ${t} rooms`} onClick={() => step(k, -1)}>−</button><output>{+s.rooms[k] || 0}</output><button type="button" aria-label={`More ${t} rooms`} onClick={() => step(k, 1)}>+</button></div></div>)}
        <p className={cx('bk-rooms-sum', have === s.ad ? 'ok' : 'bad')} aria-live="polite">{have === s.ad ? `${roomsLabel(s.rooms)} — fits your group of ${s.ad}.` : `These rooms hold ${have} traveller${have === 1 ? '' : 's'}; your group is ${s.ad}. ${have < s.ad ? 'Add' : 'Remove'} a room.`}</p></>
        : <p className="muted" style={{ fontSize: '13px', margin: '6px 0 0' }}>All {s.ad} in {SHARING_LABEL[s.sharing].toLowerCase()}{rest && cap > 1 ? `. ${rest === 1 ? 'One traveller shares' : `${rest} travellers share`} a same-gender room with other travellers, assigned by us` : ''}.</p>}
    </div>
  );
}

function Stepper({ k, l, sub, v, onStep }) {
  return (
    <div className="est-row"><span>{l}<small className="muted" style={{ display: 'block', fontWeight: '500' }}>{sub}</small></span>
      <div className="step"><button type="button" aria-label={`Fewer ${l}`} onClick={() => onStep(k, -1)}>−</button><output>{v}</output><button type="button" aria-label={`More ${l}`} onClick={() => onStep(k, 1)}>+</button></div></div>
  );
}

/* p: { id, title, img, n, route, price }; CONFIG: { phone, whatsapp, coupons, payTat }; booking: { advancePct, gstPct, holdMinutes };
   deps: this package's departures from the site model (DEPS) for the first render; help: the help side box */
export default function BookFlow({ p, intl, CONFIG, booking, deps = [], help }) {
  const [s, setS] = useState(() => (saved && saved.pkg === p.id ? saved : newBooking(p.id)));
  const [err, setErr] = useState('');
  const [code, setCode] = useState(s.coupon || '');
  const [cmsg, setCmsg] = useState(() => (s.coupon ? { text: `Applied: ${(CONFIG.coupons[s.coupon] || {}).desc || ''}`, cls: 'ok' } : { text: '', cls: '' }));
  const [tc, setTc] = useState(false);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(deps);
  const [live, setLive] = useState(false);
  const mounted = useMounted();
  const addons = useMemo(() => addonList(intl), [intl]);
  useEffect(() => { if (!done) saved = s; }, [s, done]);
  /* logged-in customer: fill empty contact fields from the account (the booking then shows in their My Trips) */
  const { customer } = useMe();
  const pc = usePartnerCounts(p.id); /* open-for-partner counts per departure (before payment) */
  useEffect(() => {
    if (!customer) return;
    setS(v => ({ ...v, name: v.name || customer.name || '', phone: v.phone || customer.phone || '', email: v.email || customer.email || '' }));
  }, [customer]);

  /* live departures (seats left); ?d=<id> from a departure link preselects it */
  const refresh = () => get('/departures?pkg=' + encodeURIComponent(p.id)).then(r => { const ds = Array.isArray(r) ? r : []; setList(ds); setLive(true); return ds; }).catch(() => null);
  useEffect(() => {
    let off = false;
    refresh().then(ds => {
      if (off || !ds) return;
      const want = new URLSearchParams(location.search).get('d'), d = want && ds.find(x => x.id === want && x.bookable);
      if (d) setS(v => (v.dep ? v : { ...v, dep: d.id, date: d.date, sharing: firstSharing(d), ch: 0, inf: 0 }));
    });
    return () => { off = true; };
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const depMode = list.some(d => (live ? d.bookable : d.open));
  const dep = depMode ? list.find(d => d.id === s.dep) : null;
  const set = booking;

  const upd = patch => setS(v => ({ ...v, ...patch }));
  const field = k => e => upd({ [k]: e.target.value });
  const maxAdults = dep && live && dep.seats ? Math.max(1, Math.min(LIMITS.ad[1], dep.left)) : LIMITS.ad[1];
  const onStep = (k, d) => { if (k === 'ad' && s.partner) return; const lim = LIMITS[k], hi = k === 'ad' ? maxAdults : lim[1]; setErr(''); upd({ [k]: Math.max(lim[0], Math.min(hi, s[k] + d)), ...(k === 'ad' ? { rooms: null } : {}) }); };
  const trimmed = v => ({ ...v, date: v.date.trim(), name: v.name.trim(), phone: v.phone.trim(), email: v.email.trim(), names: v.names.trim(), notes: v.notes.trim() });
  const goStep = dir => {
    const cur = trimmed(s);
    if (dir > 0) {
      const e = bkValidate(cur, depMode) || (depMode && cur.step === 1 && dep && live && dep.seats && cur.ad > dep.left ? `Only ${dep.left} seat${dep.left === 1 ? ' is' : 's are'} left on this departure.` : '')
        || (depMode && cur.step === 1 && cur.rooms && !cur.partner && roomsPeople(cur.rooms) !== cur.ad ? `Your rooms hold ${roomsPeople(cur.rooms)} travellers but the group is ${cur.ad}. Adjust the rooms.` : '');
      if (e) { setS(cur); setErr(e); return; }
    }
    const step = Math.max(0, Math.min(3, cur.step + dir));
    setS({ ...cur, step }); setErr(''); setTc(false);
    if (step === 3) { setCode(cur.coupon || ''); setCmsg(cur.coupon ? { text: `Applied: ${couponDesc(cur.coupon)}`, cls: 'ok' } : { text: '', cls: '' }); }
    scrollTo({ top: 0, behavior: 'smooth' });
  };
  const couponDesc = K => { const sv = serverCoupons[K]; return (sv && sv.ok ? sv.desc || sv.pct + '% off' : (CONFIG.coupons[K] || {}).desc) || ''; };
  const firstSharing = d => (SHARING.find(([k]) => (d.prices || {})[k]) || [''])[0];
  const pickDep = d => {
    setErr('');
    const partner = !!s.partner && !!d.partner && !!(d.prices || {}).double; /* still looking for a partner on the new date? */
    upd({ rooms: null, dep: d.id, date: d.date, partner, sharing: partner ? 'double' : (d.prices || {})[s.sharing] ? s.sharing : firstSharing(d), ch: 0, inf: 0, ad: partner ? 1 : d.seats && live ? Math.min(s.ad, Math.max(1, d.left)) : s.ad });
  };

  const applyCoupon = async () => {
    const K = code.trim().toUpperCase();
    if (K) {
      try { serverCoupons[K] = await post('/coupon', { code: K, date: s.date }); }
      catch (e) { serverCoupons[K] = { ok: false, msg: e.status === 404 ? 'This code is not valid.' : 'Could not check the code right now — please try again.' }; }
    }
    const r = couponCheck(CONFIG.coupons, serverCoupons, code, s.date);
    if (r.ok) { upd({ coupon: K, cpct: r.pct }); setCmsg({ text: `Applied: ${r.desc}`, cls: 'ok' }); }
    else { upd({ coupon: '', cpct: 0 }); setCmsg({ text: r.msg, cls: 'bad' }); }
  };

  const confirm = async () => {
    if (!tc) { setErr('Please accept the terms and cancellation policy.'); return; }
    if (busy) return;
    let cur = s;
    if (cur.coupon && !couponCheck(CONFIG.coupons, serverCoupons, cur.coupon, cur.date).ok) cur = { ...cur, coupon: '', cpct: 0 };
    const c = bkCalc(p, intl, cur, set, dep), ref = refNo();
    const b = { ref, pkg: cur.pkg, date: cur.date, from: cur.from, hotel: dep ? '' : cur.hotel, ad: cur.ad, ch: dep ? 0 : cur.ch, inf: dep ? 0 : cur.inf, name: cur.name, phone: cur.phone, email: cur.email, addons: cur.addons, notes: cur.notes, pay: cur.pay, coupon: cur.coupon, disc: c.disc, total: c.total, adv: c.adv, status: 1, at: new Date().toISOString() };
    const body = { ...b, names: cur.names, pkgTitle: p.title || b.pkg, addons: (b.addons || []).map(String) };
    let txt;
    if (dep) {
      /* the server holds the seats and sets the price: wait for it (no offline outbox — the seats must be confirmed) */
      setBusy(true); setErr('');
      try {
        const rooms = cur.rooms && !cur.partner && cur.ad > 1 && roomsPeople(cur.rooms) === cur.ad ? cur.rooms : null;
        const r = await post('/bookings', { ...body, dep: dep.id, sharing: cur.sharing, partnerWanted: !!(cur.partner && dep.partner), ...(rooms ? { rooms } : {}) });
        Object.assign(b, { ref: r.ref, total: r.total, adv: r.adv, coupon: r.coupon || '', dep: dep.id, sharing: r.sharing || cur.sharing, roomSplit: r.roomSplit || null, end: dep.end || '', holdUntil: r.holdUntil, srv: true });
      } catch (e) {
        setBusy(false);
        setErr(e.status && e.status < 500 ? e.message : 'Could not reach our server — please check your connection and try again.');
        if (e.status === 409 || e.status === 400) refresh();
        return;
      }
      setBusy(false);
      txt = `Hi TripPartner, booking request ${b.ref}\n${p.title}\nDeparture: ${range(dep)} from ${cur.from}\nTravellers: ${cur.ad} · ${SHARING_LABEL[cur.sharing]}\nTotal: ${inr(b.total)} · Advance: ${inr(b.adv)}\nName: ${cur.name} · ${cur.phone}`;
    } else {
      send('/bookings', body);
      txt = `Hi TripPartner, booking request ${ref}\n${p.title}\nDeparture: ${fmtDate(cur.date)} from ${cur.from}\nTravellers: ${cur.ad}A ${cur.ch}C ${cur.inf}I · ${HOTEL_LABEL[cur.hotel]} hotels\nEst. total: ${inr(c.total)} · Advance: ${inr(c.adv)}\nName: ${cur.name} · ${cur.phone}`;
    }
    DB.addBooking(b);
    saved = null; setS(cur); setDone({ ref: b.ref, adv: b.adv, txt, holdUntil: b.holdUntil || null, dep: !!dep, partner: !!(dep && cur.partner && dep.partner) });
  };

  const c = bkCalc(p, intl, s, set, dep);
  const nav = (back, next) => (
    <><p className="err" id="bk-err" aria-live="polite">{err}</p><div className="pl-nav">{back ? <button type="button" className="btn btn-ghost" onClick={() => goStep(-1)}>Back</button> : <span></span>}<button type="button" className="btn btn-o" onClick={() => goStep(1)}>{next} {I.arrow}</button></div></>
  );

  let body;
  if (done) {
    body = (
      <div className="ok"><span className="tick">{I.tick}</span><h2>Booking request received</h2><p>Reference <b className="refno">{done.ref}</b></p>
        {done.dep
          ? <p className="muted">Your seats are held{done.holdUntil ? <> until <b>{timeOf(done.holdUntil)}</b></> : null}. Pay the {inr(done.adv)} advance and upload the payment proof before then to keep them — after that the seats go back on sale.</p>
          : <p className="muted">Your trip expert will confirm hotels and send a secure payment link for the {inr(done.adv)} advance. Nothing has been charged yet.</p>}
        <StatusTrack n={1} />
        {done.partner ? <div className="box" style={{ textAlign: 'left' }}><b>Next: find your travel partner</b><p className="muted" style={{ margin: '6px 0 10px', fontSize: '13.5px' }}>Once your advance is paid, create your partner profile and meet the travellers on this date who are looking for a partner. You choose — a match is final once you both accept.</p><Link className="btn btn-ghost btn-sm" href={partnerPath(done.ref)}>Open Trip Partner {I.arrow}</Link></div> : null}
        <div className="py-cta"><p><b>Want to lock your seats now?</b> Pay the advance by UPI or bank transfer and upload the payment proof — our team verifies it within {CONFIG.payTat}.</p><Link className="btn btn-o" href={PATHS.pay(done.ref)}>{I.wallet} Pay advance &amp; upload proof</Link></div>
        <div className="pl-nav" style={{ justifyContent: 'center' }}><Link className="btn btn-o" href={VIEW_PATHS.account}>View in My Trips</Link><a className="btn btn-wa" href={waLink(CONFIG, done.txt)} target="_blank" rel="noopener">{I.wa} Share on WhatsApp</a></div></div>
    );
  } else if (s.step === 0 && depMode) {
    const offered = dep ? SHARING.filter(([k]) => (dep.prices || {})[k]) : [];
    /* solo traveller looking for a partner: double sharing, one adult; suggest a date with more travellers open */
    const cnt = id => ((pc.counts || {})[id] || {}).open || 0;
    const better = dep && s.partner ? list.filter(x => x.id !== dep.id && x.partner && (live ? x.bookable : x.open) && (x.prices || {}).double && cnt(x.id) > cnt(dep.id)).sort((a, b) => cnt(b.id) - cnt(a.id))[0] : null;
    const partnerBox = dep && dep.partner && (dep.prices || {}).double ? (
      <div style={{ marginTop: '14px' }}><label className="ropt" id="bk-partner"><input type="checkbox" checked={!!s.partner} onChange={e => { setErr(''); upd(e.target.checked ? { partner: true, ad: 1, sharing: 'double' } : { partner: false }); }} />
        <span><b>I am travelling solo — find me a travel partner</b><small>Double sharing with a traveller you choose on this date. After paying the advance you create a profile and send or accept requests. A match is final; contact details are never shared.</small></span></label>
        {better ? <p className="muted" style={{ fontSize: '13px', margin: '8px 2px 0' }}>More travellers are open for a partner on <b>{range(better)}</b> ({cnt(better.id)}). <button type="button" className="link-arrow" style={{ background: 'none', border: 0, padding: 0, fontSize: 'inherit' }} onClick={() => pickDep(better)}>Switch to that date</button></p> : null}</div>
    ) : null;
    body = (
      <><h2>Choose your departure</h2><p className="muted" style={{ margin: '-4px 0 14px' }}>This trip runs on fixed group dates. Seats left are updated live.</p>
        <div className="ropts" id="bk-deps">{list.map(d => {
          const ok = live ? d.bookable : d.open, fp = fromPrice(d);
          return (
            <label className="ropt" key={d.id} style={ok ? undefined : { cursor: 'not-allowed' }}><input type="radio" name="bk-dep" value={d.id} checked={s.dep === d.id} disabled={!ok} onChange={() => pickDep(d)} />
              <span style={ok ? undefined : { opacity: .55 }}><b>{range(d)}</b><small>{seatNote(d, live)}{fp ? ` · from ${inr(fp)}` : ''}</small>{d.partner && ok ? <PartnerCount dep={d.id} o={pc.counts[d.id]} teaser={pc.teaser} onChange={pc.reload} /> : null}</span>
              <WaitlistButton dep={d} live={live} title={p.title} style={{ marginLeft: 'auto', alignSelf: 'center' }} /></label>
          );
        })}</div>
        {partnerBox}
        {dep ? <><p className="pl-l">Room sharing</p><div className="ropts" id="bk-sharing">{offered.filter(([k]) => !s.partner || k === 'double').map(([k, t, x]) => <label className="ropt" key={k}><input type="radio" name="bk-sharing" value={k} checked={s.sharing === k} onChange={() => upd({ sharing: k, rooms: null })} /><span><b>{t} · {inr(dep.prices[k])}</b><small>per person · {x}</small></span></label>)}</div></> : null}
        <div className="form" style={{ marginTop: '14px' }}><label>Departing from<select id="bk-from" value={s.from} onChange={field('from')}>{CITIES.map(x => <option key={x}>{x}</option>)}</select></label></div>{nav(false, 'Continue')}</>
    );
  } else if (s.step === 0) {
    body = (
      <><h2>Trip details</h2><div className="form">
        <div className="row2"><label>Departure date<input type="date" id="bk-date" min={mounted ? minDeparture() : undefined} value={s.date} onChange={field('date')} required /></label><label>Departing from<select id="bk-from" value={s.from} onChange={field('from')}>{CITIES.map(x => <option key={x}>{x}</option>)}</select></label></div>
        <p className="pl-l">Hotel category</p><div className="ropts three">{HOTELS.map(([k, t, x]) => <label className="ropt" key={k}><input type="radio" name="bk-hotel" value={k} checked={s.hotel === k} onChange={() => upd({ hotel: k })} /><span><b>{t}</b><small>{x}</small></span></label>)}</div></div>{nav(false, 'Continue')}</>
    );
  } else if (s.step === 1) {
    body = (
      <><h2>Who&apos;s travelling?</h2>
        {dep
          ? <>{s.partner ? <div className="est-row"><span>Travellers<small className="muted" style={{ display: 'block', fontWeight: '500' }}>Solo, looking for a travel partner (double sharing)</small></span><output className="num"><b>1</b></output></div> : <Stepper k="ad" l="Travellers" sub="Adults 18+, one seat each" v={s.ad} onStep={onStep} />}<p className="muted" style={{ fontSize: '13px' }}>{live && dep.seats ? `${dep.left} seat${dep.left === 1 ? '' : 's'} left on ${fmtDate(dep.date)}. ` : ''}Group departures are for adults. Travelling with children? <Link href={PATHS.pkg(p.id)} style={{ color: 'var(--blue)' }}>Send us an enquiry</Link> for a private trip.</p>{!s.partner && s.ad > 1 ? <RoomSplit s={s} dep={dep} upd={upd} /> : null}</>
          : <><Stepper k="ad" l="Adults" sub="12+ years" v={s.ad} onStep={onStep} /><Stepper k="ch" l="Children" sub="5–11 years, with extra bed" v={s.ch} onStep={onStep} /><Stepper k="inf" l="Infants" sub="Under 5, no extra bed" v={s.inf} onStep={onStep} /></>}
        <div className="form" style={{ marginTop: '14px' }}><label>Lead traveller&apos;s full name (as on ID)<input id="bk-name" value={s.name} onChange={field('name')} autoComplete="name" /></label>
          <div className="row2"><label>Mobile number<input id="bk-phone" value={s.phone} onChange={field('phone')} inputMode="tel" autoComplete="tel" /></label><label>Email<input id="bk-email" type="email" value={s.email} onChange={field('email')} autoComplete="email" /></label></div>
          <label>Other travellers&apos; names (optional)<textarea id="bk-names" placeholder="One name per line — you can add these later" value={s.names} onChange={field('names')}></textarea></label></div>{nav(true, 'Continue')}</>
    );
  } else if (s.step === 2) {
    const toggle = k => { const on = new Set(s.addons); if (on.has(k)) on.delete(k); else on.add(k); upd({ addons: addons.map(a => a[0]).filter(a => on.has(a)) }); }; /* list order, as the original read the ticked boxes */
    body = (
      <><h2>Add-ons</h2><p className="muted" style={{ margin: '-4px 0 14px' }}>Optional. Your trip expert quotes these separately.</p><div className="ropts">{addons.map(([k, t, x]) => <label className="ropt" key={k}><input type="checkbox" checked={s.addons.includes(k)} onChange={() => toggle(k)} /><span><b>{t}</b><small>{x}</small></span></label>)}</div>
        <div className="form" style={{ marginTop: '14px' }}><label>Special requests (optional)<textarea id="bk-notes" placeholder="Anniversary, dietary needs, senior travellers, early check-in…" value={s.notes} onChange={field('notes')}></textarea></label></div>{nav(true, 'Review booking')}</>
    );
  } else {
    const picked = addons.map(a => a[0]).filter(a => s.addons.includes(a));
    body = (
      <><h2>Review &amp; pay</h2>
        <div className="rev"><div><small>Package</small><b>{p.title}</b></div><div><small>Departure</small><b>{dep ? range(dep) : s.date ? fmtDate(s.date) : '—'} from {s.from}</b></div>{dep ? <div><small>Room sharing</small><b>{s.rooms && !s.partner && s.ad > 1 && roomsPeople(s.rooms) === s.ad ? roomsLabel(s.rooms) : SHARING_LABEL[s.sharing]}</b></div> : <div><small>Hotels</small><b>{HOTEL_LABEL[s.hotel]}</b></div>}<div><small>Travellers</small><b>{s.ad} adult{s.ad > 1 ? 's' : ''}{s.ch ? `, ${s.ch} child${s.ch > 1 ? 'ren' : ''}` : ''}{s.inf ? `, ${s.inf} infant${s.inf > 1 ? 's' : ''}` : ''}</b></div><div><small>Lead traveller</small><b>{s.name} · {s.phone}</b></div><div><small>Add-ons</small><b>{picked.length ? picked.map(a => addons.find(x => x[0] === a)[1]).join(', ') : 'None'}</b></div></div>
        <div className="coupon"><label htmlFor="bk-coupon">Have a coupon?</label><div className="cp-row"><input id="bk-coupon" value={code} onChange={e => setCode(e.target.value)} placeholder="e.g. LASTMINUTE" autoCapitalize="characters" /><button type="button" className="btn btn-ghost btn-sm" onClick={applyCoupon}>Apply</button></div><p id="bk-cmsg" className={cx('cmsg', cmsg.cls)} aria-live="polite">{cmsg.text}</p></div>
        <p className="pl-l">Pay {c.advancePct}% advance ({inr(c.adv)}) with</p><div className="ropts three">{PAY_METHODS.map(([k, t, x]) => <label className="ropt" key={k}><input type="radio" name="bk-pay" value={k} checked={s.pay === k} onChange={() => upd({ pay: k })} /><span><b>{t}</b><small>{x}</small></span></label>)}</div>
        <label className="chk" style={{ marginTop: '14px' }}><input type="checkbox" id="bk-tc" checked={tc} onChange={e => setTc(e.target.checked)} /> I accept the <Link href={PATHS.info('terms')} style={{ textDecoration: 'underline' }}>terms</Link> and <Link href={PATHS.info('cancellation')} style={{ textDecoration: 'underline' }}>cancellation policy</Link></label>
        <p className="err" id="bk-err" aria-live="polite">{err}</p><div className="pl-nav"><button type="button" className="btn btn-ghost" onClick={() => goStep(-1)}>Back</button><button type="button" className="btn btn-o" id="bk-pay" onClick={confirm} disabled={busy}>{busy ? 'Holding your seats…' : <>Confirm &amp; pay {inr(c.adv)}</>}</button></div>
        <p className="muted" style={{ fontSize: '12px', marginTop: '10px' }}>{SHIELD} {dep ? `Secure payment. Your seats are held for ${set && set.holdMinutes ? set.holdMinutes : 60} minutes after you confirm — pay the advance in that time to keep them.` : 'Secure payment. Your trip expert confirms hotel availability before your advance is charged.'}</p></>
    );
  }

  return (
    <>
      <section className="bk-top"><div className="wrap"><nav className="crumbs dark"><Link href="/">Home</Link><span>/</span><Link href={PATHS.pkg(p.id)}>{p.title}</Link><span>/</span><span>Book</span></nav>
        <div className="bk-head"><img src={img(p.img)} alt="" decoding="async" /><div><h1>{p.title}</h1><p className="muted">{p.n}N/{p.n + 1}D · {p.route}</p></div></div>
        <ol className="bk-steps" id="bk-steps">{STEPS.map((t, i) => <li key={t} className={done ? (i === 3 ? 'on done' : 'done') : (cx(i === s.step && 'on', i < s.step && 'done') || undefined)}><span>{i + 1}</span>{t}</li>)}</ol></div></section>
      <section className="sec-tight"><div className="wrap layout"><div className="box" id="bk-body">{body}</div><aside className="side"><div className="box" id="bk-sum"><Summary p={p} intl={intl} s={s} set={set} dep={dep} /></div>{help}</aside></div></section>
    </>
  );
}
