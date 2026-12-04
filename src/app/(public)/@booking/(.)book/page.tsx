import { BookingDialogFrame } from '@/components/public/booking-dialog-frame';
import BookingPage from '../../book/booking-page';

export default function BookingOverlay({ searchParams }: { searchParams: Parameters<typeof BookingPage>[0]['searchParams'] }) {
  return (
    <BookingDialogFrame>
      <BookingPage searchParams={searchParams} overlay />
    </BookingDialogFrame>
  );
}
