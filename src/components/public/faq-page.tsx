import { ActionCard, ActionCardGrid } from './action-card';
import styles from './faq-navigation.module.css';
import { tourFor } from '@/modules/content/tours';
import { pausedDailyTicket } from "./seasonal-booking-copy";
import { PublicText } from '@/components/public/public-locale';
import {reservationLabel,type BookableProduct} from '@/modules/booking/products';
import {availabilityPresentation} from '@/modules/booking/product-availability';
import {websiteFaq} from '@/modules/content/faq';
import type {WebsiteContent} from '@/modules/content/website-schema';
export function FaqPage({content:c,inclusions,products=[]}:{content:WebsiteContent;inclusions:string|null;products?:BookableProduct[]}){
 const items=websiteFaq(c).filter(item=>item.active);
 return <main id="main-content" className="p-subpage p-container p-narrow"><section id="faq" className={"p-faq "+styles.faq}><h1><PublicText text={c['tourPage.faqTitle']}/></h1>
  {products.length > 0 && <details><summary><PublicText text={"How long is my ticket valid?"}/></summary>
    <ul>{products.map(product => {
      const status = availabilityPresentation(product);
      return <li key={product.id}><strong><PublicText text={tourFor(product)?.title ?? product.title}/></strong> · <PublicText text={pausedDailyTicket(product)?.validity ?? reservationLabel(product)}/>
        {product.active === false && <> · <PublicText text={status.label}/>{status.reopening && <> · <PublicText text={status.reopening}/></>}</>}
      </li>;
    })}</ul>
  </details>}
  {items.map(item=><details key={item.id}><summary><PublicText text={item.question}/></summary><p style={{whiteSpace:'pre-line'}}><PublicText text={item.answerSource==='product-inclusions'?(inclusions??'Ticket inclusions have not been published. Please confirm the details with staff.'):item.answer}/></p></details>)}
  {!items.length&&<p><PublicText text={"Questions and answers will be published here soon."}/></p>}
 </section>
  <ActionCardGrid>
   <ActionCard href="/tours" icon="compare" label={<PublicText text="Compare Shkodra tours"/>}/>
   <ActionCard href="/booking/manage" icon="ticket" label={<PublicText text="Manage your booking"/>}/>
   <ActionCard href="/contact" icon="mail" label={<PublicText text="Contact us"/>}/>
  </ActionCardGrid>
 </main>;
}
