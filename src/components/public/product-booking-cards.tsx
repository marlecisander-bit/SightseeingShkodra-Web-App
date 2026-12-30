import { tourFor } from '@/modules/content/tours';
import { PublicText } from '@/components/public/public-locale';
import {ProductCarousel} from './product-carousel';
import type {HeroFare} from '@/modules/content/hero-fare';
import {ProductCardBooking} from './product-card-booking';
import {Media} from './ui';
import {AvailabilityBadge} from './product-availability-status';
import type {BookableProduct} from '@/modules/booking/products';
import {bookYourDay,type WebsiteContent} from '@/modules/content/website-schema';
import styles from './product-booking-cards.module.css';
/** Reuse the existing selectors, quote hook and checkout; each offer has isolated UI state. */
export function ProductBookingCards({products,preview=false,fares={},embedded=false,activeFirst=false}:{embedded?:boolean;activeFirst?:boolean;overlap?:boolean;fares?:Record<string,HeroFare>;products:(BookableProduct & {omitReservationLabel?:boolean})[];content:WebsiteContent;preview?:boolean}) {
 const visible=products.filter(p=>p.card?.enabled).toSorted((a,b)=>(activeFirst?Number(a.active===false)-Number(b.active===false):0)||(a.displayOrder??a.card?.order??0)-(b.displayOrder??b.card?.order??0));
 if(!visible.length)return null;
 // Desktop cover crops need more source pixels than the visible card width.
 // Target 828px at 1x and 1600px at 2x. Keep phone carousel sizes and lazy loading.
 const offerSizes = visible.length === 1
   ? "(max-width: 599px) calc(100vw - 32px), (max-width: 1023px) 100vw, 800px"
   : "(max-width: 599px) 88vw, (max-width: 1023px) 60vw, 800px";
 return <section id="experiences" className={`${embedded?styles.embedded:"p-section p-container"} ${styles.section}`} aria-label="Book your experience"><h2 className="p-screen-reader-only"><PublicText text={"Book your experience"}/></h2><ProductCarousel titles={visible.map(product=>tourFor(product)?.title ?? product.title)}>{visible.map((product,index)=><article className={styles.card} data-inactive={product.active===false||undefined} key={product.id}>
 {product.active===false&&<AvailabilityBadge product={product}/>}
 {product.card!.image?<Media src={product.card!.image} alt={product.card!.alt} priority={embedded&&index===0} quality={85} sizes={embedded ? offerSizes : "(max-width: 700px) 90vw, 800px"}/>:<div className={styles.placeholder}><PublicText text={"Product photo"}/></div>}
 <ProductCardBooking compactMobile={embedded} omitReservationLabel={product.omitReservationLabel} product={product} fare={fares[product.id]} bookingLabel={product.mode==='selected_departure'?'Book tour':bookYourDay} preview={preview}/>
 </article>)}</ProductCarousel></section>;
}
