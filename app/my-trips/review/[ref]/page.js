/* "Rate your trip" for one booking, after the trip has ended (trip review + travel partner rating).
   Logged-in customers only; loaded in the browser from /me/review/<ref>. */
import { notFound } from 'next/navigation';
import { getSite } from '@/lib/site';
import { privateMetadata } from '@/lib/booking/server';
import Review from '@/components/booking/Review';

export const dynamicParams = true;
export async function generateStaticParams() { return []; }
const norm = ref => (/^[A-Za-z0-9]+$/.test(ref) ? ref.toUpperCase() : null);

export async function generateMetadata({ params }) {
  const { ref } = await params; const R = norm(ref); const S = await getSite();
  return R ? privateMetadata(S, `/my-trips/review/${R}/`, 'Rate your trip') : {};
}

export default async function Page({ params }) {
  const { ref } = await params; const R = norm(ref); if (!R) notFound();
  return <Review refNo={R} />;
}
