import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import { CustomerBooking } from '@/components/public/customer-booking';
const metadata={title:'Manage your booking',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export function generateMetadata() { return localizedMetadata(metadata); }
export default function Page(){return <main id="main-content" className="p-page"><CustomerBooking /></main>;}
