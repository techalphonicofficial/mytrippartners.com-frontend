'use client';
/* =====================================================================
   Customer account (OTP login) in the browser.
   The session is an HttpOnly cookie (tp_user) set by the backend; this module only knows who is logged in:
     useMe()            → { ready, customer, testMode }   (ready = the first /me answer arrived)
     requestOtp(id)     → POST /auth/otp     { to, type, resendIn, newUser, test?, code? }
     verifyOtp(id, code, name) → POST /auth/verify, then the account's trips are copied to this device
     logout()           → POST /auth/logout
     syncTrips()        → GET /me/trips merged into the device copy (tp_db), so My Trips, Pay and receipts
                          keep working from the same data on any device the customer logs in on.
   ===================================================================== */
import { useSyncExternalStore } from 'react';
import { get, post } from './api';
import { DB } from './storage';
import { fromServer } from '@/lib/booking/calc';

const EMPTY = { ready: false, customer: null, testMode: false };
let state = EMPTY, loading = null;
const subs = new Set();
const setState = patch => { state = { ...state, ...patch }; subs.forEach(f => f()); };

function load() {
  if (!loading) loading = get('/me').then(r => setState({ ready: true, customer: r.customer || null, testMode: !!r.testMode }), () => setState({ ready: true }));
  return loading;
}
const subscribe = f => { subs.add(f); load(); return () => subs.delete(f); };

export const useMe = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);

export const requestOtp = id => post('/auth/otp', { id });

export async function verifyOtp(id, code, name) {
  const r = await post('/auth/verify', { id, code, name });
  setState({ ready: true, customer: r.customer });
  syncTrips().catch(() => {});
  return r;
}

export async function updateName(name) {
  const r = await post('/me', { name });
  setState({ customer: r.customer });
  return r.customer;
}

export async function logout() {
  try { await post('/auth/logout', {}); } finally { setState({ customer: null }); }
}

/* account bookings + enquiries → device copy (server values win; bookings only on this device are kept) */
let syncing = null;
export function syncTrips() {
  if (syncing) return syncing;
  syncing = get('/me/trips').then(({ bookings = [], leads = [] }) => {
    const d = DB.get();
    const bk = new Map(d.bookings.map(b => [b.ref, b]));
    for (const r of bookings) {
      const s = { ...fromServer(r, r.phone), email: r.email || '', names: r.names || '', at: r.at, partner: r.partner || null, checkin: r.checkin || null, checkinOpen: !!r.checkinOpen, reviewOpen: !!r.reviewOpen, roomSplit: r.roomSplit || null };
      const loc = bk.get(r.ref);
      bk.set(r.ref, loc ? { ...loc, ...s, total: s.total || loc.total, adv: s.adv || loc.adv } : s);
    }
    const ld = new Map(d.leads.map(l => [l.id, l]));
    for (const l of leads) ld.set(l.id, { ...(ld.get(l.id) || {}), ...l });
    const byNewest = (a, b) => String(b.at || '').localeCompare(String(a.at || ''));
    DB.set({ ...d, bookings: [...bk.values()].sort(byNewest), leads: [...ld.values()].sort(byNewest) });
    return { bookings: bookings.length, leads: leads.length };
  }).finally(() => { syncing = null; });
  return syncing;
}
