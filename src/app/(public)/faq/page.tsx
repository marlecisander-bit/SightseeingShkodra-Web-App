import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import { getBookableProducts } from '@/modules/booking/products-server';
import { activePublicOffer } from '@/modules/booking/products';
import { FaqPage } from '@/components/public/faq-page';
import { getFaqInclusions } from '@/modules/content/faq-server';
import { getWebsitePublication } from '@/modules/content/website-server';
import { editorialMetadata } from '@/modules/content/seo';

export async function generateMetadata() {
  const { content, published } = await getWebsitePublication();
  return localizedMetadata(editorialMetadata('/faq', 'faqPage', content, published));
}

export default async function Faq() {
  const directory = getBookableProducts().catch(() => []);
  const [{ content }, products, inclusions] = await Promise.all([
    getWebsitePublication(), directory,
    directory.then(offers => getFaqInclusions(activePublicOffer(offers)?.slug)),
  ]);
  return <FaqPage content={content} inclusions={inclusions} products={products} />;
}
