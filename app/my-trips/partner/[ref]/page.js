/* Trip Partner for one booking: profile, partner pool of the departure, requests, match and predefined chat.
   Logged-in customers only; everything is loaded in the browser from /me/partner/<ref>. */
import { notFound } from 'next/navigation';
import { getSite } from '@/lib/site';
import { privateMetadata } from '@/lib/booking/server';
import FindPartner from '@/components/partner/FindPartner';

export const dynamicParams = true;
export async function generateStaticParams() { return []; }
const norm = ref => (/^[A-Za-z0-9]+$/.test(ref) ? ref.toUpperCase() : null);

export async function generateMetadata({ params }) {
  const { ref } = await params; const R = norm(ref); const S = await getSite();
  return R ? privateMetadata(S, `/my-trips/partner/${R}/`, 'Find your travel partner') : {};
}

export default async function Page({ params }) {
  const { ref } = await params; const R = norm(ref); if (!R) notFound();
  return <FindPartner refNo={R} />;
}
