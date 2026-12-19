'use client';

import { Component, lazy, Suspense, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import type { Coordinate } from '@/modules/tracking/published-map';
import { PublicText } from './public-locale';
import styles from './route-explorer.module.css';

type MapProps = ComponentProps<typeof import('./route-explorer-map').default>;

// A static script can paint the visible basemap while the React bundle loads.
// Route values are numeric data attributes only. Shadow DOM keeps the temporary
// images separate from React's hydration tree. Client navigation skips this step.
const denseMapMedia = '(min-resolution: 1.5dppx) and (max-width: 768px) and (max-height: 1024px)';

export const paintMap = `(() => {
    const host = document.currentScript.parentElement.querySelector('[data-bounds]');
    if (!host || host.nextElementSibling || !host.dataset.bounds) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (w <= 88 || h <= 78) return;
    const [south, west, north, east] = host.dataset.bounds.split(',').map(Number);
    const x = lng => (lng + 180) / 360;
    const y = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
    const dx = x(east) - x(west), dy = y(south) - y(north);
    // Match fitBounds padding [44,30], [44,48], zoomSnap .25 and maxZoom 15.
    const fit = Math.log2(Math.min((w-88)/dx, (h-78)/dy) / 256);
    const zoom = Math.max(3, Math.min(15, Math.floor(Math.round(fit*400)/100)/4));
    const z = Math.round(zoom), scale = 2 ** (zoom-z), world = 256 * 2 ** z;
    // Keep the projection in CSS pixels. Each dense tile covers half the usual span.
    const dense = matchMedia('${denseMapMedia}').matches;
    const step = dense ? 128 : 256, level = dense ? z+1 : z;
    const cx = (x(west)+x(east))*world/2, cy = (y(south)+y(north))*world/2 + 9/scale;
    const left = Math.floor((Math.floor(cx)-w/(2*scale))/step);
    const top = Math.floor((Math.floor(cy)-h/(2*scale))/step);
    const right = Math.ceil((Math.floor(cx)+w/(2*scale))/step);
    const bottom = Math.ceil((Math.floor(cy)+h/(2*scale))/step);
    if (!(left >= 0 && top >= 0 && right <= 2**level && bottom <= 2**level)) return;
    const root = host.attachShadow({mode:'open'});
    const layer = document.createElement('div');
    layer.dataset.view = [w,h,zoom,cx,cy].join(',');
    layer.style.cssText = 'position:absolute;inset:0;transform-origin:0 0;transform:scale('+scale+')';
    root.append(layer);
    for (let i=left; i<right; i++) for (let j=top; j<bottom; j++) {
      const name = 'tile-'+level+'-'+i+'-'+j;
      const source = host.querySelector('picture[slot="'+name+'"] source');
      const position = 'position:absolute;max-width:none;left:'+(i*step-cx+w/(2*scale))+'px;top:'+(j*step-cy+h/(2*scale))+'px';
      if (source && matchMedia(source.media).matches) {
        const slot = document.createElement('slot');
        slot.name = name;
        slot.style.cssText = 'display:block;width:256px;height:256px;'+position;
        layer.append(slot);
        continue;
      }
      const tile = new Image(step,step);
      tile.alt = '';
      tile.fetchPriority = Math.abs((i+.5)*step-cx)<256 && Math.abs((j+.5)*step-cy)<256 ? 'high' : 'low';
      tile.referrerPolicy = 'strict-origin';
      tile.style.cssText = position;
      tile.src = 'https://tile.openstreetmap.org/'+level+'/'+i+'/'+j+'.png';
      layer.append(tile);
    }
    const credit = document.createElement('a');
    credit.href = 'https://www.openstreetmap.org/copyright';
    credit.textContent = '© OpenStreetMap contributors';
    credit.style.cssText = 'pointer-events:auto;position:absolute;bottom:5px;left:8px;background:white;font:12px sans-serif;padding:2px 7px;border-radius:10px';
    root.append(credit);
})();`;

// Expose only tiles guaranteed to be in the center of a portrait phone's
// fitted map. The browser can discover these before CSS establishes the grid.
function phoneCenter(south: number, west: number, north: number, east: number) {
  const dx = (east - west) / 360;
  if (!(dx > 0 && north > south)) return null;
  const mercator = (lat: number) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
  const z = Math.round(Math.log2((390 - 88) / (256 * dx)));
  if (z < 3 || z > 15) return null;
  const world = 256 * 2 ** z;
  const minWidth = Math.max(320, Math.ceil(dx * world / Math.SQRT2 + 89));
  const maxWidth = Math.min(520, Math.floor(dx * world * Math.SQRT2 + 86));
  // Allow 360px for navigation, safe areas, service notices and the controls.
  const minHeight = Math.max(680, Math.ceil((mercator(south) - mercator(north)) * world / Math.SQRT2 + 440));
  const media = `(min-width: ${minWidth}px) and (max-width: ${maxWidth}px) and (min-height: ${minHeight}px)`;
  const cx = ((west + east) / 2 + 180) / 360 * world;
  const cy = (mercator(south) + mercator(north)) * world / 2;
  const radius = Math.floor(Math.min(minWidth / 2, (minHeight - 360) / 2 - 9) / 2 ** 0.25) - 2;
  const tiles = [];
  for (const step of [256, 128]) {
    const dense = step === 128;
    const level = dense ? z + 1 : z;
    const query = media + (dense ? ' and ' + denseMapMedia : ' and ((resolution < 1.5dppx) or (height > 1024px))');
    for (let x = Math.floor((cx-radius)/step); x <= Math.floor((cx+radius)/step); x++) {
      for (let y = Math.floor((cy-radius)/step); y <= Math.floor((cy+radius)/step); y++) {
        const name = `tile-${level}-${x}-${y}`;
        tiles.push(<picture key={name} slot={name}>
          <source media={query} srcSet={`https://tile.openstreetmap.org/${level}/${x}/${y}.png`} />
          {/* Leaflet reuses these exact image elements on pan and zoom. */}
          <img width={step} height={step} alt="" fetchPriority="high" referrerPolicy="strict-origin"
            style={{display:'block',maxWidth:'none'}} src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" />
        </picture>);
      }
    }
  }
  return tiles;
}

function InitialMap({routes, stops, pois, boarding}: MapProps) {
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  function include([lat, lng]: Coordinate) {
    south = Math.min(south, lat); north = Math.max(north, lat);
    west = Math.min(west, lng); east = Math.max(east, lng);
  }
  for (const route of routes) for (const line of route.lines) line.forEach(include);
  for (const stop of stops) if (stop.coordinate) include(stop.coordinate);
  for (const poi of pois) include(poi.coordinate);
  if (boarding?.coordinate) include(boarding.coordinate);
  const bounds = [south, west, north, east];
  return <div data-bounds={bounds.every(Number.isFinite) ? bounds.join(',') : undefined}
    style={{position:'absolute', inset:0, overflow:'hidden', pointerEvents:'none'}}>
    <p className={styles.loading} style={{height:"100%"}} role="status"><PublicText text={"Loading map…"}/></p>
    {phoneCenter(south, west, north, east)}
  </div>;
}

// The initial basemap stays visible while the browser fetches Leaflet.
const InteractiveMap = lazy(() => import('./route-explorer-map'));

export function Map(props: MapProps) {
  const [ready, setReady] = useState(false);
  const [adopted, setAdopted] = useState(false);
  useEffect(() => {
    const task = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(task);
  }, []);
  return <>
    {!adopted && <InitialMap {...props} />}
    {ready && <Suspense fallback={null}><InteractiveMap {...props} denseMapMedia={denseMapMedia} onTilesAdopted={setAdopted} /></Suspense>}
  </>;
}

export class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <p className={styles.loading} style={{height:"100%"}} role="status"><PublicText text={"The map is temporarily unavailable. Stops and departures are still available below."}/></p> : this.props.children;
  }
}

