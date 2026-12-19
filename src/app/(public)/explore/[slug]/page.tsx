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
import { ActionLink } from "@/components/public/ui";
type Props = { params: Promise<{ slug: string }> };
async function guide(slug: string) {
  const destinations=await getPublicDestinations();
  const place=destinations.find(d=>d.slug===slug || d.aliases.includes(slug));
  if(!place || !place.guidePublished)notFound();
  if(place.slug!==slug)permanentRedirect(localizedPath('/explore/'+place.slug, await requestPublicLocale()));
  const content={title:place.name,text:place.story||place.detail||place.text,metaTitle:place.seoTitle,metaDescription:place.seoDescription,ogImage:place.socialImage||place.image,ogImageAlt:place.alt};
  return { place, content };
}
function guideMetadata(slug: string, content: Awaited<ReturnType<typeof guide>>['content']) {
  const metadata = pageMetadata(
    `/explore/${slug}`,
    content.metaTitle ?? `${content.title} | Sightseeing Shkodra`,
    content.metaDescription ?? content.text.slice(0, 160),
  );
  return localizedMetadata({...metadata,openGraph:{...metadata.openGraph,...(content.ogImage?{images:[{url:content.ogImage,alt:content.ogImageAlt??""}]}:{})}});
}
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  return guideMetadata(slug, (await guide(slug)).content);
}
export default async function Guide({ params }: Props) {
  const { slug } = await params;
  const { place, content } = await guide(slug);
  const [c, locale, metadata] = await Promise.all([
    getPublishedWebsite(), requestPublicLocale(), guideMetadata(slug, content),
  ]);
  const { origin } = seoConfig();
  return (
    <main id="main-content" className="p-subpage p-container">
      <GuideView content={content} place={place}/>
      <ActionLink href="/route"><PublicText text={c["homeRoute.action"]}/></ActionLink>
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
