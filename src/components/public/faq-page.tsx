import {pausedDailyTicket} from './seasonal-booking-copy';
import {reservationLabel,type BookableProduct} from '@/modules/booking/products';
import {availabilityPresentation} from '@/modules/booking/product-availability';
import {websiteFaq} from '@/modules/content/faq';
import type {WebsiteContent} from '@/modules/content/website-schema';
export function FaqPage({content:c,inclusions,products=[]}:{content:WebsiteContent;inclusions:string|null;products?:BookableProduct[]}){
 const paused=products.map(pausedDailyTicket).find(Boolean);
 const items=websiteFaq(c).filter(item=>item.active);
 return <main id="main-content" className="p-subpage p-container p-narrow"><section id="faq" className="p-faq"><h1>{c['tourPage.faqTitle']}</h1>
  {products.length > 0 && <details><summary>How long is my ticket valid?</summary>
    <ul>{products.map(product => {
      const status = availabilityPresentation(product);
      const seasonal = pausedDailyTicket(product);
      return <li key={product.id}><strong>{product.title}</strong> · {seasonal?.validity??reservationLabel(product)}
        {seasonal ? ` · ${seasonal.returnLabel}` : product.active === false && ` · ${status.label}${status.reopening ? ` · ${status.reopening}` : ''}`}
      </li>;
    })}</ul>
  </details>}
  {items.map(item=><details key={item.id}><summary>{item.question}</summary><p style={{whiteSpace:'pre-line'}}>{item.answerSource==='product-inclusions'?(inclusions??'Ticket inclusions have not been published. Please confirm the details with staff.'):paused&&/stay on board|visit Rozafa Castle/i.test(item.question)?`The Panorama Tour follows its scheduled itinerary. Hop-on hop-off is paused. ${paused.returnLabel}.`:item.answer}</p></details>)}
  {!items.length&&<p>Questions and answers will be published here soon.</p>}
 </section></main>;
}
