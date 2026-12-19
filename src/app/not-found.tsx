import Link from 'next/link';
import { BrandLogo } from '@/components/public/brand-logo';
import { requestPublicLocale } from '@/modules/content/public-locales/metadata';
import { localizedPath } from '@/modules/content/public-locales/routing';
import { publicCopy } from '@/modules/content/public-locales/copy';
import styles from './recovery.module.css';

export default async function NotFound() {
  const locale = await requestPublicLocale();
  return <main id="main-content" className={styles.recovery}>
    <BrandLogo />
    <p>404</p>
    <h1>{publicCopy(locale, 'Page not found')}</h1>
    <nav>
      {[['/', 'Home'], ['/explore', 'Explore Shkodra'], ['/book', 'Book your experience']].map(([path, label]) =>
        <Link key={path} href={localizedPath(path, locale)}>{publicCopy(locale, label)}</Link>)}
    </nav>
  </main>;
}
