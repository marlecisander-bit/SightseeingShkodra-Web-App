'use client';

import { usePublicCopy, usePublicLocale } from '@/components/public/public-locale';
import { publicCopy, formatPublicCopy } from '@/modules/content/public-locales/copy';
import { useEffect, useMemo, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as L from 'leaflet';
import { getImageProps } from 'next/image';
import { safeWebsiteImage } from '@/modules/content/website-schema';
import 'leaflet/dist/leaflet.css';
import '../../../public/live-map-workspace/css/stop-design.css';
import type { Position } from '@/modules/tracking/positions';
import type { Coordinate, PublishedMap, StopDesign } from '@/modules/tracking/published-map';
import { routeVehicleDirection, type RouteBoarding, type RouteStop } from '@/modules/tracking/route-itinerary';
import { directedRouteLines } from '@/modules/tracking/route-direction';
import styles from './route-explorer.module.css';

// Project only the display point, in local metres, independently of map zoom.
function routeDisplayPoint(position: Coordinate, routes: PublishedMap['routes']): Coordinate {
  const [lat, lng] = position;
  const east = 111320 * Math.cos(lat * Math.PI / 180);
  let best = 60 ** 2;
  let result = position;
  for (const route of routes) for (const line of route.lines) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1];
      const [c, d] = line[i];
      const dx = (d - b) * east, dy = (c - a) * 111320;
      const x = (lng - b) * east, y = (lat - a) * 111320;
      const lengthSquared = dx * dx + dy * dy;
      if (!lengthSquared) continue;
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared));
      const distanceSquared = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (distanceSquared < best) {
        best = distanceSquared;
        result = [a + t * (c - a), b + t * (d - b)];
      }
    }
  }
  return result;
}

type Props = {
  routes: PublishedMap['routes']; stops: RouteStop[]; pois: PublishedMap['points']; boarding: RouteBoarding | null;
  vehicle: Position | null; lastKnownVehicle: Position | null; findVehicle: number; followingVan: boolean; onManualView: () => void; selected: string | null; reset: number;
  visitor: { coordinate: Coordinate; accuracy: number } | null; centerVisitor: boolean; locationTarget?: Coordinate;
  onSelect: (id: string) => void;
  stopPopup?: ReactNode;
  denseMapMedia?: string;
  onTilesAdopted?: (started: boolean) => void;
  onDismissStop?: () => void;
  attachStopNames?: boolean;
  showRouteDirection?: boolean;
  numberedStops?: boolean;
  progress?: {id:string;state?:string;returning:boolean}[];
  parkedAt?: Coordinate;
};

function mapObstacles(canvas: HTMLElement) {
  const workspace = canvas.closest('[data-route-explorer]');
  return [...workspace?.querySelectorAll('[data-map-obstacle]') ?? []].map(node => node.getBoundingClientRect());
}

function keepVisible(instance: L.Map, coordinate: L.LatLngExpression, padding: number) {
  const canvas = instance.getContainer();
  const rect = canvas.getBoundingClientRect();
  const size = instance.getSize();
  const original = instance.latLngToContainerPoint(coordinate);
  const clamp = (x: number, y: number) => L.point(
    Math.max(padding, Math.min(size.x - padding, x)),
    Math.max(padding, Math.min(size.y - padding - 16, y)),
  );
  const obstacles = mapObstacles(canvas).filter(box =>
    box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top,
  );
  const xs = [original.x, ...obstacles.flatMap(box => [
    box.left - rect.left - padding - 2, box.right - rect.left + padding + 2,
  ])];
  const ys = [original.y, ...obstacles.flatMap(box => [
    box.top - rect.top - padding - 2, box.bottom - rect.top + padding + 2,
  ])];
  const candidates = xs.flatMap(x => ys.map(y => clamp(x, y)));
  const best = candidates.filter(point => !obstacles.some(box =>
    rect.left + point.x + padding > box.left && rect.left + point.x - padding < box.right &&
    rect.top + point.y + padding > box.top && rect.top + point.y - padding < box.bottom,
  )).sort((a, b) => a.distanceTo(original) - b.distanceTo(original))[0] ?? candidates[0];
  if (!best.equals(original)) instance.panBy(original.subtract(best), { animate: false });
}

const followZoom = 16;
const initialCenter: Coordinate = [42.069, 19.512];
const tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
// Stop photos cover a square frame and lose horizontal pixels to the crop.
const stopPhotoSizes = '80px';
const selectedStopPhotoSizes = '120px';
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function RouteExplorerMap({ routes, stops, pois, boarding, vehicle, lastKnownVehicle, findVehicle, followingVan, onManualView, selected, reset, visitor, centerVisitor, locationTarget, onSelect, stopPopup, denseMapMedia, onTilesAdopted, onDismissStop, attachStopNames = false, showRouteDirection = false, numberedStops = false, progress, parkedAt }: Props) {
  const [popupHost] = useState(() => document.createElement('div'));
  const popupId = stopPopup ? selected : null;
  const dismissStop = useEffectEvent(() => onDismissStop?.());
  const publicT = usePublicCopy();
  const locale = usePublicLocale();
  const surface = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const pins = useRef(new Map<string, L.Marker>());
  const labels = useRef(new Map<string, { label: HTMLSpanElement; name: string; title: string; number: string; poi: boolean }>());
  const van = useRef<L.Marker | null>(null);
  const vanDirection = useRef<ReturnType<typeof routeVehicleDirection> | null>(null);
  const lastFit = useRef<number | null>(null);
  const lastFind = useRef(0);
  const displayed = vehicle ?? lastKnownVehicle;
  const vanPoint = useMemo(() => displayed
    ? routeDisplayPoint(parkedAt ?? [displayed.lat, displayed.lng], routes)
    : null, [displayed, parkedAt, routes]);
  const vehicleLat = vanPoint?.[0];
  const vehicleLng = vanPoint?.[1];
  const dockPoint = parkedAt ? vanPoint : null;
  const targetLat = locationTarget?.[0];
  const targetLng = locationTarget?.[1];
  const overview = useRef(true);
  function manual() { overview.current=false; onManualView(); }
  const manualView = useEffectEvent(manual);
  const choose = useEffectEvent((id: string) => onSelect(id));

  const placeLabels = useEffectEvent(() => {
    // Numbered stops hide all captions until a marker is selected.
    if (numberedStops && !selected) return;
    const canvas = surface.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    const priority = (id: string) => (id === selected ? 2 : 0) + (id === 'boarding' ? 1 : 0);
    const markers = [...pins.current].sort(([a], [b]) => priority(b) - priority(a));
    const symbols = markers.flatMap(([, marker]) => {
      const element = marker.getElement();
      return (element?.querySelector('.stop-portrait') ?? element)?.getBoundingClientRect() ?? [];
    });
    const obstacles = [
      ...symbols,
      ...Array.from(canvas.querySelectorAll('[data-van-icon][data-docked]'), icon => icon.getBoundingClientRect()),
      ...Array.from(canvas.querySelectorAll('[data-attached-stop-name]'), label => label.getBoundingClientRect()),
      ...mapObstacles(canvas),
    ];
    for (const [id, marker] of markers) {
      if (numberedStops && id !== selected) continue;
      const caption = marker.getElement()?.querySelector<HTMLElement>('[data-map-caption]');
      if (!caption) continue;
      caption.style.visibility = 'hidden';
      const placements = id === 'boarding' ? ['above', 'right', 'left', 'below'] : ['below', 'right', 'left'];
      for (const placement of placements) {
        caption.dataset.placement = placement;
        const box = caption.getBoundingClientRect();
        if (box.left < bounds.left + 4 || box.right > bounds.right - 4 ||
            box.top < bounds.top + 4 || box.bottom > bounds.bottom - 18 ||
            obstacles.some(other => box.left < other.right + 2 && box.right > other.left - 2 &&
              box.top < other.bottom + 2 && box.bottom > other.top - 2)) continue;
        caption.style.visibility = 'visible';
        obstacles.push(box);
        break;
      }
    }
  });

  useEffect(() => {
    if (!surface.current) return;
    const instance = L.map(surface.current, {
      scrollWheelZoom: true, zoomControl: false, zoomAnimation: false, zoomSnap: 0.25, minZoom: 3,
    }).setView(initialCenter, 13);
    map.current = instance;
    instance.on('dragstart', manualView);
    instance.createPane('tourVehicle').style.zIndex = '625';
    instance.createPane('tourVisitor').style.zIndex = '624';
    instance.on('moveend resize', placeLabels);
    const observer = new ResizeObserver(() => { instance.invalidateSize({ animate: false }); placeLabels(); });
    observer.observe(surface.current);
    return () => { observer.disconnect(); instance.remove(); map.current = null; van.current = null; lastFit.current = null; };
  }, []);

  // Set the final zoom and request visible tiles before drawing arrows and pins.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    if (lastFit.current !== reset) overview.current = true;
    let frame = 0;
    function fit() {
      if (!instance || !overview.current) return;
      instance.invalidateSize({ animate: false });
      const bounds = L.latLngBounds([...routes.flatMap(route => route.lines.flat()), ...stops.flatMap(stop => stop.coordinate ? [stop.coordinate] : []),
        ...pois.map(poi => poi.coordinate), ...(boarding?.coordinate ? [boarding.coordinate] : [])]);
      const size = instance.getSize();
      const top = Math.min(66, size.y * .18);
      const bottom = Math.min(size.x > 760 ? 140 : 94, size.y * .26);
      if (!bounds.isValid()) return;
      lastFit.current = reset;
      instance.fitBounds(bounds, {
        paddingTopLeft: numberedStops ? [44, 30] : [37, top], paddingBottomRight: numberedStops ? [44, 48] : [37, bottom], maxZoom: 15, animate: false,
      });
      placeLabels();
    }
    function scheduleFit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }
    fit();
    if (numberedStops) instance.on('resize', scheduleFit);
    return () => { instance.off('resize', scheduleFit); cancelAnimationFrame(frame); };
  }, [boarding, pois, routes, reset, stops, numberedStops]);

  // Register after fit() so the first tile requests use the actual route zoom.
  useEffect(() => {
    const instance = map.current;
    if (!instance || !surface.current) return;
    const canvas = surface.current;
    // Keep the original image requests, even when the browser's HTTP cache is disabled.
    const early = canvas.previousElementSibling?.shadowRoot;
    const images = new Map(Array.from(early?.querySelectorAll('img') ?? [], img => [img.src, img] as const));
    for (const slot of early?.querySelectorAll('slot') ?? []) {
      const picture = slot.assignedElements()[0];
      const img = picture?.querySelector('img');
      const url = picture?.querySelector('source')?.srcset;
      if (img && url) images.set(url, img);
    }
    class RouteTiles extends L.TileLayer {
      createTile(coords: L.Coords, done: L.DoneCallback) {
        const url = this.getTileUrl(coords);
        const img = images.get(url);
        if (!img) return super.createTile(coords, done);
        images.delete(url);
        // Moving an image out of a picture drops its source selection.
        if (img.closest('picture')) img.src = url;
        img.removeAttribute('style');
        const finish = () => done(img.naturalWidth ? undefined : new Error('Tile unavailable'), img);
        if (img.complete) queueMicrotask(finish);
        else {
          img.addEventListener('load', finish, { once:true });
          img.addEventListener('error', finish, { once:true });
        }
        return img;
      }
    }
    // Match the initial basemap and preserve zoom 19 without requesting level 20.
    const dense = denseMapMedia && window.matchMedia(denseMapMedia).matches;
    const tiles = new RouteTiles(tileUrl, {
      maxZoom: 19, attribution, referrerPolicy: 'strict-origin',
      ...(dense && { tileSize: 128, zoomOffset: 1, maxNativeZoom: 18 }),
    });
    tiles.on('tileerror', () => canvas.setAttribute('data-tiles', 'unavailable'));
    tiles.on('tileload', () => canvas.removeAttribute('data-tiles'));
    // Leave the painted basemap in place under Leaflet's interactive overlays
    // until the first movement. A changed layout or view uses Leaflet immediately.
    const view = early?.querySelector<HTMLElement>('[data-view]')?.dataset.view;
    const [width, height, zoom, x, y] = view?.split(',').map(Number) ?? [];
    const size = instance.getSize();
    const center = instance.project(instance.getCenter(), Math.round(instance.getZoom()));
    const aligned = images.size && width === size.x && height === size.y && zoom === instance.getZoom()
      && Math.abs(center.x - x) < 1 && Math.abs(center.y - y) < 1;
    const credit = early?.querySelector('a');
    let frame = 0;
    const adopt = () => {
      instance.off('movestart resize', adopt);
      early?.removeEventListener('error', adopt, true);
      canvas.style.backgroundColor = '';
      if (aligned) instance.attributionControl.removeAttribution(attribution);
      tiles.addTo(instance);
      images.clear();
      frame = requestAnimationFrame(() => onTilesAdopted?.(true));
    };
    if (aligned) {
      canvas.style.backgroundColor = 'transparent';
      if (credit) credit.hidden = true;
      instance.attributionControl.addAttribution(attribution);
      instance.on('movestart resize', adopt);
      early?.addEventListener('error', adopt, true);
      if (Array.from(images.values()).some(img => img.complete && !img.naturalWidth)) adopt();
    } else adopt();
    return () => {
      cancelAnimationFrame(frame);
      instance.off('movestart resize', adopt);
      early?.removeEventListener('error', adopt, true);
      tiles.remove();
    };
  }, [denseMapMedia, onTilesAdopted]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !showRouteDirection) return;
    const layer = L.layerGroup().addTo(instance);
    const directed = routes.map(route => ({ route, lines: directedRouteLines(route, stops) }));

    function draw() {
      if (!instance) return;
      layer.clearLayers();
      const viewport = instance.getBounds().pad(0.1);
      const spacing = numberedStops ? 220 : instance.getZoom() < 14 ? 130 : 105;
      for (const { route, lines } of directed) for (const line of lines) {
        let remaining = spacing / 2;
        let start = instance.project(line[0]);
        for (const coordinate of line.slice(1)) {
          const end = instance.project(coordinate);
          const delta = end.subtract(start);
          const length = Math.hypot(delta.x, delta.y);
          if (length && remaining <= length) {
            const rotation = Math.atan2(delta.y, delta.x);
            for (; remaining <= length; remaining += spacing) {
              const position = instance.unproject(start.add(delta.multiplyBy(remaining / length)));
              if (!viewport.contains(position)) continue;
              const badge = document.createElement('span');
              badge.className = styles.routeArrow;
              badge.style.background = numberedStops ? "var(--ss-route-red)" : route.color === 'var(--ss-route)' ? 'var(--ss-route-red, #d90000)' : route.color;
              badge.style.rotate = `${rotation}rad`;
              badge.setAttribute('aria-hidden', 'true');
              L.marker(position, {
                keyboard: false, interactive: false, zIndexOffset: -1000,
                icon: L.divIcon({ className: styles.routeArrowIcon, html: badge, iconSize: [16, 16] }),
              }).addTo(layer);
            }
          }
          remaining -= length;
          start = end;
        }
      }
    }

    draw();
    instance.on('moveend resize', draw);
    return () => { instance.off('moveend resize', draw); layer.remove(); };
  }, [routes, stops, showRouteDirection, numberedStops]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const group = L.layerGroup().addTo(instance);
    const markers = pins.current;
    const markerLabels = labels.current;
    for (const route of routes) for (const line of route.lines) {
      if (numberedStops) L.polyline(line,{color:'#fff',weight:8,opacity:.85,interactive:false}).addTo(group);
      L.polyline(line, {
        color: numberedStops ? 'var(--ss-route-red)' : route.color === 'var(--ss-route)' ? 'var(--ss-route-red, #d90000)' : route.color,
        weight: numberedStops ? 5 : route.weight ?? 6, opacity: .92,
        dashArray: route.lineStyle === 'dashed' ? '12 8' : route.lineStyle === 'dotted' ? '2 8' : undefined,
        interactive: false,
      }).addTo(group);
    }

    function addPin(id: string, location: Coordinate, number: string, name: string, design?: StopDesign, poi = false) {
      const start = id === 'boarding';
      const content = document.createElement('span');
      const label = document.createElement('span');
      label.className = design ? `stop-name-pill ${styles.photoCaption}` : styles.pinCaption;
      const attachName = Boolean(design && attachStopNames);
      if (attachName) label.dataset.attachedStopName = '';
      else label.dataset.mapCaption = '';
      label.textContent = start && !attachName ? 'Start here' : name;
      if (design) {
        content.className = 'stop-marker-shell';
        const portrait = document.createElement('span');
        portrait.className = 'stop-portrait';
        portrait.style.setProperty('--stop-color', design.color);
        const frame = document.createElement('span');
        frame.className = 'stop-photo-frame';
        const fallback = document.createElement('span');
        fallback.className = 'stop-photo-fallback';
        fallback.textContent = 'Photo unavailable';
        frame.append(fallback);
        if (design.photoUrl) {
          const image = document.createElement('img');
          image.className = 'stop-photo';
          image.alt = '';
          image.width = 64;
          image.height = 64;
          image.decoding = 'async';
          image.referrerPolicy = 'no-referrer';
          image.addEventListener('error', () => { image.hidden = true; portrait.classList.add('is-photo-missing'); });
          const { props } = getImageProps({
            src: design.photoUrl, alt: '', width: 64, height: 64, sizes: stopPhotoSizes, quality: 85,
            unoptimized: !safeWebsiteImage(design.photoUrl),
          });
          image.loading = 'lazy';
          if (props.srcSet) {
            image.sizes = stopPhotoSizes;
            image.srcset = props.srcSet;
          }
          image.src = props.src;
          frame.prepend(image);
        } else portrait.classList.add('is-photo-missing');
        const badge = document.createElement('span');
        badge.className = 'stop-number-badge';
        badge.textContent = design.number;
        portrait.append(frame, badge, label);
        content.append(portrait);
      } else {
        const body = document.createElement('span');
        body.className = styles.pinNumber;
        body.textContent = number;
        content.append(body, label);
      }

      const title = poi ? name : start ? `Start here: ${name}` : `Stop ${number}: ${name}`;
      const marker = L.marker(location, {
        icon: L.divIcon({ className: design ? `stop-photo-marker ${styles.photoMarker} ${start ? styles.boardingPhoto : ''}` : start ? numberedStops ? `${styles.marker} ${styles.numberedBoarding}` : styles.startMarker : styles.marker,
          html: content, iconSize: design || numberedStops ? [44, 44] : [34, 34],
          iconAnchor: design || numberedStops ? [22, 22] : [17, start ? 30 : 17] }),
        keyboard: true, autoPanOnFocus: false, title, zIndexOffset: start ? 250 : 0,
      }).addTo(group);
      const button = marker.getElement();
      button?.setAttribute('aria-label', title);
      button?.addEventListener('keydown', event => {
        if (event.key === ' ') { event.preventDefault(); choose(id); }
      });
      marker.on('click', () => {
        button?.focus({ preventScroll: true });
        choose(id);
      });
      markers.set(id, marker);
      markerLabels.set(id, { label, name, title: label.textContent, number, poi });
    }
    stops.forEach((stop, index) => {
      if (!stop.coordinate || (boarding?.coordinate && boarding.stopId === stop.id)) return;
      const sourceName = stop.place?.name ?? stop.name;
      const name = sourceName.replace(/^Stop\s+\d+\s*[-–—:]\s*/i, '').trim() || sourceName;
      addPin(stop.id, stop.coordinate, numberedStops ? String(index + 1) : stop.design?.number ?? String(index + 1), name, numberedStops ? undefined : stop.design);
    });
    for (const poi of pois) addPin(poi.id, poi.coordinate, '•', poi.name, undefined, true);
    if (boarding?.coordinate) {
      const index = stops.findIndex(stop => stop.id === boarding.stopId);
      addPin('boarding', boarding.coordinate, numberedStops && index >= 0 ? String(index + 1) : '●',
        boarding.name, numberedStops ? undefined : stops[index]?.design);
    }
    // Keep boarding fixed. Shift only the screen icon of overlapping stops,
    // leaving the route geometry, coordinates and directions unchanged.
    function separateStops() {
      if (!instance || !numberedStops) return;
      const placed: L.Point[] = dockPoint ? [instance.latLngToContainerPoint(dockPoint)] : [];
      const ids = ['boarding', ...stops.map(stop => stop.id).filter(id => id !== 'boarding')];
      for (const id of ids) {
        const pin = markers.get(id);
        const icon = pin?.getElement();
        if (!pin || !icon) continue;
        const point = instance.latLngToContainerPoint(pin.getLatLng());
        const offsets = [L.point(0, 0)];
        for (const other of placed) {
          const dx = other.x - point.x, dy = other.y - point.y;
          if (Math.abs(dx) < 46 && Math.abs(dy) < 46) {
            offsets.push(L.point(dx + 46, 0), L.point(dx - 46, 0),
              L.point(0, dy + 46), L.point(0, dy - 46));
          }
        }
        const size = instance.getSize();
        const shift = offsets.sort((a,b) => a.distanceTo([0,0]) - b.distanceTo([0,0])).find(offset => {
          const target = point.add(offset);
          if ((offset.x || offset.y) && (target.x < 22 || target.y < 22 ||
              target.x > size.x - 22 || target.y > size.y - 22)) return false;
          return placed.every(other => Math.abs(other.x-target.x) >= 46 || Math.abs(other.y-target.y) >= 46);
        }) ?? L.point(0,0);
        placed.push(point.add(shift));
        icon.style.marginLeft = (shift.x - 22) + 'px';
        icon.style.marginTop = (shift.y - 22) + 'px';
      }
    }
    instance.on('zoomend resize', separateStops);
    separateStops();
    placeLabels();
    return () => {
      instance.off('zoomend resize', separateStops);
      group.remove(); markers.clear(); markerLabels.clear();
    };
  }, [attachStopNames, boarding, dockPoint, numberedStops, pois, routes, stops]);

  useEffect(() => {
    for (const [id, { label, name, title, number, poi }] of labels.current) {
      label.replaceChildren(document.createTextNode(publicCopy(locale, title)));
      const translatedName = publicCopy(locale, name);
      const accessible = poi ? translatedName : formatPublicCopy(locale,
        id === 'boarding' ? 'Start here: {name}' : 'Stop {number}: {name}', { name: translatedName, number });
      const element = pins.current.get(id)?.getElement();
      element?.setAttribute('title', accessible);
      element?.setAttribute('aria-label', accessible);
    }
    const frame = requestAnimationFrame(placeLabels);
    return () => cancelAnimationFrame(frame);
  }, [attachStopNames, boarding, locale, pois, routes, stops]);

  useEffect(() => {
    if (!progress) return;
    for (const [id, marker] of pins.current) {
      const key = id === 'boarding' ? boarding?.stopId : id;
      const state = progress.find(stop => stop.id===key && stop.state);
      const element = marker.getElement();
      if (element) {
        element.dataset.state = state?.state ?? '';
        element.toggleAttribute('data-return',!!state?.returning);
      }
    }
  }, [progress,boarding,stops,pois,routes]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    for (const [id, marker] of pins.current) {
      const element = marker.getElement();
      element?.setAttribute('data-selected', String(id === selected));
      element?.setAttribute('aria-pressed', String(id === selected));
      const photo = element?.querySelector<HTMLImageElement>('.stop-photo[srcset]');
      if (photo) photo.sizes = id === selected ? selectedStopPhotoSizes : stopPhotoSizes;
      marker.setZIndexOffset(id === selected ? 500 : id === 'boarding' ? 250 : 0);
    }
    const marker = selected ? pins.current.get(selected) : undefined;
    const frame = requestAnimationFrame(() => {
      // Preserve the padded route overview while the map resizes. Only a
      // manually positioned map needs to pan back to the selected stop.
      if (marker && (!numberedStops || !overview.current)) {
        overview.current=false;
        instance.invalidateSize({ animate: false });
        instance.panTo(marker.getLatLng(), { animate: false });
        keepVisible(instance, marker.getLatLng(), 38);
      }
      placeLabels();
    });
    return () => cancelAnimationFrame(frame);
  }, [boarding, numberedStops, pois, routes, selected, stops]);

  useEffect(() => {
    const instance = map.current;
    const marker = popupId ? pins.current.get(popupId) : null;
    if (!instance || !marker) return;
    overview.current = false;
    const popupOffset = (): L.Point => {
      const icon = marker.getElement();
      return L.point(parseFloat(icon?.style.marginLeft || '-22') + 22, parseFloat(icon?.style.marginTop || '-22'));
    };
    const popup = L.popup({
      className: styles.stopPopup, closeOnClick: false, closeOnEscapeKey: false,
      closeButton: false, offset: popupOffset(), minWidth: 0, maxWidth: 320,
      autoPanPaddingTopLeft: [8, 8], autoPanPaddingBottomRight: [8, 36],
    }).setLatLng(marker.getLatLng()).setContent(popupHost);
    function syncOffset() {
      popup.options.offset = popupOffset();
      popup.update();
    }
    instance.on('zoomend resize', syncOffset);
    function outside(event: MouseEvent) {
      if (event.target instanceof Node && !popup.getElement()?.contains(event.target)) dismissStop();
    }
    const frame = requestAnimationFrame(() => {
      instance.invalidateSize({ animate: false });
      popup.openOn(instance);
      popupHost.querySelector('section')?.focus({ preventScroll: true });
    });
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      dismissStop();
      marker?.getElement()?.focus({ preventScroll: true });
    }
    // Leaflet reattaches the content node on update. Keep keyboard focus inside it.
    const observer = new ResizeObserver(() => {
      const active = document.activeElement;
      const refocus = active instanceof HTMLElement && popupHost.contains(active);
      popup.update();
      if (refocus) active.focus({ preventScroll: true });
    });
    observer.observe(popupHost);
    observer.observe(instance.getContainer());
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('click', outside, true);
      document.removeEventListener('keydown', escape, true);
      instance.off('zoomend resize', syncOffset);
      popup.remove();
    };
  }, [popupId, popupHost, boarding, stops, routes, pois]);

  useEffect(() => {
    if (!vanPoint) {
      van.current?.remove();
      van.current = null;
      vanDirection.current = null;
      placeLabels();
      return;
    }
    if (!map.current) return;
    const docked = parkedAt;
    const point = vanPoint;
    const label = publicCopy(locale,docked && !vehicle ? 'Van stopped' : vehicle ? 'Live sightseeing van' : 'Sightseeing van, GPS updates unavailable');
    if (!van.current) {
      const icon = document.createElement('img');
      icon.dataset.vanIcon = '';
      icon.className = numberedStops ? styles.liveVan : styles.vanMarker;
      icon.src = numberedStops ? '/brand/live-van.svg' : '/live-map-workspace/assets/brand/sightseeing-van.svg';
      van.current = L.marker(point, {
        icon: L.divIcon({
          html: icon, className: '',
          iconSize: numberedStops ? [46, 26] : [58, 38],
        }),
        pane: 'tourVehicle', keyboard: false, interactive: false,
      }).addTo(map.current);
    } else van.current.setLatLng(point);
    const icon = van.current.getElement()?.querySelector<HTMLImageElement>('[data-van-icon]');
    if (vehicle && !docked) vanDirection.current = routeVehicleDirection(vanDirection.current, vehicle);
    if (icon) {
      icon.toggleAttribute('data-docked', Boolean(docked));
      icon.toggleAttribute('data-stale', !vehicle && !docked);
      icon.alt = label;
      if (vehicle) icon.title = label;
      else icon.removeAttribute('title');
      if (numberedStops) {
        // Rotate inside Leaflet's positioning layer. Mirror westbound artwork to keep wheels down.
        const bearing = docked ? null : vanDirection.current?.bearing;
        if (bearing != null) {
          icon.style.transform = bearing > 180
            ? `rotate(${bearing - 270}deg) scaleX(-1)`
            : `rotate(${bearing - 90}deg)`;
        } else if (vehicle || docked) icon.style.removeProperty('transform');
      } else if (vehicle) {
        const bearing = !docked && vanDirection.current?.fix.updatedAt === vehicle.updatedAt ? vanDirection.current?.bearing : null;
        icon.style.rotate = bearing == null ? '' : `${bearing - 270}deg`;
      }
    }
    if (!vehicle || docked) vanDirection.current = null;
    placeLabels();
    const instance = map.current;
    function scaleVan() {
      if (icon) icon.style.scale = String(Math.max(0.65, Math.min(1, (instance.getZoom() - 8) / 7)));
    }
    scaleVan();
    instance.on('zoomend', scaleVan);
    return () => { instance.off('zoomend', scaleVan); };
  }, [vehicle, vanPoint, numberedStops, parkedAt, locale]);

  useEffect(() => {
    if (!followingVan || vehicleLat === undefined || vehicleLng === undefined) return;
    const frame = requestAnimationFrame(() => {
      const instance = map.current;
      if (!instance) return;
      overview.current=false;
      const requested = lastFind.current !== findVehicle;
      lastFind.current = findVehicle;
      instance.invalidateSize({ animate: false });
      instance.setView([vehicleLat, vehicleLng], requested ? Math.max(followZoom, instance.getZoom()) : followZoom, { animate: false });
      keepVisible(instance, [vehicleLat, vehicleLng], parkedAt ? 60 : 32);
    });
    return () => cancelAnimationFrame(frame);
  }, [findVehicle, followingVan, parkedAt, vehicleLat, vehicleLng]);

  useEffect(() => {
    const instance = map.current;
    if (!visitor || !instance) return;
    const group = L.layerGroup().addTo(instance);
    if (visitor.accuracy > 0) L.circle(visitor.coordinate, {
      radius: visitor.accuracy, color: '#245bc0', weight: 1, opacity: .4,
      fillColor: '#4388f2', fillOpacity: .12, interactive: false,
    }).addTo(group);
    L.circleMarker(visitor.coordinate, {
      pane: 'tourVisitor', radius: 8, color: '#fff', weight: 3, fillColor: '#245bc0', fillOpacity: 1,
    }).bindTooltip(publicCopy(locale,'Your location')).addTo(group);
    return () => { group.remove(); };
  }, [visitor, locale]);

  useEffect(() => {
    if (!centerVisitor || !visitor || !map.current) return;
    overview.current=false;
    const frame = requestAnimationFrame(() => {
      const instance = map.current;
      if (!instance) return;
      instance.invalidateSize({ animate: false });
      if (targetLat === undefined || targetLng === undefined) {
        instance.setView(visitor.coordinate, followZoom, { animate: false });
        keepVisible(instance, visitor.coordinate, 18);
        return;
      }
      const canvas = instance.getContainer();
      const rect = canvas.getBoundingClientRect();
      const panel = canvas.closest('[data-route-explorer]')?.querySelector('#route-panel')?.getBoundingClientRect();
      const right = panel && panel.top < rect.bottom && panel.left < rect.right ? rect.right - panel.left : 0;
      instance.fitBounds([visitor.coordinate, [targetLat, targetLng]], {
        paddingTopLeft: [42, 32],
        paddingBottomRight: [Math.ceil(right) + 42, Math.min(110, instance.getSize().y * .27)],
        maxZoom: followZoom, animate: false,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [centerVisitor, visitor, targetLat, targetLng]);

  return <>{popupId && createPortal(stopPopup, popupHost)}<div ref={surface} className={styles.canvas} role="region" aria-label={publicT("Interactive tour map")}
    onWheelCapture={manual} onDoubleClickCapture={manual}
    onTouchStartCapture={event => { if (event.touches.length > 1) manual(); }}
    onKeyDownCapture={event => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', '+', '-', '='].includes(event.key)) manual();
    }} />{numberedStops && <span className={styles.tileError} role="status">{publicT("Map tiles unavailable")}</span>}</>;
}
