import BookingPage from './booking-page';

export { generateMetadata } from './booking-page';
export default function Book({searchParams}: Pick<Parameters<typeof BookingPage>[0], "searchParams">) {
  return BookingPage({searchParams});
}
