import { localizedPath, type PublicLocale } from './public-locales/routing';
import { publicCopy } from './public-locales/copy';
import type { Metadata, MetadataRoute } from "next";
export function seoConfig(env = process.env) {
  let origin: string | null = null;
  try {
    const url = new URL(env.NEXT_PUBLIC_SITE_URL ?? "");
    if (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash
    )
      origin = url.origin;
    // Public SEO identity is independent of transactional customer-link bindings.
    if (origin && url.protocol === "https:" && !url.port && [
      "sightseeingshkodra.app", "www.sightseeingshkodra.app",
      "sightseeingshkodra.com", "www.sightseeingshkodra.com",
    ].includes(url.hostname)) origin = "https://www.sightseeingshkodra.com";
  } catch {}
  const productionOrigin =
    origin &&
    origin.startsWith("https://") &&
    !/localhost|127\.0\.0\.1|\[::1\]/i.test(origin);
  return {
    origin,
    index: Boolean(
      productionOrigin &&
        env.APP_ENV === "production" &&
        (!env.VERCEL_ENV || env.VERCEL_ENV === "production") &&
        env.SITE_INDEXING_ENABLED === "true",
    ),
  };
}
export function pageMetadata(
  path: string,
  title: string,
  description: string,
  published = true,
): Metadata {
  const config = seoConfig();
  const url = config.origin ? `${config.origin}${path}` : undefined;
  return {
    title,
    description,
    alternates: url ? { canonical: url } : undefined,
    robots: {
      index: config.index && published,
      follow: config.index && published,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: "Sightseeing Shkodra",
      type: "website",
    },
  };
}
export function guideStructuredData(
  origin: string,
  slug: string,
  title: string,
  description: string,
  locale: PublicLocale = "en",
  place?: { image: string; mapsUrl: string; lat: number | null; lng: number | null },
) {
  const url = origin + localizedPath(`/explore/${slug}`, locale);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": url,
        url,
        name: title,
        description,
        inLanguage: locale,
        ...(place && { mainEntity: {
          "@type": "Place",
          "@id": origin + "/explore/" + slug + "#place",
          name: title,
          ...(place.image && { image: new URL(place.image, origin).href }),
          ...(place.mapsUrl && { hasMap: place.mapsUrl }),
          ...(place.lat != null && place.lng != null && {
            geo: { "@type": "GeoCoordinates", latitude: place.lat, longitude: place.lng },
          }),
        } }),
        breadcrumb: { "@id": `${url}#breadcrumb` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: publicCopy(locale, "Home"),
            item: origin + localizedPath("/", locale),
          },
          {
            "@type": "ListItem",
            position: 2,
            name: publicCopy(locale, "Explore Shkodra"),
            item: origin + localizedPath("/explore", locale),
          },
          { "@type": "ListItem", position: 3, name: title, item: url },
        ],
      },
    ],
  };
}
export function safeJsonLd(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

export function websiteMetadata(c: Record<string, string>, published = true): Metadata {
  const metadata = pageMetadata("/", c["seo.title"], c["seo.description"], published);
  const image = c["hero.desktop"] || c["seo.image"];
  const alt = c["hero.desktop"] ? c["hero.alt"] : c["seo.alt"];
  const origin = seoConfig().origin;
  const url = origin ? new URL(image, origin).href : image;
  const images = [{ url, alt }];
  return {
    ...metadata,
    title: c["seo.title"],
    openGraph: { ...metadata.openGraph, images },
    twitter: {
      card: "summary_large_image",
      title: c["seo.title"],
      description: c["seo.description"],
      images,
    },
  };
}

export function editorialMetadata(path:string,prefix:string,c:Record<string,string>,published=true){const m=pageMetadata(path,c[prefix+'.seoTitle'],c[prefix+'.seoDescription'],published);return {...m,openGraph:{...m.openGraph,images:[{url:c[prefix+'.seoImage'],alt:c[prefix+'.seoAlt']}]}};}

/** Production pages remain crawlable so Google can read canonical/noindex signals. */
export function robotsPolicy(config: ReturnType<typeof seoConfig>): MetadataRoute.Robots {
  if (!config.index) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${config.origin}/sitemap.xml` };
}
