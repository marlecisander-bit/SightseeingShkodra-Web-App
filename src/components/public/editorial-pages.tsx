import { ActionCard } from './action-card';
import { PublicLink as Link, PublicText } from '@/components/public/public-locale';
import { ExpandableText } from "./expandable-text";
import { DayPlannerStrip } from './day-planner-strip';
import { BookButton } from './booking';
import { ActionLink, Media, SectionHeading } from './ui';
import { LiveMapEmbed } from './live-map-embed';
import { RoutePreview } from './route-preview';
import { RouteControlIcon } from './route-control-icon';
import { sectionVisible, websitePlaces, type WebsiteContent } from '@/modules/content/website-schema';
import type { Homepage, HomeContent } from '@/modules/content/homepage';
type ExplorePlace = ReturnType<typeof websitePlaces>[number] & {
  aliases?: string[];
  mapsUrl?: string;
  location?: string;
  lat?: number | null;
  lng?: number | null;
};

// Match the 16px phone gutters, then the two-column story layout.
const storySizes = '(max-width: 700px) calc(100vw - 32px), (max-width: 900px) calc(45vw - 15px), (max-width: 1320px) calc(45vw - 30px), 565px';
const guideSizes = '(max-width: 700px) calc(100vw - 32px), (max-width: 1320px) 90vw, 1188px';

export function ExploreView({home,c,places=websitePlaces(c),sample=false}: {sample?:boolean; home?: Homepage; c: WebsiteContent; places?: ExplorePlace[]}) {
  return <main id="main-content" className="p-subpage p-container">
    <p className="p-eyebrow"><PublicText text={c['explorePage.eyebrow']}/></p>
    <h1><PublicText text={c['explorePage.title']==='Closer to Shkodra.'?'Things to do in Shkodra':c['explorePage.title']}/></h1>
    <p className="p-lead"><PublicText text={c['explorePage.text']}/></p>
    <VisitGuide places={places}/>
    {places.map((place,index) => {
      const guideHref = place.link.startsWith("/explore/") || (!place.aliases && home?.content[`explore-${place.id}`])
        ? `/explore/${place.id}` : null;
      const query = typeof place.lat === 'number' && typeof place.lng === 'number'
        ? `${place.lat},${place.lng}`
        : `${place.name}, ${place.location || 'Shkodra, Albania'}`;
      const mapsUrl = place.mapsUrl || `https://www.google.com/maps/search/?${new URLSearchParams({api:'1',query})}`;
      return <article className="p-guide-story" id={place.id} key={place.id}>
        {place.aliases?.filter(alias => alias !== place.id).map(alias => <span key={alias} id={alias} aria-hidden="true"/>)}
        <Media src={place.image} alt={place.alt} priority={index===0} sizes={index === 0 ? storySizes : `auto, ${storySizes}`}/>
        <div>
          <p className="p-eyebrow"><PublicText text={place.tag}/></p>
          <div className="p-guide-title">
            <h2>{guideHref
              ? <Link href={guideHref} prefetch={false} style={{color:'inherit',textDecoration:'none'}}><PublicText text={place.name}/></Link>
              : <PublicText text={place.name}/>}</h2>
            <a className="p-guide-map-pin" href={mapsUrl} target="_blank" rel="noopener noreferrer"
              aria-label={`Open ${place.name} in Google Maps`}>
              <RouteControlIcon name="stops"/>
            </a>
          </div>
          <p className="p-lead"><PublicText text={place.text}/></p>
          <ExpandableText text={place.detail}/>
          <div className="p-button-group">
            {guideHref
              ? <ActionLink href={guideHref}><PublicText text={c['labels.guide']}/><span className="p-screen-reader-only"> — <PublicText text={place.name}/></span></ActionLink>
              : <p className="p-preview"><PublicText text={"Full visitor guide coming soon."}/></p>}
            {!sample && <BookButton />}
          </div>
        </div>
      </article>;
    })}
  </main>;
}
export function LiveView({c,places=websitePlaces(c)}:{c:WebsiteContent;places?:Array<ReturnType<typeof websitePlaces>[number]&{aliases?:string[]}>}){return <main id="main-content" className="p-subpage p-container p-live-page">{sectionVisible(c,'live')?<><p className="p-eyebrow"><PublicText text={c['live.eyebrow']}/></p><h1><PublicText text={c['live.title']}/><br/><em><PublicText text={c['live.emphasis']}/></em></h1><p className="p-lead"><PublicText text={c['live.text']}/></p></>:<h1><PublicText text={"Live map"}/></h1>}<LiveMapEmbed priority presentation="full"/><ActionLink href="/route"><PublicText text={"Open Route & Live Map"}/></ActionLink><section className="p-live-service" aria-label="Today?s service and tickets"><h2><PublicText text={"Plan your ride"}/></h2><DayPlannerStrip compact/><BookButton /></section>{sectionVisible(c,'route')&&<section className="p-section"><SectionHeading eyebrow={c['route.eyebrow']} title={c['route.title']}/><RoutePreview actionLabel={c["labels.destination"]} places={places}/></section>}</main>;}
export function GuideView({content,place}:{content:HomeContent;place:ReturnType<typeof websitePlaces>[number]&{location?:string;mapsUrl?:string}}){return <><nav aria-label="Breadcrumb"><Link className="p-text-link" href="/explore"><PublicText text={"Explore Shkodra"}/></Link></nav><article><p className="p-eyebrow"><PublicText text={place.tag}/></p><h1><PublicText text={content.title}/></h1>{place.location&&<p><PublicText text={place.location}/></p>}{place.mapsUrl&&<ActionCard href={place.mapsUrl} icon="pin" target="_blank" rel="noopener noreferrer" label={<PublicText text="View location on Google Maps"/>}/>}<Media src={place.image} alt={place.alt} hero sizes={guideSizes}/><div className="p-section p-narrow p-guide-body">{content.text.split(/\n\s*\n/).map((p,i)=><p key={i}><PublicText text={p}/></p>)}</div></article></>;}

import { VisitGuide } from '@/components/public/visit-guide';
