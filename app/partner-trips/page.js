/* Partner Trips: upcoming fixed departures where the dashboard turned Trip Partner on (per package, or set on the
   departure). Solo travellers book a seat and find a travel partner on the same departure. */
import Link from 'next/link';
import { getSite } from '@/lib/site';
import { viewMetadata } from '@/lib/seo';
import { VIEW_PATHS } from '@/lib/routes';
import { I, withProps } from '@/components/icons';
import { dname } from '@/lib/format';
import { Gal, bg } from '@/components/editorial/Hero';
import PartnerTrips from '@/components/partner/PartnerTrips';

const big = ico => withProps(ico, { width: '22', height: '22', style: { color: 'var(--blue)', flex: 'none' } });
const PATH = VIEW_PATHS['partner-trips'];
export async function generateMetadata() {
  const S = await getSite();
  return viewMetadata(S, PATH, 'Partner Trips — group departures for solo travellers', 'Fixed-date trips where solo travellers can find a verified travel partner on the same departure. See seats left and book your seat.');
}

export default async function PartnerTripsPage() {
  const S = await getSite();
  const today = new Date().toISOString().slice(0, 10);
  const trips = S.DEPS.filter(d => d.partner && d.open && d.date >= today && S.P(d.pkg) && !S.blocked.has(d.pkg)).map(d => {
    const p = S.P(d.pkg), dt = S.D(p.dest) || {};
    return { ...d, title: p.title, img: p.img, n: p.n, route: p.route, dest: p.dest, destName: dt.name ? dname(dt) : '', type: dt.type === 'intl' ? 'intl' : 'india' };
  }).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <section className="page-hero"><div className="ph-bg" style={bg('group-lake')}></div><div className="wrap"><div><nav className="crumbs"><Link href="/">Home</Link><span>/</span><span>Partner Trips</span></nav><span className="eyebrow">New · Trip Partner</span><h1>Partner Trips</h1><p className="lead">Travelling solo? These fixed-date trips let you find a travel partner going on the same departure — share the journey, a room if you both agree, and the memories.</p></div><Gal imgs={['group-lake', 'th-group', 'himachal-river']} /></div></section>
      <section className="sec"><div className="wrap">
        <div className="grid g3" style={{ marginBottom: '22px' }}>
          <div className="box"><h3 style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>{big(I.cal)} 1. Pick a date</h3><p className="muted" style={{ margin: 0 }}>Choose a departure with seats left. Every date shows live availability.</p></div>
          <div className="box"><h3 style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>{big(I.wallet)} 2. Book your seat</h3><p className="muted" style={{ margin: 0 }}>Pay the advance to confirm your seat on the group trip.</p></div>
          <div className="box"><h3 style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>{big(I.users)} 3. Find your partner</h3><p className="muted" style={{ margin: 0 }}>Mark yourself open for a partner and connect with travellers on the same date.</p></div>
        </div>
        <PartnerTrips trips={trips} />
      </div></section>
    </>
  );
}
