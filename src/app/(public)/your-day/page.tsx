import { ActionCard, ActionCardGrid } from '@/components/public/action-card';
import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import { PublicText } from '@/components/public/public-locale';
import { sectionVisible } from "@/modules/content/website-schema";
import { getPublicDestinations } from "@/modules/content/destinations-server";
import { PageIntro } from "@/components/public/page-intro";
import { Button } from "@/components/ui/button";
import type { Metadata } from "next";
import { PublicLink as Link } from '@/components/public/public-locale';
import { SectionHeading } from "@/components/public/ui";

import { getPublishedWebsite } from "@/modules/content/website-server";
const metadata: Metadata = {
  title: "Your day preview | Sightseeing Shkodra",
};

export function generateMetadata() { return localizedMetadata(metadata); }
export default async function YourDay() {
  const c=await getPublishedWebsite(),destinations=(await getPublicDestinations()).filter(d=>d.showOnPage);
  return (
    <main id="main-content" className="p-subpage p-container">
      <PageIntro content={c} prefix="dayPage"/>
      <p className="p-preview"><PublicText text={"Sample ticket screen · No booking exists. Not valid for travel."}/></p>
      <div className="p-companion">
        <section className="p-ticket" aria-label="Sample ticket">
          <span className="p-eyebrow"><PublicText text={"SAMPLE / NOT VALID"}/></span>
          <h2><PublicText text={"The Shkodra day tour"}/></h2>
          <dl>
            <div>
              <dt><PublicText text={"Guests"}/></dt>
              <dd><PublicText text={"Sample guest"}/></dd>
            </div>
            <div>
              <dt><PublicText text={"Validity"}/></dt>
              <dd><PublicText text={"No date assigned"}/></dd>
            </div>
            <div>
              <dt><PublicText text={"Booking status"}/></dt>
              <dd><PublicText text={"Preview only"}/></dd>
            </div>
          </dl>
          <div
            className="p-qr-placeholder"
            aria-label="Ticket QR placeholder, not scannable"
          >
            <span aria-hidden="true">▧</span>
            <p><PublicText text={"Sample QR placeholder. Not valid for travel."}/><br /><PublicText text={"Payment for confirmed bookings is due at the meeting point."}/></p>
          </div>
          <Button className="p-button" disabled><PublicText text={"Ticket not issued"}/></Button>
        </section>
        <div>
          <ActionCard href="/route" icon="map" highlight label={<PublicText text="Track van"/>}/>
          <nav aria-label="Travel support"><ActionCardGrid>
            {sectionVisible(c,"departures")&&<ActionCard href="/route#journey-departures" icon="calendar" label={<PublicText text="Timetable & boarding"/>}/>}
            <ActionCard href="/faq" icon="help" label={<PublicText text="Help & questions"/>}/>
          </ActionCardGrid></nav>
        </div>
      </div>
      {sectionVisible(c,"route")&&<section className="p-section">
        <SectionHeading
          eyebrow={c["route.eyebrow"]}
          title={c["route.title"]}
        />
        <p className="p-preview"><PublicText text={"Illustrative journey · Route and progress are not live."}/></p>
        <ol className="p-journey">
          {destinations.map((place) => (
            <li key={place.id}>
              <Link href={`/explore#${place.id}`}><PublicText text={place.name}/></Link>
            </li>
          ))}
        </ol>
      </section>}
    </main>
  );
}
