'use client';
/* Fixed departures in the browser: the site model's DEPS (dates, prices, Trip Partner — no seat counts) for the
   first render, then GET /api/public/departures for live seats left. Never cached: seats change with every booking. */
import { useEffect, useState } from 'react';
import { get } from '@/lib/client/api';
import { fmtDate } from '@/lib/format';

export const depRange = d => (d.end && d.end !== d.date ? `${fmtDate(d.date)} – ${fmtDate(d.end)}` : fmtDate(d.date));
export const depFrom = d => { const v = Object.values(d.prices || {}).filter(x => x > 0); return v.length ? Math.min(...v) : 0; };
export const depBookable = (d, live) => (live ? d.bookable : d.open);

/* status chip of a departure: [text, extra class] (live list only; before it loads, open ones read "Open") */
export function depChip(d, live) {
  if (!live) return d.open ? ['Open', ''] : ['Booking closed', 'off'];
  if (d.status === 'Sold out') return ['Sold out', 'off'];
  if (!d.bookable) return [d.status === 'Booking closed' ? 'Booking closed' : 'Closed', 'off'];
  if (d.seats && d.left <= 5) return [`Only ${d.left} left`, 'warn'];
  return [d.status === 'Filling fast' ? 'Filling fast' : 'Open', d.status === 'Filling fast' ? 'warn' : ''];
}

/* pkg: one package's departures, or '' for every package */
export function useLiveDepartures(pkg, initial) {
  const [list, setList] = useState(initial || []);
  const [live, setLive] = useState(false);
  useEffect(() => {
    let off = false;
    get('/departures' + (pkg ? '?pkg=' + encodeURIComponent(pkg) : '')).then(r => { if (!off && Array.isArray(r)) { setList(r); setLive(true); } }).catch(() => {});
    return () => { off = true; };
  }, [pkg]);
  return { list, live };
}
