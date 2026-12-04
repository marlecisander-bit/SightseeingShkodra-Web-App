import type {BookableProduct} from '@/modules/booking/products';
import {availabilityPresentation} from '@/modules/booking/product-availability';

export function pausedDailyTicket(product:BookableProduct) {
 if(product.active!==false || (product.mode!=='whole_day'&&!/\bdaily ticket\b/i.test(product.title)))return null;
 const status=availabilityPresentation({...product,mode:'whole_day'});
 if(status.state!=='seasonal_break')return null;
 return {
  validity:'Pass valid on the selected operating day, during operating hours.',
  returnLabel:status.reopening?.replace(/^Expected to reopen (?:in|on) /,'Returns ')??status.label,
 };
}
