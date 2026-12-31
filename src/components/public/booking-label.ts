import type { BookableProduct } from '@/modules/booking/products';
import { bookYourDay } from '@/modules/content/website-schema';

export function bookingLabel(product?: Pick<BookableProduct, 'mode'> | null) {
  return product?.mode === 'selected_departure' ? 'Book tour' : bookYourDay;
}
