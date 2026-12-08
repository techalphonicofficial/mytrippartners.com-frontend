'use client';
/* "Login / Create account" modal: one-time code (OTP) to a mobile number or email.
   1. mobile / email → POST /auth/otp     2. 6-digit code → POST /auth/verify (sets the session cookie)
   3. first login without a name → ask the name (optional)        4. done → My Trips
   In test mode (server PAYMENT_MODE=test) nothing is sent: the code is shown in the modal and in the
   dashboard's Notifications outbox. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useUI } from '@/components/providers/UIProvider';
import { I } from '@/components/icons';
import { VIEW_PATHS } from '@/lib/routes';
import { requestOtp, verifyOtp, updateName } from '@/lib/client/account';

function LoginForm({ next }) {
  const ui = useUI();
  const [step, setStep] = useState('id'), [id, setId] = useState(''), [code, setCode] = useState(''), [name, setName] = useState('');
  const [info, setInfo] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [wait, setWait] = useState(0), [who, setWho] = useState(null);
  const codeRef = useRef(null), nameRef = useRef(null);

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => { if (step === 'code' && codeRef.current) codeRef.current.focus(); if (step === 'name' && nameRef.current) nameRef.current.focus(); }, [step]);

  const send = async e => {
    if (e) e.preventDefault();
    const v = id.trim(); if (!v) return setErr('Please enter your mobile number or email.');
    setBusy(true); setErr('');
    try { const r = await requestOtp(v); setInfo(r); setWait(r.resendIn || 30); setCode(''); setStep('code'); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  const verify = async e => {
    e.preventDefault();
    const k = code.replace(/\D/g, ''); if (k.length !== 6) return setErr('Enter the 6-digit code.');
    setBusy(true); setErr('');
    try { const r = await verifyOtp(id.trim(), k); setWho(r.customer); setStep(r.customer.name ? 'done' : 'name'); }
    catch (x) { setErr(x.message); if (/expired|new code/i.test(x.message)) setCode(''); }
    finally { setBusy(false); }
  };
  const saveName = async e => {
    e.preventDefault();
    if (!name.trim()) return setStep('done');
    setBusy(true); setErr('');
    try { setWho(await updateName(name.trim())); setStep('done'); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  if (step === 'done') return (
    <div className="ok"><span className="tick">{I.tick}</span><h3>{who && who.name ? `Welcome, ${who.name.split(' ')[0]}!` : 'You are logged in'}</h3>
      <p className="muted">Your bookings, payments and enquiries made with {who && who.phone ? 'this mobile number' : 'this email'} now show in My Trips — on any device you log in on.</p>
      <Link className="btn btn-o" href={next || VIEW_PATHS.account} onClick={ui.closeModal}>{next ? 'Continue' : 'Go to My Trips'}</Link></div>
  );
  if (step === 'name') return (
    <form className="form" noValidate onSubmit={saveName}>
      <p className="muted" style={{ margin: 0 }}>You are logged in. What should we call you?</p>
      <label>Your name<input ref={nameRef} value={name} onChange={e => setName(e.target.value)} maxLength={80} autoComplete="name" placeholder="Full name" /></label>
      <p className="err" aria-live="polite">{err}</p>
      <button className="btn btn-o" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn btn-ghost" onClick={() => setStep('done')}>Skip</button>
    </form>
  );
  if (step === 'code') return (
    <form className="form" noValidate onSubmit={verify}>
      <p className="muted" style={{ margin: 0 }}>We sent a 6-digit code to <b>{info.to}</b>{info.type === 'phone' ? ' by SMS / WhatsApp' : ' by email'}. It is valid for 5 minutes.</p>
      {info.test ? <p className="otp-test"><b>TEST MODE</b> — nothing was sent. Your code is <b className="num">{info.code}</b> (also in the dashboard → Notifications).</p> : null}
      <label>Login code<input ref={codeRef} className="otp-in num" value={code} onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" aria-describedby="otp-err" /></label>
      <p className="err" id="otp-err" aria-live="polite">{err}</p>
      <button className="btn btn-o" disabled={busy}>{busy ? 'Checking…' : 'Verify & continue'}</button>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '13px' }}>
        <button type="button" className="link-arrow" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => { setStep('id'); setErr(''); }}>Change number / email</button>
        <button type="button" className="link-arrow" style={{ background: 'none', border: 0, padding: 0, opacity: wait > 0 ? 0.55 : 1 }} disabled={wait > 0 || busy} onClick={() => send()}>{wait > 0 ? `Resend in ${wait}s` : 'Resend code'}</button>
      </div>
    </form>
  );
  return (
    <form className="form" id="loginf" noValidate onSubmit={send}>
      <label>Mobile number or email<input id="login-id" name="login-id" value={id} onChange={e => { setId(e.target.value); setErr(''); }} required autoComplete="username" placeholder="10-digit mobile or email" /></label>
      <p className="err" aria-live="polite">{err}</p>
      <button className="btn btn-o" disabled={busy}>{busy ? 'Sending code…' : 'Continue with OTP'}</button>
      <p className="muted" style={{ fontSize: '13px', textAlign: 'center', margin: 0 }}>New here? Continuing creates your TripPartner account. Use the mobile number or email you booked with to see your trips.</p>
    </form>
  );
}

export default function LoginFeature() {
  const ui = useUI();
  useEffect(() => ui.register('login', next => ui.openModal(<LoginForm next={typeof next === 'string' ? next : ''} />, 'Login or Create Account', 'Track bookings, payments and Trip Partner on any device')), [ui]);
  return null;
}
