'use client';
/* "Upcoming departures" box on a package page: its fixed group dates with live seats left, price from, Trip Partner,
   and a Book button that opens the booking steps with that departure chosen (/book/<id>/?d=<departure>).
   deps: this package's DEPS from the site model (first render). */
import Link from 'next/link';
import { inr, wkday } from '@/lib/format';
import { PATHS } from '@/lib/routes';
import { useLiveDepartures, depRange, depFrom, depChip, depBookable } from '@/lib/booking/departures';
import { usePartnerCounts } from '@/lib/client/partner';
import PartnerCount from '@/components/partner/PartnerCount';
import WaitlistButton from './Waitlist';

export default function PkgDepartures({ pkg, deps }) {
  const { list, live } = useLiveDepartures(pkg, deps);
  const pc = usePartnerCounts(pkg);
  if (!list.length) return null;
  return (
    <div className="box" id="deps"><h2>Upcoming departures</h2>
      <p className="muted" style={{ margin: '-4px 0 14px', fontSize: '14px' }}>Fixed group dates — choose one to book. Seats left are updated live.</p>
      <div className="dep-wrap"><table className="dep" style={{ minWidth: '560px' }}><thead><tr><th>Dates</th><th>Seats</th><th>Price from</th><th></th></tr></thead>
        <tbody>{list.map(d => {
          const [t, cls] = depChip(d, live), ok = depBookable(d, live), fp = depFrom(d);
          return (
            <tr key={d.id}><td><b>{depRange(d)}</b><small className="muted" style={{ display: 'block' }}>{wkday(d.date)} departure</small>{d.partner ? <PartnerCount dep={d.id} o={pc.counts[d.id]} teaser={pc.teaser} onChange={pc.reload} style={{ display: 'block', marginTop: '4px' }} /> : null}</td>
              <td><span className={cls ? `stat ${cls}` : 'stat'}>{t}</span>{live && d.seats && ok ? <small className="muted" style={{ display: 'block', marginTop: '4px' }}>{d.left} of {d.seats} seats left</small> : null}</td>
              <td className="num">{fp ? <><b>{inr(fp)}</b><small className="muted" style={{ display: 'block' }}>per person</small></> : '—'}</td>
              <td>{ok ? <Link className="btn btn-o btn-sm" href={`${PATHS.book(pkg)}?d=${encodeURIComponent(d.id)}`}>Book</Link> : <WaitlistButton dep={d} live={live} />}</td></tr>
          );
        })}</tbody></table></div>
    </div>
  );
}
