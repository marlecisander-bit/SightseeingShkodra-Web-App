import { sampleGuides } from '@/modules/public-preview/guides';
import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import { getPublicDestinations } from "@/modules/content/destinations-server";
import { getWebsitePublication, getPublishedWebsite } from '@/modules/content/website-server';
import { editorialMetadata } from '@/modules/content/seo';
import { ExploreView } from '@/components/public/editorial-pages';
export async function generateMetadata(){const {content,published}=await getWebsitePublication();return localizedMetadata(editorialMetadata('/explore','explorePage',content,published));}
export default async function Explore(){
  const guides=sampleGuides();
  const [c,places]=await Promise.all([getPublishedWebsite(),guides.length ? guides : getPublicDestinations()]);
  return <ExploreView c={c} places={places.filter(d=>d.showOnPage)} sample={guides.length>0}/>;
}
