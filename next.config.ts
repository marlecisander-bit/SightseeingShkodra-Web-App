import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Send descriptions and canonical links in the initial head, even on dynamic pages.
  htmlLimitedBots: /.*/,
  poweredByHeader: false,
  async redirects() {
    // Exact retired public entry points only; never match customer/token routes.
    return [
      // Public marketing only. Transactional/customer/auth/API routes retain their origin.
      ...["sightseeingshkodra.app", "www.sightseeingshkodra.app"].flatMap(host => [
        ...["/", "/book", "/route", "/explore", "/explore/:slug", "/faq", "/privacy-policy", "/terms-and-conditions", "/live", "/credits"].map(source => ({
          source, destination: `https://www.sightseeingshkodra.com${source}`, permanent: true,
          has: [{type: "host" as const, value: host.replaceAll(".", "\\.")}],
        })),
        ...[{source:"/tickets",path:"/book"},{source:"/tour",path:"/book"},{source:"/mes-bridge-shkodra",path:"/explore/bridge"}].map(({source,path}) => ({
          source, destination: `https://www.sightseeingshkodra.com${path}`, permanent: true,
          has: [{type:"host" as const,value:host.replaceAll(".","\\.")}],
        })),
      ]),
      { source: "/tickets", destination: "/book", permanent: true },
      { source: "/mes-bridge-shkodra", destination: "/explore/bridge", permanent: true },
      // Retired travel guides with a current destination covering the same subject.
      { source: "/travel-guide", destination: "/explore", permanent: true },
      { source: "/shiroke-lake-shkodra", destination: "/explore/lake", permanent: true },
      { source: "/rozafa-castle-shkodra", destination: "/explore/castle", permanent: true },
      { source: "/the-stone-queen-rozafa-castle-and-the-legend-of-the-living-wall", destination: "/explore/castle", permanent: true },
      { source: "/shkodra-historical-center", destination: "/explore/centre", permanent: true },
      { source: "/shkodra-a-symphony-of-faith-and-harmony-discover-local-culture", destination: "/explore/centre", permanent: true },
      { source: "/behind-the-gold-leaf-the-venetian-soul-of-shkodra", destination: "/explore/venetian-mask-factory", permanent: true },
      { source: "/unlocking-the-past-shkodras-essential-museums", destination: "/explore/marubi-national-museum-of-photography", permanent: true },
      { source: "/mappa_percorso", destination: "/it/route", permanent: true },
      { source: "/the-stone-backbone-of-history-unveiling-the-secrets-of-ura-e-mesit", destination: "/explore/bridge", permanent: true },
      // Preserve the existing www.app alias contract for every nonmarketing path.
      { source: "/:path*", destination: "https://sightseeingshkodra.app/:path*", permanent: false, has: [{type: "host", value: "www\\.sightseeingshkodra\\.app"}] },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      // Limit device policy to marketing documents. Staff QR and driver workflows
      // have separate camera and location requirements.
      ...['/', '/book', '/contact', '/explore', '/explore/:slug', '/faq', '/route'].flatMap(path =>
        ['', '/it', '/de', '/es'].map(prefix => ({
          source: prefix && path === '/' ? prefix : prefix + path,
          has: [{ type: 'host' as const, value: '(?:(?:www\\.)?sightseeingshkodra\\.com|127\\.0\\.0\\.1|localhost)' }],
          headers: [
            { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
            { key: 'Content-Security-Policy-Report-Only', value: "base-uri 'self'; object-src 'none'; form-action 'self'" },
          ],
        }))),
      ...['/admin/:path*', '/auth/:path*', '/api/:path*', '/booking/:path*', '/dev/:path*', '/your-day', '/credits']
        .map(source => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] })),
      {
        source: '/admin/:operatorId/website-preview',
        headers: [{ key: 'Content-Security-Policy', value: "connect-src 'none'; frame-src 'none'; form-action 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" }],
      },
      {
        source: '/admin/:operatorId/live-map/workspace',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/admin/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
    ];
  },
  images: {
    // Retain the default small widths and bridge the jump from 384 to 640
    // for high-density stop portraits and tour cards.
    // Fill the gap between laptop and full HD for the full-width hero.
    deviceSizes: [640, 672, 750, 828, 1080, 1200, 1366, 1440, 1600, 1920, 2048, 3840],
    imageSizes: [32, 48, 64, 96, 128, 256, 384, 480, 544],
    qualities: [75, 85], formats: ["image/avif", "image/webp"], remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/website-media/**", search: "" }] },
  experimental: {
    // Separate map, booking and admin styles while keeping common rules shared.
    cssChunking: { type: 'graph', requestCost: 8000 },
    serverActions: { bodySizeLimit: "9mb" } },
};

export default nextConfig;
