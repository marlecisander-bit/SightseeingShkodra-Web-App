import { tourFor } from '@/modules/content/tours';
import { PublicLink, PublicText } from "./public-locale";
import {availabilityPresentation} from '@/modules/booking/product-availability';
import {AvailabilityDetails} from './product-availability-status';
import {ProductAmenities} from './product-amenities';
import {ProductBookingLink} from './product-booking-link';
import {reservationLabel} from '@/modules/booking/products';
import type {BookableProduct} from '@/modules/booking/products';
import {productFeatureBadges} from '@/modules/booking/product-features';
import type {HeroFare} from '@/modules/content/hero-fare';
import {AmenityIcon} from '@/components/ui/amenity-icon';
import {pausedDailyTicket} from './seasonal-booking-copy';
import {bookingMoney} from './booking-presentation';
import {tourCardFacts} from './tour-card-facts';
import styles from './product-booking-cards.module.css';
/** A concise offer. Live selection and checkout continue on the dedicated booking page. */
export function ProductCardBooking({product,fare,bookingLabel,preview=false,compactMobile=false,omitReservationLabel=false}:{product:BookableProduct;fare?:HeroFare;bookingLabel:string;preview?:boolean;compactMobile?:boolean;omitReservationLabel?:boolean}){
 const tour = !preview && product.card?.enabled ? tourFor(product) : undefined;
 const seasonal=pausedDailyTicket(product);
 const duration=seasonal?.validity??reservationLabel(product);
 const savedDescription=seasonal && tour ? tour.summary : product.card?.description || tour?.summary;
 const inheritedPanoramaDuration=/\b(?:two|2)[ -]?hours?\b|\b120[ -]?minutes?\b/i;
 const description=seasonal&&savedDescription&&inheritedPanoramaDuration.test(savedDescription)?undefined:savedDescription;
 const price=product.adultPrice===undefined?fare?.amount:product.adultPrice;
 const validPrice=typeof price==='number'&&Number.isSafeInteger(price)&&price>=0;
 const features=productFeatureBadges(product.card).filter(feature =>
   feature.key !== 'audio_guide' || !product.card?.features?.includes('multilingual_audio_guide'));
 const normalize=(value:string)=>value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const status=availabilityPresentation(product);
 const note=seasonal?.returnLabel??(product.active===false?(status.reopening?.replace(/^Expected to reopen (?:in|on) /,'Reopens ')||status.label):(product.mode==='whole_day'?'Choose your date':'Choose your departure'));
 const quickFacts=compactMobile?tourCardFacts({
  mode:seasonal?'whole_day':product.mode,minutes:product.minutes,description,
  returnLabel:product.active===false&&status.reopening?note:undefined,
 }):[];
 const repeatsTitle=!!description&&normalize(product.title).includes(normalize(description));
 return <div className={styles.body}>
 <h3>{tour ? <PublicLink href={tour.path} prefetch={false}><PublicText text={tour.title}/></PublicLink> : <PublicText text={product.title}/>}</h3>
 {quickFacts.length>0&&<ul data-tour-facts aria-label="Tour at a glance">
  {quickFacts.map(fact=><li key={fact.label}><AmenityIcon name={fact.icon}/><PublicText text={fact.label}/></li>)}
 </ul>}
 {description&&<p className={styles.description} data-repeats-title={repeatsTitle||undefined}><PublicText text={description}/></p>}
 {!omitReservationLabel && <p className={styles.duration}><PublicText text={duration}/></p>}
 {compactMobile?<ProductAmenities features={features} title={tour?.title ?? product.title} summary note={note} detailsAction={product.active===false} details={<>{description&&<p><PublicText text={description}/></p>}{!omitReservationLabel && <p><PublicText text={duration}/></p>}{product.active===false&&<AvailabilityDetails product={product}/>}</>}/>:features.length>0&&<ul className={styles.badges} aria-label={`${product.title} information`}>
 {features.map(f=><li key={f.key}><AmenityIcon name={f.icon}/><PublicText text={f.label}/></li>)}
 </ul>}
 <div className={styles.purchaseSummary}><div className={styles.price} data-product-booking>{validPrice?<><strong>{bookingMoney(price,'EUR')}</strong><span><PublicText text={product.adultPrice===undefined?'Quoted adult fare':'Standard adult price'}/></span></>:<span><PublicText text={"See prices when booking"}/></span>}</div>
 </div>
 {product.active===false?<div className={styles.legacyAvailability}><AvailabilityDetails product={product}/></div>:preview?<button className={`p-button p-button-booking ${styles.book}`} type="button" disabled><PublicText text={bookingLabel}/></button>:<ProductBookingLink product={product} data-product-booking className={`p-button p-button-booking ${styles.book}`} ><PublicText text={bookingLabel}/></ProductBookingLink>}
 </div>;
}
