'use client';
/* =====================================================================
   Trip Partner in the browser.
     usePartnerCounts(pkg)  → { teaser, counts: { depId: { open, women?, men?, ageMin?, ageMax?, compatible?, watching? } }, reload }
                              (real numbers only; gender split and ages from 3 travellers; compatible when logged in)
     partnerLine(o)         → "3 open for a partner · 1 woman, 2 men · age 24–31"
     watchDeparture(dep,on) → "Notify me" when someone opens for a partner on that date (login needed)
     api                    → the "Find your partner" page calls (/me/partner/…)
   ===================================================================== */
import { useCallback, useEffect, useState } from 'react';
import { get, post } from './api';
import { useMe } from './account';

const EMPTY = { teaser: false, counts: {} };

export function usePartnerCounts(pkg) {
  const { ready, customer } = useMe();
  const [v, setV] = useState(EMPTY);
  const reload = useCallback(() => get(`/partner-counts?pkg=${encodeURIComponent(pkg || '')}`).then(setV, () => {}), [pkg]);
  /* again when the visitor logs in or out (compatible counts, own entry not counted) */
  useEffect(() => { if (ready) reload(); }, [ready, customer, reload]);
  return { ...v, reload };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function partnerLine(o) {
  if (!o || !o.open) return '';
  const bits = [`${plural(o.open, 'traveller', 'travellers')} open for a partner`];
  if (o.women != null) bits.push([o.women ? plural(o.women, 'woman', 'women') : '', o.men ? plural(o.men, 'man', 'men') : ''].filter(Boolean).join(', '));
  if (o.ageMin) bits.push(o.ageMin === o.ageMax ? `age ${o.ageMin}` : `age ${o.ageMin}–${o.ageMax}`);
  return bits.filter(Boolean).join(' · ');
}
export const compatibleLine = o => (o && o.compatible != null && o.open ? `${o.compatible} match${o.compatible === 1 ? 'es' : ''} your preferences` : '');

export const watchDeparture = (dep, on = true) => post('/me/partner/watch', { dep, on });

const enc = encodeURIComponent;
export const partnerApi = {
  overview: ref => get(`/me/partner/${enc(ref)}`),
  saveProfile: body => post('/me/partner/profile', body),
  join: ref => post(`/me/partner/${enc(ref)}/join`, {}),
  leave: ref => post(`/me/partner/${enc(ref)}/leave`, {}),
  quote: (ref, pool) => get(`/me/partner/${enc(ref)}/quote/${enc(pool)}`),
  request: (ref, to, payMode) => post(`/me/partner/${enc(ref)}/request`, { to, payMode, confirm: true }),
  respond: (id, action) => post(`/me/partner/requests/${enc(id)}/respond`, { action, confirm: true }),
  withdraw: id => post(`/me/partner/requests/${enc(id)}/withdraw`, {}),
  chat: (match, after) => get(`/me/partner/chat/${enc(match)}?after=${after || 0}`),
  say: (match, msg) => post(`/me/partner/chat/${enc(match)}`, { msg }),
  shift: (ref, dep) => post(`/me/partner/${enc(ref)}/shift`, { dep, confirm: true }),
  report: body => post('/me/partner/report', body),
};
export const partnerPath = ref => `/my-trips/partner/${enc(ref)}/`;
