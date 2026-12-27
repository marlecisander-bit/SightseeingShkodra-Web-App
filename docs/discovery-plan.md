# Discovery audit and plan

Baseline main f59621c, Vercel production dpl_EtTst8LYKJoNZnoLidxfk4UHKzYf. All 60 sitemap pages returned 200 with a single H1 and matching canonical. No dedicated experiences. Existing homepage tagline works. The itinerary heading joins words. Old names appear in catalog content. Day ticket is paused but carries selected_departure and 120 minutes. Treat this as a configuration discrepancy requiring operator review before activation.

1. Keep the public RPC, booking IDs, payment, mail, Supabase, GPS, route assignment and publishing controls intact. Map only known slugs to editorial names. Preserve the retired /tour redirect.
2. Link localized comparisons and details from home. Include only enabled public cards. Reuse booking links and seasonal status. Never publish static fares, calendars or routes.
3. Extend sitemap and locale handling, connect trip entities to the operator, verify isolation, test and submit for review.
4. Defer claims, third-party changes and production release pending evidence and approval.
