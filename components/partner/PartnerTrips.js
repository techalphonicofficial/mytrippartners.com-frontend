'use client';
/* Partner Trips list (/partner-trips/): upcoming fixed departures where Trip Partner is on. First render from the
   site model (trips: departures joined with their package), then live seats from GET /api/public/departures.
   Filters: India / International, destination, month; sort by date, price or seats left.
   Each card shows the real count of travellers open for a partner on that date (Notify me when nobody is yet). */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { I, withProps } from '@/components/icons';
import { img, inr, wkday } from '@/lib/format';
import { PATHS } from '@/lib/routes';
import { useLiveDepartures, depRange, depFrom, depChip, depBookable } from '@/lib/booking/departures';
import WaitlistButton from '@/components/booking/Waitlist';
import { usePartnerCounts } from '@/lib/client/partner';
import PartnerCount from './PartnerCount';

const sm = ico => withProps(ico, { width: '15', height: '15', style: { verticalAlign: '-2px', flex: 'none' } });
const CAL = sm(I.cal);
const monthKey = d => d.slice(0, 7);
const monthName = k => new Date(k + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const SORTS = [['date', 'Soonest first'], ['price', 'Price: low to high'], ['seats', 'Most seats left']];
const TYPES = [['all', 'All trips'], ['india', 'India'], ['intl', 'International']];

/* trips: [{ id, pkg, date, end, prices, partner, open, title, img, n, route, dest, destName, type }] */
export default function PartnerTrips({ trips }) {
  const { list, live } = useLiveDepartures('', trips);
  const pc = usePartnerCounts('');
  const [type, setType] = useState('all'), [dest, setDest] = useState(''), [month, setMonth] = useState(''), [sort, setSort] = useState('date');
  const info = useMemo(() => new Map(trips.map(t => [t.pkg, t])), [trips]);
  /* live rows keep only Trip Partner departures of packages known to this page, with the package details */
  const rows = useMemo(() => list.filter(d => d.partner && info.has(d.pkg)).map(d => ({ ...info.get(d.pkg), ...d })), [list, info]);
  const dests = useMemo(() => [...new Map(rows.filter(r => type === 'all' || r.type === type).map(r => [r.dest, r.destName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows, type]);
  const months = useMemo(() => [...new Set(rows.map(r => monthKey(r.date)))].sort(), [rows]);
  const shown = rows.filter(r => (type === 'all' || r.type === type) && (!dest || r.dest === dest) && (!month || monthKey(r.date) === month))
    .sort((a, b) => (sort === 'price' ? (depFrom(a) || 1e9) - (depFrom(b) || 1e9) : sort === 'seats' && live ? (b.seats ? b.left : 999) - (a.seats ? a.left : 999) : 0) || a.date.localeCompare(b.date));
  const pickType = k => { setType(k); setDest(''); };

  return (
    <>
      <div className="filters" id="pt-filters">
        <div className="pill-tabs" role="tablist">{TYPES.map(([k, l]) => <button key={k} role="tab" aria-selected={type === k ? 'true' : 'false'} onClick={() => pickType(k)}>{l}</button>)}</div>
        <select aria-label="Destination" value={dest} onChange={e => setDest(e.target.value)}><option value="">All destinations</option>{dests.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        <select aria-label="Month" value={month} onChange={e => setMonth(e.target.value)}><option value="">Any month</option>{months.map(k => <option key={k} value={k}>{monthName(k)}</option>)}</select>
        <select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <span className="count num">{`${shown.length} departure${shown.length === 1 ? '' : 's'}`}</span>
      </div>
      {shown.length ? (
        <div className="grid g3" id="pt-list">{shown.map(r => {
          const [chip, cls] = depChip(r, live), ok = depBookable(r, live), fp = depFrom(r), href = PATHS.pkg(r.pkg);
          return (
            <article className="pkg" key={r.id}><div className="p-img"><Link href={href} aria-label={r.title}><img loading="lazy" decoding="async" src={img(r.img)} alt={r.title} /></Link><span className="badge">{r.n}N/{r.n + 1}D</span></div>
              <div className="p-body"><div className="tags"><span>{r.destName}</span><span className={cls ? `stat ${cls}` : 'stat'}>{chip}</span></div>
                <h3><Link href={href}>{r.title}</Link></h3>
                <div className="route-t">{CAL} {depRange(r)} · {wkday(r.date)}</div>
                <p className="muted" style={{ fontSize: '13px', margin: '8px 0 0' }}>{live && r.seats && ok ? <><b className="num">{r.left}</b> of {r.seats} seats left</> : null}</p>
                <PartnerCount dep={r.id} o={pc.counts[r.id]} teaser={pc.teaser} onChange={pc.reload} style={{ display: 'block', marginTop: '4px', fontSize: '13px' }} />
                <div className="p-foot"><div><small>From</small><span className="price">{fp ? inr(fp) : '—'}</span><small>per person</small></div>
                  {ok ? <Link className="btn btn-o btn-sm" href={`${PATHS.book(r.pkg)}?d=${encodeURIComponent(r.id)}`}>Book seat</Link> : live && r.status === 'Sold out' ? <WaitlistButton dep={r} live={live} title={r.title} /> : <Link className="link-arrow" href={href}>VIEW {I.arrow}</Link>}</div></div></article>
          );
        })}</div>
      ) : <div className="empty">{rows.length ? 'No partner trips match these filters.' : 'No partner trips are open right now. New dates are added every week — check back soon.'}</div>}
    </>
  );
}
