# Sightseeing Shkodra web app

Permanent working folder: `/Users/aleksandermarleci/Desktop/Projects Dev/SightseeingShkodra-Web-App-canonical`. Use branches here; see [working-folder audit](docs/PERMANENT-WORKING-FOLDER-2026-10-31.md) and [AGENTS.md](AGENTS.md).

Fresh Next.js App Router and TypeScript project following Roadmap V4 and the user-approved decision to build without legacy imports.

## Run locally

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev` and open http://localhost:3000. The application includes public booking and an authenticated admin workspace.

Use an isolated development environment. Copy `.env.example` to `.env.local` when configuring integrations. Run `npm run check` for lint, type checking and a production build. Run `npm start` after building to serve the production build locally.

## Project references

- [Roadmap V4](docs/SIGHTSEEING_SHKODRA_ROADMAP_V4.md)
- [Approved amendments](docs/DECISIONS.md)
- [Phase status](docs/PHASE_STATUS.md)
- [Architecture and environments](docs/ARCHITECTURE.md)
- [Original document](docs/source/Sightseeing_Shkodra_Platform_Rebuild_Roadmap_v4_Execution_Edition.docx)

See the phase status for current implementation and outstanding acceptance checks.


Booking email setup and verification: [Resend booking emails](docs/BOOKING-EMAILS.md). Delivery is disabled by default. `npm run emails:preview` exports six synthetic HTML/text examples without sending mail.

## Deployment

Vercel is the official host; production branch `main`, public site `www.sightseeingshkodra.com`, with legacy `.app` aliases and route-specific redirects. Supabase and Resend remain the backend and email provider. Follow [DEPLOYMENT.md](DEPLOYMENT.md) for Production, isolated Preview, and local Development configuration. The 8 October audit observed active Supabase Cron delivery to protected Vercel workers; see DEPLOYMENT.md for current evidence and the earlier disabled-delivery decision. No activation or cloud change is authorized by local maintenance. The legacy main Netlify URL returns 404 and is not a verified fallback; the independent Live Map remains external.

Mac setup, private isolated configuration and safe Git workflow: [Development guide](docs/DEVELOPMENT.md).


See [architecture and testing](docs/ARCHITECTURE.md) for browser checks, dependency audits and release validation. Follow [database recovery](docs/RECOVERY.md) for backup verification and isolated restore exercises.
