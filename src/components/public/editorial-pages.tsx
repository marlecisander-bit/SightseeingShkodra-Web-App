import { ExpandableText } from "./expandable-text";
import Link from 'next/link';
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

export function ExploreView({home,c,places=websitePlaces(c)}: {home?: Homepage; c: WebsiteContent; places?: ExplorePlace[]}) {
  return <main id="main-content" className="p-subpage p-container">
    <p className="p-eyebrow">{c['explorePage.eyebrow']}</p>
    <h1>{c['explorePage.title']}</h1>
    <p className="p-lead">{c['explorePage.text']}</p>
    {places.map((place,index) => {
      const query = typeof place.lat === 'number' && typeof place.lng === 'number'
        ? `${place.lat},${place.lng}`
        : `${place.name}, ${place.location || 'Shkodra, Albania'}`;
      const mapsUrl = place.mapsUrl || `https://www.google.com/maps/search/?${new URLSearchParams({api:'1',query})}`;
      return <article className="p-guide-story" id={place.id} key={place.id}>
        {place.aliases?.filter(alias => alias !== place.id).map(alias => <span key={alias} id={alias} aria-hidden="true"/>)}
        <Media src={place.image} alt={place.alt} priority={index===0}/>
        <div>
          <p className="p-eyebrow">{place.tag}</p>
          <div className="p-guide-title">
            <h2>{place.name}</h2>
            <a className="p-guide-map-pin" href={mapsUrl} target="_blank" rel="noopener noreferrer"
              aria-label={`Open ${place.name} in Google Maps`}>
              <RouteControlIcon name="stops"/>
            </a>
          </div>
          <p className="p-lead">{place.text}</p>
          <ExpandableText text={place.detail}/>
          <div className="p-button-group">
            {(place.link.startsWith("/explore/") || !place.aliases && home?.content[`explore-${place.id}`])
              ? <ActionLink href={`/explore/${place.id}`}>{c['labels.guide']}</ActionLink>
              : <p className="p-preview">Full visitor guide coming soon.</p>}
            <BookButton />
          </div>
        </div>
      </article>;
    })}
  </main>;
}
export function LiveView({c,places=websitePlaces(c)}:{c:WebsiteContent;places?:Array<ReturnType<typeof websitePlaces>[number]&{aliases?:string[]}>}){return <main id="main-content" className="p-subpage p-container p-live-page">{sectionVisible(c,'live')?<><p className="p-eyebrow">{c['live.eyebrow']}</p><h1>{c['live.title']}<br/><em>{c['live.emphasis']}</em></h1><p className="p-lead">{c['live.text']}</p></>:<h1>Live map</h1>}<LiveMapEmbed priority presentation="full"/><ActionLink href="/route">Open Route &amp; Live Map</ActionLink><section className="p-live-service" aria-label="Today?s service and tickets"><h2>Plan your ride</h2><DayPlannerStrip compact/><BookButton /></section>{sectionVisible(c,'route')&&<section className="p-section"><SectionHeading eyebrow={c['route.eyebrow']} title={c['route.title']}/><RoutePreview actionLabel={c["labels.destination"]} places={places}/></section>}</main>;}
export function GuideView({content,place}:{content:HomeContent;place:ReturnType<typeof websitePlaces>[number]&{location?:string;mapsUrl?:string}}){return <><nav aria-label="Breadcrumb"><Link className="p-text-link" href="/explore">Explore Shkodra</Link></nav><article><p className="p-eyebrow">{place.tag}</p><h1>{content.title}</h1>{place.location&&<p>{place.location}</p>}{place.mapsUrl&&<a className="p-text-link" href={place.mapsUrl} target="_blank" rel="noopener noreferrer">View location on Google Maps</a>}<Media src={place.image} alt={place.alt} hero/><div className="p-section p-narrow p-guide-body">{content.text.split(/\n\s*\n/).map((p,i)=><p key={i}>{p}</p>)}</div></article></>;}
