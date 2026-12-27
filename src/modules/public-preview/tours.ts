// No catalog fallback on production, development or a database-backed preview.
export function showTourSamples(env: NodeJS.ProcessEnv = process.env) {
  return env.VERCEL_ENV === 'preview' && env.APP_ENV !== 'production' &&
    !env.NEXT_PUBLIC_SUPABASE_URL && !env.SUPABASE_SECRET_KEY &&
    !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && env.SITE_INDEXING_ENABLED !== 'true';
}
