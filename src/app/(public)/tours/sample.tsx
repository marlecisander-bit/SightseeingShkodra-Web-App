import { notFound } from 'next/navigation';
import { Media } from '@/components/public/ui';
import { PublicLink as Link, PublicText as T } from '@/components/public/public-locale';
import { sampleTourCopy } from '@/modules/content/tours';
import { showTourSamples } from '@/modules/public-preview/tours';
import styles from './[[...path]]/tours.module.css';

// A visual proof only. Never create product records, simulated fares or booking URLs.
export function SampleTours({href='/tours'}:{href?:string}) {
  if (!showTourSamples()) notFound();
  const detail = sampleTourCopy.find(tour=>tour.path===href);
  return <main id="main-content" className={`p-container p-section ${styles.page}`}>
    <aside className={styles.notice}><T text="Preview · Sample tours only. Booking is disabled."/></aside>
    {detail && <Link href="/tours">← <T text="Compare Shkodra tours"/></Link>}
    <h1><T text={detail?.full ?? 'Compare Shkodra tours'}/></h1>
    <SampleCards href={href}/>
  </main>;
}

export function SampleCards({href}:{href?:string}) {
  if (!showTourSamples()) notFound();
  const detail = sampleTourCopy.find(tour=>tour.path===href);
  return <div className={styles.grid}>
      {sampleTourCopy.filter(tour=>!detail || tour===detail).map((tour,i)=>
        <article key={tour.path}>
          <Media src={tour===sampleTourCopy[0]?'/images/lake.webp':'/images/castle.webp'}
            alt="" priority={i===0} sizes="(max-width: 760px) 94vw, 560px"/>
          <div className={styles.body}>
            {!detail && <h2><Link href={tour.path}><T text={tour.full}/></Link></h2>}
            <p><T text={tour.summary}/></p>
            {!detail && <Link className={styles.action} href={tour.path}><T text="View tour details"/> →</Link>}
          </div>
        </article>)}
    </div>;
}

export function SampleOffers(){
  return <section className={styles.sampleOffers}>
    <aside className={styles.notice}><T text="Preview · Sample tours only. Booking is disabled."/></aside>
    <SampleCards/>
  </section>;
}
