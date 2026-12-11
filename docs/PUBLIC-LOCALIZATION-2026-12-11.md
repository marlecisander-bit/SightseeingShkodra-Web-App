# Public website localization

English remains the default at the original URLs. Italian, German and Spanish use the public prefixes `/it`, `/de` and `/es`. Only the routes below accept those prefixes. Existing English links remain valid.

| Public route | Locale behavior |
| --- | --- |
| `/` | Homepage, experience cards, review controls, partner copy and public navigation |
| `/route` | Native Leaflet map, stops, tracking messages, directions and departures |
| `/live`, `/tour` | Redirect to the equivalent localized Route page |
| `/book` | Product selection, date and passenger controls, contact form, review and confirmation |
| `/booking/manage` | Private booking link, changes and cancellation. Excluded from indexing. |
| `/explore`, `/explore/[slug]` | Destination listing and seven published visitor guides. Slugs and legacy aliases retain their existing meanings. |
| `/faq` | Published questions and answers, current ticket validity |
| `/privacy-policy`, `/terms-and-conditions` | Published legal copy, translated line by line |
| `/credits`, `/your-day` | Public photo credits and sample ticket |
| Contact | Public contact and WhatsApp labels. There is no standalone contact page. |

## Translation ownership

The prior website displayed an English badge and had no enabled locale routing, dictionary or locale-specific fields in the website, product, destination or map CMS. The frontend retains published records as the source of truth. New translations live in `src/modules/content/public-locales/interface-copy.ts` for interface and status text, `editorial-copy.ts` for published website and guide copy, and `legal-copy.ts` for the legal text. Each entry maps the English source to Italian, German and Spanish. Updates require adding the new published wording and translations, so an edited policy or description displays its new English text until the matching translation is reviewed.

Names, dates, ticket conditions, schedule IDs, prices, currencies, booking credentials and map version selection are derived from their existing data. The selector updates the URL, page language, available title and description translations and public links in place. It preserves the mounted booking flow and Leaflet map. Server responses use the URL locale for page language, titles, canonical URLs and indexable hreflang alternates. Preview retains noindex and booking management stays private.

The public website uses the native map. The old iframe is reachable only through legacy or development components with no active public caller. No companion changes are needed for the public routes inventoried here.

## English fallback

- Guest review quotations stay in the original language with their source links. Names, business names, addresses and image filenames also retain their source spelling where appropriate.
- Newly edited or unmatched operator-authored copy falls back to English. This includes unpublished dictionary entries for custom amenity descriptions, seasonal notices, meeting instructions, booking offer labels, map POI descriptions, image alt text and custom SEO text. The current published main tour descriptions, FAQ answers, visitor guide body copy and legal policies have dictionary entries.
- Third-party Google Maps, OpenStreetMap, WhatsApp and review destinations own their own language. The website translates its buttons and tracking presentation.

## Verification

The optimized build ran as a [local Preview](http://127.0.0.1:4594/it) with a loopback fixture, communications disabled, no indexing and no production credentials. Thirty-three localized page requests returned HTTP 200 with the expected language, title and noindex. Localized Live redirected to Route, and a prefixed admin path returned 404.

Chrome exercised all three locales at 390 and 1440 px. Home, Booking and Route stayed within the viewport, and the native map displayed a localized stationary status. Switching languages kept the open map panel, map DOM instance, fragment, booking input and product query. A simulated hold retained contact details across German-to-Spanish switching, submitted exactly one simulated confirmation and showed a localized management link with its token still in the fragment. The booking dialog also retained its instance across an Italian-to-German switch and preserved the German URL after closing.

Scoped lint, TypeScript, optimized build and all 32 focused integration tests passed. The component suite passed 203 of 205 tests. Two tests in the pre-existing working tree failed outside this change: an admin booking-filter wording mismatch and an Operations badge migration fixture missing `public.operations_devices`. The combined test command stops at those component failures.

Hosted Vercel Preview and production deployment are pending. No push, production credentials, real reservations or emails were used.
