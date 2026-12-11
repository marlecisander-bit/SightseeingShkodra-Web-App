import { PublicText } from '@/components/public/public-locale';
import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import type { Metadata } from "next";
import credits from "../../../../public/images/credits.json";
const metadata: Metadata = {
  title: "Photography credits | Sightseeing Shkodra",
};

export function generateMetadata() { return localizedMetadata(metadata); }
export default function Credits() {
  return (
    <main id="main-content" className="p-subpage p-container p-narrow">
      <p className="p-eyebrow"><PublicText text={"WITH THANKS"}/></p>
      <h1><PublicText text={"Photography credits."}/></h1>
      <p><PublicText text={"Authentic photographs of Shkodra, shared by their creators on Wikimedia Commons. No endorsement is implied."}/></p>
      {credits.map((photo) => (
        <section className="p-credit" key={photo.id}>
          <h2>{photo.title}</h2>
          <p><PublicText text={"Photograph by "}/>{photo.author}.{" "}
            <a href={photo.source}><PublicText text={"Original photograph"}/></a> ·{" "}
            <a href={photo.licenseUrl}>{photo.license}</a>
          </p>
          <p>{photo.changes}</p>
        </section>
      ))}
    </main>
  );
}
