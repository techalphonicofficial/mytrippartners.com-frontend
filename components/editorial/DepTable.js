/* Upcoming fixed group departures table (original depTable / depRows, extra.js).
   Server component: <DepTable S={S} limit={5} /> — used by the departures page and the home page.
   Rows are the bookable departures (S.DEPS: dates, sharing prices, Trip Partner); "Book" opens the booking steps
   with that departure chosen, where seats left are checked live. Packages the dashboard marked as not bookable
   keep the "Reserve seat" enquiry. "Today" is the UTC date at render time, like the original. */
import Link from 'next/link';
import { img, inr, fmtDate, wkday } from '@/lib/format';
import { PATHS } from '@/lib/routes';
import { EnquireButton } from '@/components/ui/LeadForm';

const fromPrice = (d, p) => { const v = Object.values(d.prices || {}).filter(x => x > 0); return v.length ? Math.min(...v) : p.price; };

export function depRows(S, limit) {
  const today = new Date().toISOString().slice(0, 10);
  return S.DEPS.filter(d => d.open && d.date >= today && S.P(d.pkg)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit || 99);
}

export default function DepTable({ S, limit }) {
  return (
    <div className="dep-wrap"><table className="dep"><thead><tr><th>Departs</th><th>Tour</th><th>Duration</th><th>Price</th><th>Status</th><th></th></tr></thead>
      <tbody>{depRows(S, limit).map(d => {
        const p = S.P(d.pkg), id = p.id;
        return (
          <tr key={d.id}><td><div className="dep-date"><b>{fmtDate(d.date).split(' ').slice(0, 2).join(' ')}</b><small>{wkday(d.date)} · {d.date.slice(0, 4)}</small></div></td>
            <td><Link href={PATHS.pkg(id)} className="dep-t"><img src={img(p.img)} alt="" decoding="async" /><span><b>{p.title}</b><small>{p.route}</small></span></Link></td>
            <td className="num">{p.n}N/{p.n + 1}D</td><td className="num"><b>{inr(fromPrice(d, p))}</b><small className="muted" style={{ display: 'block' }}>per person</small></td>
            <td><span className="stat">Open</span>{d.partner ? <small className="muted" style={{ display: 'block', marginTop: '4px' }}>Trip Partner</small> : null}</td>
            <td>{S.blocked.has(id)
              ? <EnquireButton className="btn btn-o btn-sm" subject={`${p.title} — departure ${fmtDate(d.date)}`} CONFIG={S.CONFIG}>Reserve seat</EnquireButton>
              : <Link className="btn btn-o btn-sm" href={`${PATHS.book(id)}?d=${encodeURIComponent(d.id)}`}>Reserve seat</Link>}</td></tr>
        );
      })}</tbody></table></div>
  );
}
