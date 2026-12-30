import { blankDestination, type DestinationPlace } from '../content/destinations';
import { guideStories } from '../content/public-locales/guide-stories';
import { initialWebsiteContent, websitePlaces } from '../content/website-schema';
import { showTourSamples } from './tours';

// Editorial samples only. Never substitute for a failed publication or a missing database record.
export function sampleGuides(env: NodeJS.ProcessEnv = process.env): DestinationPlace[] {
  if (!showTourSamples(env) || env.PUBLIC_OPERATOR_ID) return [];
  return websitePlaces(initialWebsiteContent).flatMap(place => {
    if (!Object.hasOwn(guideStories, place.id)) return [];
    const slug = place.id as keyof typeof guideStories;
    return [{
      ...blankDestination, ...place, slug, recordId: 'sample-' + slug, aliases: [],
      link: '/explore/' + slug, guidePublished: true, detail: '',
      story: guideStories[slug],
      seoTitle: slug === 'bridge' ? 'Mesi Bridge near Shkodra | Sightseeing Shkodra' : place.name,
      seoDescription: slug === 'bridge'
        ? 'Discover Mesi Bridge near Shkodra, an Ottoman stone bridge on the sightseeing route. Read the guide and plan your visit.'
        : place.text,
    }];
  });
}
