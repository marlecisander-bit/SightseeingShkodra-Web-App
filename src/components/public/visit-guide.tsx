import { ActionCard, ActionCardGrid, actionIconForPath } from './action-card';
import { Media } from './ui';
import { PublicText as T } from './public-locale';
import { sampleTourCopy } from '@/modules/content/tours';
import styles from './visit-guide.module.css';
import { DiscoveryNavigation } from './homepage-navigation';

export function VisitGuide({places}:{places:{name:string;link:string;image?:string;tag?:string}[]}) {
 const guides=places.filter(place=>place.link.startsWith('/explore/'));

 return <section id="one-day" className="p-visit-panel">
  <h2><T text="One day in Shkodra"/></h2>
  <div className={styles.columns}>
   <div><h3><T text="Morning in the old town"/></h3><p><T text="Start on foot in the historic centre. Pair a café stop with the Marubi photography museum, then look for familiar streets in the old photographs. Check opening hours before setting out."/></p></div>
   <div><h3><T text="Afternoon at the castle or lake"/></h3><p><T text="Choose Rozafa Castle for views from above or Shirokë for a slower walk along Lake Shkodra. For a shorter visit, plan around a scheduled city tour and leave time to reach the meeting point."/></p></div>
  </div>
  {guides.length>0 && <ActionCardGrid>
   {guides.map(place=><ActionCard key={place.link} href={place.link} icon={actionIconForPath(place.link)} label={<T text={place.name}/>} subtitle={place.tag?<T text={place.tag}/>:undefined} thumbnail={place.image?<Media src={place.image} alt="" sizes="64px"/>:undefined}/>)}
  </ActionCardGrid>}
  <ActionCard href="/tours" icon="compare" highlight label={<T text="Compare Shkodra tours"/>} subtitle={<T text="Find the right tour for you"/>}/>
 </section>;
}

export function BridgeVisit() {
 return <section className="p-visit-panel">
  <h2><T text="Visiting Mesi Bridge"/></h2><p><T text="For a photo stop, allow about 15 minutes. Look for the different heights of the stone arches from the riverbank. For a longer walk, arrange your return to Shkodra independently. Check the panoramic tour itinerary for the stops on your date."/></p>
  <ActionCardGrid>
   <ActionCard href="/explore#one-day" icon="calendar" label={<T text="One day in Shkodra"/>}/>
   <ActionCard href={sampleTourCopy[0].path} icon="bus" label={<T text={sampleTourCopy[0].title}/>}/>
  </ActionCardGrid>
 </section>;
}

export function VisitLinks({bridge=false}:{bridge?:boolean} = {}) {
 return <DiscoveryNavigation bridge={bridge}/>;
}

export function VisitQuestions() {
 return <section className="p-container p-section p-visit-questions">
  <h2><T text="Plan your visit"/></h2>
  <div className={styles.columns}>
   <div><h3><T text="Which tour suits my day?"/></h3><p><T text="Choose the panoramic round trip for a fixed departure and photo stops. The seasonal Hop-On Hop-Off ticket lets you leave and rejoin on the same operating day. Check the last departure first."/></p></div>
   <div><h3><T text="Where do I board?"/></h3><p><T text="Check the meeting point on your ticket. Use the route map to see stops and track the vehicle when live positions are available."/></p></div>
   <div><h3><T text="How do I book?"/></h3><p><T text="Select an available tour, date and passengers to check the fare. For a scheduled tour, choose a departure too."/></p></div>
  </div>
  <ActionCard href="/faq" icon="help" label={<T text="Frequently asked questions"/>}/>
 </section>;
}
