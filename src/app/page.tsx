import { getOfferFeed } from '@/lib/movacar';
import App from '@/components/App';

// ISR: served as a static page, re-fetched from Movacar in the background
// at most every 10 minutes.
export const revalidate = 600;

export default async function Page() {
  const feed = await getOfferFeed();
  return <App feed={feed} />;
}
