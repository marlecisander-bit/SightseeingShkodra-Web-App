const shapes = {
  stops: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  departures: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  me: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M12 1v3m0 16v3M1 12h3m16 0h3',
  van: 'M5 16V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z M5 11h14 M8 15h1 M15 15h1 M7 18v2 M17 18v2',
  route: 'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M8 12h8',
};

export function RouteControlIcon({ name }: { name: keyof typeof shapes }) {
  return <svg aria-hidden="true" focusable="false" width="23" height="23" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d={shapes[name]} />
  </svg>;
}
