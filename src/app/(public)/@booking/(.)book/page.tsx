import BookingPage from '../../book/booking-page';

export default function BookingOverlay({ searchParams }: { searchParams: Parameters<typeof BookingPage>[0]['searchParams'] }) {
  return <BookingPage searchParams={searchParams} overlay />;
}
