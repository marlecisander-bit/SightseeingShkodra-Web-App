import { languageAlternates, localizedPath, publicLocales } from "@/modules/content/public-locales/routing";
import type { MetadataRoute } from "next";
import { getBookableProducts } from '@/modules/booking/products-server';
import { publicTours } from '@/modules/content/tours';
import { connection } from "next/server";
import { seoConfig } from "@/modules/content/seo";
import { getPublishedSitemapPaths } from "@/modules/content/sitemap-server";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const config = seoConfig();
  if (!config.index || !config.origin) return [];
  // Surface dependency failures as a retryable HTTP error instead of an empty 200.
  // No stale cache: withdrawals must take effect immediately.
  const paths = await getPublishedSitemapPaths();
  if (!paths.length) throw Error("No published sitemap content available");
  if (paths.includes('/')) {
    const tours = publicTours(await getBookableProducts());
    if (tours.length) paths.push('/tours', ...tours.map(({tour}) => tour.path));
  }
  const origin = config.origin;
  return paths.flatMap(path => {
    const languages = languageAlternates(new URL(path, origin));
    return [...new Set(publicLocales.map(locale => localizedPath(path, locale)))].map(href => ({
      url: new URL(href, origin).href, alternates: { languages },
    }));
  });
}
