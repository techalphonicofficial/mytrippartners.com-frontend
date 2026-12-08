/* Self check-in for one booking (fully paid): travellers' details + emergency contact.
   Logged-in customers only; loaded in the browser from /me/checkin/<ref>. */
import { notFound } from 'next/navigation';
import { getSite } from '@/lib/site';
import { privateMetadata } from '@/lib/booking/server';
import Checkin from '@/components/booking/Checkin';

export const dynamicParams = true;
export async function generateStaticParams() { return []; }
const norm = ref => (/^[A-Za-z0-9]+$/.test(ref) ? ref.toUpperCase() : null);

export async function generateMetadata({ params }) {
  const { ref } = await params; const R = norm(ref); const S = await getSite();
  return R ? privateMetadata(S, `/my-trips/checkin/${R}/`, 'Check in for your trip') : {};
}

export default async function Page({ params }) {
  const { ref } = await params; const R = norm(ref); if (!R) notFound();
  return <Checkin refNo={R} />;
}
