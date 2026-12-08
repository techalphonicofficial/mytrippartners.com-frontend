'use client';
/* Open-for-partner line of one departure (booking steps, package page, Partner Trips cards):
   real counts (gender split and ages only from 3 travellers), "N match your preferences" when logged in,
   and "Notify me" on a date nobody is open for yet (login first). */
import { useState } from 'react';
import { useUI } from '@/components/providers/UIProvider';
import { useMe } from '@/lib/client/account';
import { partnerLine, compatibleLine, watchDeparture } from '@/lib/client/partner';

/* o: counts[depId]; teaser: counts are shown at all; onChange: reload counts after Notify me */
export default function PartnerCount({ dep, o, teaser, onChange, style }) {
  const ui = useUI(), { customer } = useMe(), [busy, setBusy] = useState(false), [on, setOn] = useState(null);
  if (!teaser) return <small style={{ color: 'var(--blue)', fontWeight: 600, ...style }}>Trip Partner available</small>;
  if (!o) return <small style={{ color: 'var(--blue)', fontWeight: 600, ...style }}>Trip Partner available</small>;
  const watching = on == null ? !!o.watching : on;
  const notify = async e => {
    e.preventDefault(); e.stopPropagation();
    if (!customer) { ui.toast('Log in first — we will message you on this number / email'); ui.open('login'); return; }
    setBusy(true);
    try { await watchDeparture(dep, !watching); setOn(!watching); ui.toast(!watching ? 'We will tell you when someone opens for a partner on this date' : 'Notification turned off'); if (onChange) onChange(); }
    catch (x) { ui.toast(x.message); } finally { setBusy(false); }
  };
  if (!o.open) return (
    <small style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', color: 'var(--muted)', ...style }}>Trip Partner · nobody open for a partner yet
      <button type="button" className="link-arrow" style={{ background: 'none', border: 0, padding: 0, fontSize: 'inherit', fontWeight: 700 }} disabled={busy} onClick={notify}>{watching ? '✓ We will notify you' : 'Notify me'}</button></small>
  );
  const c = compatibleLine(o);
  return <small style={{ color: 'var(--blue)', fontWeight: 600, ...style }}>{partnerLine(o)}{c ? <> · <span style={{ color: 'var(--green)' }}>{c}</span></> : null}</small>;
}
