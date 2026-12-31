import { sampleGuides } from '@/modules/public-preview/guides';
import { VisitorGuidance } from '@/components/public/visitor-guidance';
import { cache } from 'react';
import { publicCopy } from '@/modules/content/public-locales/copy';
import { localizedMetadata, requestPublicLocale } from '@/modules/content/public-locales/metadata';
import { localizedPath } from '@/modules/content/public-locales/routing';
import { PublicText } from '@/components/public/public-locale';
import { getPublishedWebsite } from "@/modules/content/website-server";
import { GuideView } from "@/components/public/editorial-pages";
import { notFound, permanentRedirect } from "next/navigation";
import { getPublicDestinations } from "@/modules/content/destinations-server";


import {
  pageMetadata,
  guideStructuredData,
  safeJsonLd,
  seoConfig,
} from "@/modules/content/seo";
import { ActionCard, ActionCardGrid } from "@/components/public/action-card";
type Props = { params: Promise<{ slug: string }> };
const guide = cache(async (slug: string) => {
  const guides=sampleGuides();
  const destinations=guides.length ? guides : await getPublicDestinations();
  const place=destinations.find(d=>d.slug===slug || d.aliases.includes(slug));
  if(!place || !place.guidePublished)notFound();
  if(place.slug!==slug)permanentRedirect(localizedPath('/explore/'+place.slug, await requestPublicLocale()));
  const content={title:place.name,text:place.story||place.detail||place.text,metaTitle:place.seoTitle,metaDescription:place.seoDescription,ogImage:place.socialImage||place.image,ogImageAlt:place.alt};
  // Use the same published coordinates for visible directions and Place markup.
  const mapsUrl = place.mapsUrl || (place.lat != null && place.lng != null
    ? `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`
    : '');
  return { place: { ...place, mapsUrl }, content };
});
const guideMetadata = cache(async (slug: string) => {
  const { content } = await guide(slug);
  const metadata = pageMetadata(
    `/explore/${slug}`,
    content.metaTitle ?? `${content.title} | Sightseeing Shkodra`,
    content.metaDescription ?? content.text.slice(0, 160),
  );
  return localizedMetadata({...metadata,openGraph:{...metadata.openGraph,...(content.ogImage?{images:[{url:content.ogImage,alt:content.ogImageAlt??""}]}:{})}});
});
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  return guideMetadata(slug);
}
export default async function Guide({ params }: Props) {
  const { slug } = await params;
  const [{ place, content }, c, locale, metadata] = await Promise.all([
    guide(slug), getPublishedWebsite(), requestPublicLocale(), guideMetadata(slug),
  ]);
  const { origin } = seoConfig();
  return (
    <main id="main-content" className="p-subpage p-container">
      <GuideView content={content} place={place}/>
    {slug === 'stop-1-start-stop' && <VisitorGuidance page="meeting" />}
      {slug === 'bridge' && <BridgeVisit/>}
      <h2><PublicText text="Plan your visit"/></h2>
      <ActionCardGrid>
        <ActionCard href="/route" icon="map" label={<PublicText text={c["homeRoute.action"]}/>}/>
        <ActionCard href="/tours" icon="compare" highlight label={<PublicText text="Compare Shkodra tours"/>}/>
        <ActionCard href="/explore" icon="compass" label={<PublicText text="Explore Shkodra"/>}/>
      </ActionCardGrid>
      {origin && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd(
              guideStructuredData(
                origin,
                slug,
                publicCopy(locale, content.title),
                metadata.description ?? publicCopy(locale, content.text.slice(0, 160)),
                locale,
                place,
              ),
            ),
          }}
        />
      )}
    </main>
  );
}

import { BridgeVisit } from '@/components/public/visit-guide';
