import type { Coordinate, PublishedMap } from './published-map';

type Route = PublishedMap['routes'][number];

/** Orient the published geometry using the stop order, including routes that return to their start. */
export function directedRouteLines(route: Route, stops: { id: string; coordinate?: Coordinate }[]) {
  const byId = new Map(stops.map(stop => [stop.id, stop.coordinate]));
  const ordered = [...new Set(route.stopSequence ?? [])].flatMap(id => {
    const coordinate = byId.get(id);
    return coordinate ? [coordinate] : [];
  });
  if (ordered.length < 2) return [];

  const first = route.lines[0]?.[0];
  const last = route.lines.at(-1)?.at(-1);
  const closed = !!first && !!last && Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.0001;
  const longitudeScale = Math.cos(ordered[0][0] * Math.PI / 180);
  const nearest = ordered.map(() => ({ distance: Infinity, offset: 0 }));
  let length = 0;

  for (const line of route.lines) {
    for (let i = 1; i < line.length; i++) {
      const [lat, lng] = line[i - 1];
      const dy = line[i][0] - lat;
      const dx = (line[i][1] - lng) * longitudeScale;
      const size = Math.hypot(dx, dy);
      if (!size) continue;
      for (const [index, [stopLat, stopLng]] of ordered.entries()) {
        const y = stopLat - lat;
        const x = (stopLng - lng) * longitudeScale;
        const fraction = Math.max(0, Math.min(1, (x * dx + y * dy) / (size * size)));
        const distance = Math.hypot(x - dx * fraction, y - dy * fraction);
        if (distance < nearest[index].distance) nearest[index] = { distance, offset: length + size * fraction };
      }
      length += size;
    }
  }
  if (!length) return [];

  const offsets = nearest.map(({ offset }) => closed ? (offset - nearest[0].offset + length) % length : offset);
  let order = 0;
  const startIndex = closed ? 2 : 1;
  for (let i = startIndex; i < offsets.length; i++) order += Math.sign(offsets[i] - offsets[i - 1]);
  return order < 0 ? route.lines.slice().reverse().map(line => line.slice().reverse()) : route.lines;
}
