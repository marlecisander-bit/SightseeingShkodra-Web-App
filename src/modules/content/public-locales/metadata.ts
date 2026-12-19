import 'server-only';
import { getWebsitePublication } from '../website-server';
import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { publicCopy } from './copy';
import { languageAlternates, localizedPath, publicLocale, publicLocaleHeader } from './routing';

export async function requestPublicLocale() {
  return publicLocale((await headers()).get(publicLocaleHeader));
}

export async function localizedMetadata(metadata: Metadata): Promise<Metadata> {
  const locale = await requestPublicLocale();
  // Only enhance the original defaults. Custom CMS titles still take precedence.
  const defaults = {
    'Start/Stop | Sightseeing Shkodra': {
      en: 'Shkodra Tour Meeting Point | Hotel Rozafa, Rruga Teuta',
      it: 'Punto di ritrovo a Scutari | Hotel Rozafa, Rruga Teuta',
      de: 'Treffpunkt in Shkodra | Hotel Rozafa, Rruga Teuta',
      es: 'Punto de encuentro en Shkodra | Hotel Rozafa, Rruga Teuta',
    },
    'Venetian Mask Factory': {
      en: 'Venetian Mask Factory in Shkodra | Visitor Guide',
      it: 'Fabbrica di maschere veneziane a Scutari | Guida',
      de: 'Venezianische Masken in Shkodra | Besuch der Werkstatt',
      es: 'Fábrica de máscaras venecianas en Shkodra | Guía',
    },
    'Marubi National Museum of Photography': {
      en: 'Marubi National Museum of Photography | Shkodra, Albania',
      it: 'Museo nazionale di fotografia Marubi | Scutari, Albania',
      de: 'Nationales Fotomuseum Marubi | Shkodra, Albanien',
      es: 'Museo Nacional de Fotografía Marubi | Shkodra, Albania',
    },
    'Explore Shkodra | Sightseeing Shkodra': {
      en: 'Things to Do in Shkodra, Albania | Local Travel Guide',
      it: 'Cosa vedere a Scutari, Albania | Guida di viaggio',
      de: 'Sehenswürdigkeiten in Shkodra, Albanien | Reiseführer',
      es: 'Qué ver en Shkodra, Albania | Guía de viaje',
    },
    'Shiroka & Lake Shkodra | Sightseeing Shkodra': {
      en: 'Shirokë on Lake Shkodra | Lakeside Walks and Cafés',
      it: 'Shirokë sul lago di Scutari | Passeggiate e caffè',
      de: 'Shirokë am Skutarisee | Uferpromenade und Cafés',
      es: 'Shirokë en el lago de Shkodra | Paseos y cafés',
    },
    'Mesi Bridge near Shkodra | Sightseeing Shkodra': {
      en: 'Mesi Bridge near Shkodra | Map, History and Visitor Guide',
      it: 'Ponte di Mes vicino a Scutari | Mappa, storia e visita',
      de: 'Brücke von Mes bei Shkodra | Karte, Geschichte und Besuch',
      es: 'Puente de Mes cerca de Shkodra | Mapa, historia y visita',
    },
    'Shkodra Sightseeing & Panorama Tours | Sightseeing Shkodra': {
      en: 'Shkodra City Tours & Sightseeing | Shkodër, Albania',
      it: 'Tour panoramici di Scutari | Shkodër, Albania',
      de: 'Stadtrundfahrten in Shkodra | Shkodër, Albanien',
      es: 'Tours panorámicos por Shkodra | Shkodër, Albania',
    },
    'Book your day | Sightseeing Shkodra': {
      en: 'Book a Shkodra City Tour | Sightseeing Shkodra',
      it: 'Prenota un tour di Scutari | Sightseeing Shkodra',
      de: 'Stadtrundfahrt in Shkodra buchen | Sightseeing Shkodra',
      es: 'Reserva un tour por Shkodra | Sightseeing Shkodra',
    },
    'Route & Live Map | Sightseeing Shkodra': {
      en: 'Shkodra Tour Route, Stops & Live Map | Sightseeing Shkodra',
      it: 'Scutari: percorso, fermate e mappa in tempo reale',
      de: 'Shkodra: Tourroute, Haltestellen und Live-Karte',
      es: 'Shkodra: recorrido, paradas y mapa en vivo',
    },
  };
  const customTitle = typeof metadata.title === 'string' && Object.hasOwn(defaults, metadata.title)
    ? defaults[metadata.title as keyof typeof defaults][locale] : undefined;
  const title = customTitle ?? (typeof metadata.title === 'string' ? publicCopy(locale, metadata.title) : metadata.title);
  const summaries = {
    'Surprise yourself by visiting it': {
      en: 'Explore the Venice Art Mask Factory in Shkodër, Albania. See the collection of Venetian masks and find the workshop on the map.',
      it: 'Scopri la Venice Art Mask Factory a Scutari, in Albania. Esplora la collezione di maschere veneziane e trova il laboratorio sulla mappa.',
      de: 'Entdecke die venezianischen Masken der Venice Art Mask Factory in Shkodra, Albanien. Die Karte zeigt den Weg zur Werkstatt.',
      es: 'Descubre la colección de máscaras venecianas de la Venice Art Mask Factory en Shkodra, Albania, y localiza el taller en el mapa.',
    },
    'Marubi National Museum of Photography': {
      en: 'Find the Marubi National Museum on Rruga Kolë Idromeno in Shkodër and discover how the Marubi studio documented life in Albania through photography.',
      it: 'Trova il Museo Marubi in Rruga Kolë Idromeno a Scutari e scopri come lo studio Marubi ha raccontato la vita in Albania attraverso la fotografia.',
      de: 'Finde das Marubi-Museum in der Rruga Kolë Idromeno in Shkodra und erfahre, wie das Fotostudio Marubi das Leben in Albanien dokumentierte.',
      es: 'Localiza el Museo Marubi en Rruga Kolë Idromeno, Shkodra, y descubre cómo el estudio Marubi documentó la vida en Albania a través de la fotografía.',
    },
    'Discover published visitor guides to Shkodra and its surroundings.': {
      en: 'Plan a day in Shkodër with local guides to Rozafa Castle, Mesi Bridge, the historic centre, the Marubi photography museum and the lakeside village of Shirokë.',
      it: 'Organizza una giornata a Scutari tra il castello di Rozafa, il ponte di Mes, il centro storico, il museo Marubi e il lungolago di Shirokë.',
      de: 'Entdecke Shkodra an einem Tag mit Tipps zur Burg Rozafa, zur Brücke von Mes, zur Altstadt, zum Marubi-Museum und zum Seeufer in Shirokë.',
      es: 'Planifica un día en Shkodra con guías del castillo de Rozafa, el puente de Mes, el casco antiguo, el museo Marubi y el paseo junto al lago en Shirokë.',
    },
    'Explore Shiroka on Lake Shkodra, with lakeside views and practical information for planning your sightseeing visit.': {
      en: 'Find Shirokë (Shiroka) on the map and explore the Lake Shkodra promenade, lakeside cafés, cycling spots and restaurants serving local fish.',
      it: 'Trova Shirokë sulla mappa e scopri il lungolago di Scutari, i caffè, le passeggiate in bicicletta e i ristoranti di pesce locale.',
      de: 'Finde Shirokë auf der Karte und entdecke die Promenade am Skutarisee, Cafés am Wasser, Radtouren und Restaurants mit Fisch aus dem See.',
      es: 'Localiza Shirokë en el mapa y descubre el paseo junto al lago de Shkodra, sus cafés, rutas en bici y restaurantes de pescado local.',
    },
    'Discover Mesi Bridge near Shkodra, an Ottoman stone bridge on the sightseeing route. Read the guide and plan your visit.': {
      en: 'Find Mesi Bridge on the map near Shkodër, Albania. Learn how its 18th-century Ottoman stone arches cross the Kir River and what to see on your visit.',
      it: 'Trova il ponte di Mes sulla mappa vicino a Scutari e scopri la storia degli archi in pietra di epoca ottomana sul fiume Kir.',
      de: 'Finde die Brücke von Mes bei Shkodra auf der Karte und erfahre mehr über ihre osmanischen Steinbögen aus dem 18. Jahrhundert über dem Kir.',
      es: 'Localiza el puente de Mes cerca de Shkodra y descubre la historia de sus arcos otomanos de piedra del siglo XVIII sobre el río Kir.',
    },
  };
  const summary = typeof metadata.description === 'string' && Object.hasOwn(summaries, metadata.description)
    ? summaries[metadata.description as keyof typeof summaries][locale] : undefined;
  const description = summary ?? (typeof metadata.description === 'string' ? publicCopy(locale, metadata.description) : metadata.description);
  const canonical = metadata.alternates?.canonical;
  const original = typeof canonical === 'string' || canonical instanceof URL ? new URL(canonical) : null;
  const url = original ? new URL(localizedPath(original.pathname, locale), original.origin).href : undefined;
  let fallbackImages: { url: string; alt: string }[] | undefined;
  if (original && ['/contact', '/privacy-policy', '/terms-and-conditions'].includes(original.pathname)
      && !metadata.openGraph?.images) {
    const { content, published } = await getWebsitePublication();
    const image = content['hero.desktop'] || content['seo.image'];
    if (published && image) {
      fallbackImages = [{ url: new URL(image, original.origin).href,
        alt: publicCopy(locale, content['hero.desktop'] ? content['hero.alt'] : content['seo.alt']) }];
    }
  }
  const textFields = (source: { title?: unknown; description?: unknown }) => ({
    ...(typeof source.title === 'string' && { title: source.title === metadata.title && customTitle ? customTitle : publicCopy(locale, source.title) }),
    ...(typeof source.description === 'string' && { description: source.description === metadata.description && summary ? summary : publicCopy(locale, source.description) }),
  });
  return {
    ...metadata, title, description,
    ...(original && { metadataBase: new URL(original.origin) }),
    ...(url && { alternates: { ...metadata.alternates, canonical: url,
      ...(original && typeof metadata.robots === 'object' && metadata.robots?.index && { languages: languageAlternates(original) }),
    } }),
    ...(metadata.openGraph && { openGraph: {
      ...metadata.openGraph, ...(fallbackImages && { images: fallbackImages }), ...textFields(metadata.openGraph), url, locale: { en: 'en_GB', it: 'it_IT', de: 'de_DE', es: 'es_ES' }[locale],
    } }),
    ...(metadata.twitter && { twitter: { ...metadata.twitter, ...textFields(metadata.twitter) } }),
  };
}
