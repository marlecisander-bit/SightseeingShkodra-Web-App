import type { RouteStop } from '@/modules/tracking/route-itinerary';
import { StopPortrait } from './stop-portrait';
import styles from './homepage-stop-portraits.module.css';

export function HomepageStopPortraits({ stops }: { stops: RouteStop[] }) {
  return <div className="p-container">
    <ol className={styles.stops} aria-label="Itinerary stops">
      {stops.map((stop, index) => (
        <li key={stop.id}>
          <StopPortrait compact unoptimized number={index + 1} name={stop.name}
            image={stop.design?.photoUrl} color={stop.design?.color} />
        </li>
      ))}
    </ol>
  </div>;
}
