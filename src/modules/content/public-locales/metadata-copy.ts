// Only enhance the original defaults. Custom CMS titles still take precedence.
export const defaults = {
  "Compare Shkodra tours": {
    en: "Shkodra City Tours | Compare Tickets, Prices & Routes",
    it: "Tour di Scutari | Biglietti, prezzi e itinerari",
    de: "Stadtrundfahrten in Shkodra | Tickets, Preise und Routen",
    es: "Tours en Shkodra | Compara entradas, precios y rutas",
  },
  "Shkodra: 2-Hour Panoramic City Tour": {
    en: "Shkodra City Tour | 2-Hour Panoramic Ride & Photo Stops",
    it: "Tour panoramico di Scutari | 2 ore con soste fotografiche",
    de: "Shkodra in 2 Stunden | Stadtrundfahrt mit Fotostopps",
    es: "Tour panorámico de Shkodra | 2 horas con paradas para fotos",
  },
  "Shkodra: Hop-On Hop-Off Sightseeing Tour (Day Ticket)": {
    en: "Shkodra Hop-On Hop-Off | Day Ticket, Stops & Schedule",
    it: "Hop-On Hop-Off a Scutari | Biglietto giornaliero e fermate",
    de: "Hop-On Hop-Off in Shkodra | Tagesticket und Haltestellen",
    es: "Hop-On Hop-Off en Shkodra | Billete de día y paradas",
  },
  'Start/Stop | Sightseeing Shkodra': {
    en: 'Shkodra Tour Meeting Point | Hotel Rozafa, Rruga Teuta',
    it: 'Punto di ritrovo a Scutari | Hotel Rozafa, Rruga Teuta',
    de: 'Treffpunkt in Shkodra | Hotel Rozafa, Rruga Teuta',
    es: 'Punto de encuentro en Shkodra | Hotel Rozafa, Rruga Teuta',
  },
  'Venetian Mask Factory': {
    en: 'Venetian Mask Factory in Shkodra | Visitor Guide',
    it: 'Fabbrica di maschere veneziane a Scutari | Guida',
    de: 'Venezianische Masken in Shkodra | Besuch der Werkstatt',
    es: 'Fábrica de máscaras venecianas en Shkodra | Guía',
  },
  'Marubi National Museum of Photography': {
    en: 'Marubi National Museum of Photography | Shkodra, Albania',
    it: 'Museo nazionale di fotografia Marubi | Scutari, Albania',
    de: 'Nationales Fotomuseum Marubi | Shkodra, Albanien',
    es: 'Museo Nacional de Fotografía Marubi | Shkodra, Albania',
  },
  'Explore Shkodra | Sightseeing Shkodra': {
    en: 'Things to Do in Shkodra, Albania | Local Travel Guide',
    it: 'Cosa vedere a Scutari, Albania | Guida di viaggio',
    de: 'Sehenswürdigkeiten in Shkodra, Albanien | Reiseführer',
    es: 'Qué ver en Shkodra, Albania | Guía de viaje',
  },
  'Shiroka & Lake Shkodra | Sightseeing Shkodra': {
    en: 'Shirokë on Lake Shkodra | Lakeside Walks and Cafés',
    it: 'Shirokë sul lago di Scutari | Passeggiate e caffè',
    de: 'Shirokë am Skutarisee | Uferpromenade und Cafés',
    es: 'Shirokë en el lago de Shkodra | Paseos y cafés',
  },
  "Mesi Bridge near Shkodra | Sightseeing Shkodra": {
    en: "Mesi Bridge near Shkodra | How to Visit, Map & Photo Tips",
    it: "Ponte di Mesi vicino a Scutari | Mappa e consigli per la visita",
    de: "Mesi-Brücke bei Shkodra | Karte, Anreise und Fototipps",
    es: "Puente de Mesi cerca de Shkodra | Mapa y consejos para la visita",
  },
  'Shkodra Sightseeing & Panorama Tours | Sightseeing Shkodra': {
    en: 'Sightseeing Shkodra | City Tours & Hop-On Hop-Off',
    it: 'Sightseeing Shkodra | Tour di Scutari e Hop-On Hop-Off',
    de: 'Sightseeing Shkodra | Stadtrundfahrten & Hop-On Hop-Off',
    es: 'Sightseeing Shkodra | Tours urbanos y Hop-On Hop-Off',
  },
  'Book your day | Sightseeing Shkodra': {
    en: 'Book a Shkodra City Tour | Sightseeing Shkodra',
    it: 'Prenota un tour di Scutari | Sightseeing Shkodra',
    de: 'Stadtrundfahrt in Shkodra buchen | Sightseeing Shkodra',
    es: 'Reserva un tour por Shkodra | Sightseeing Shkodra',
  },
  'Route & Live Map | Sightseeing Shkodra': {
    en: 'Shkodra Tour Route, Stops & Live Map | Sightseeing Shkodra',
    it: 'Scutari: percorso, fermate e mappa in tempo reale',
    de: 'Shkodra: Tourroute, Haltestellen und Live-Karte',
    es: 'Shkodra: recorrido, paradas y mapa en vivo',
  },
};
// Select a season-aware search snippet only when the published product is paused.
// The April message is guarded by the same reopening presentation shown on the page.
export function tourSearchSummary(description: string, status: { state: string; reopening: string | null }): string {
  if (status.state !== 'seasonal_break') return description;
  return status.reopening === 'Expected to reopen in April 2027'
    ? 'Hop-On Hop-Off is on a seasonal break. Expected to reopen in April 2027.'
    : 'Hop-On Hop-Off is on a seasonal break. Check the current operating dates.';
}

export const summaries = {
  'Hop-On Hop-Off is on a seasonal break. Expected to reopen in April 2027.': {
    en: 'Shkodra Hop-On Hop-Off is paused for winter and expected to return in April 2027. Discover the day pass and compare the panoramic city tour.',
    it: 'Il servizio Hop-On Hop-Off a Scutari è sospeso per l’inverno; ripresa prevista ad aprile 2027. Scopri il pass giornaliero e il tour panoramico.',
    de: 'Hop-On Hop-Off in Shkodra macht Winterpause und startet voraussichtlich im April 2027. Entdecke das Tagesticket und die Panoramatour.',
    es: 'El Hop-On Hop-Off en Shkodra está en pausa invernal y prevé volver en abril de 2027. Descubre el pase diario y el tour panorámico.',
  },
  'Hop-On Hop-Off is on a seasonal break. Check the current operating dates.': {
    en: 'Shkodra Hop-On Hop-Off is on a seasonal break. Learn how the day ticket works, check operating dates and explore alternative city tours.',
    it: 'Il servizio Hop-On Hop-Off a Scutari è in pausa stagionale. Scopri il biglietto giornaliero, verifica le date e valuta gli altri tour.',
    de: 'Hop-On Hop-Off in Shkodra macht Saisonpause. Erfahre mehr zum Tagesticket, prüfe die Betriebstage und entdecke weitere Stadttouren.',
    es: 'El Hop-On Hop-Off en Shkodra está en pausa de temporada. Consulta el pase diario, las fechas de servicio y otros tours por la ciudad.',
  },
  "Compare a scheduled panoramic city tour with a flexible Hop-On Hop-Off day ticket in Shkodra. Check seasonal availability before you book.": {
    en: "Compare the 2-hour Shkodra city tour with the seasonal Hop-On Hop-Off day pass. See adult fares, check the route and book directly with Sightseeing Shkodra.",
    it: "Confronta il tour di Scutari di 2 ore con il biglietto giornaliero Hop-On Hop-Off stagionale. Verifica prezzi e percorsi e prenota direttamente.",
    de: "Vergleiche die zweistündige Stadtrundfahrt in Shkodra mit dem saisonalen Hop-On Hop-Off-Tagesticket. Prüfe Preise und Routen und buche direkt.",
    es: "Compara el tour de Shkodra de 2 horas con el pase diario de temporada Hop-On Hop-Off. Consulta precios y rutas y reserva directamente.",
  },
  "Choose a departure and stay with the same group for a round trip. Take photos during short stops and return to your boarding point. This ticket does not allow reboarding later.": {
    en: "See Shkodra on a 2-hour round trip with short photo stops. Check the meeting point, departure times and ticket prices before booking your seats.",
    it: "Scopri Scutari in 2 ore con brevi soste fotografiche e rientro al punto di partenza. Consulta ritrovo, orari e prezzi prima di prenotare.",
    de: "Entdecke Shkodra auf einer zweistündigen Rundfahrt mit kurzen Fotostopps. Prüfe Treffpunkt, Abfahrtszeiten und Ticketpreise vor der Buchung.",
    es: "Recorre Shkodra en 2 horas con breves paradas para fotos y vuelta al punto de partida. Consulta el lugar de encuentro, los horarios y los precios.",
  },
  "Explore at your own pace. Leave the vehicle at designated stops and rejoin a later service on the same operating day. Check the last departure before getting off.": {
    en: "How does the Shkodra Hop-On Hop-Off pass work? See where to get off and reboard the same day. Check seasonal service and the last departure before you travel.",
    it: "Come funziona il pass Hop-On Hop-Off a Scutari? Scopri dove scendere e risalire in giornata. Verifica il servizio stagionale e l’ultima partenza.",
    de: "Wie funktioniert Hop-On Hop-Off in Shkodra? Erfahre, wo du am selben Tag wieder einsteigen kannst. Prüfe Saisonbetrieb und letzte Abfahrt.",
    es: "¿Cómo funciona el pase Hop-On Hop-Off en Shkodra? Consulta dónde bajar y volver a subir el mismo día, la temporada y la última salida.",
  },
  'Follow the van, find published stops and check scheduled departures.': {
    en: 'Explore the Shkodra city tour route, find the boarding point, check scheduled departures and follow the minibus when live tracking is available.',
    it: 'Esplora il percorso del tour di Scutari, trova il punto di salita, consulta le partenze e segui il minibus quando il tracciamento è attivo.',
    de: 'Entdecken Sie die Route der Stadtrundfahrt in Shkodra, prüfen Sie Einstieg und Abfahrten und verfolgen Sie den Kleinbus bei aktiver Live-Ortung.',
    es: 'Explora la ruta del tour por Shkodra, localiza el punto de subida, consulta las salidas y sigue el minibús cuando haya seguimiento en directo.',
  },
  'Answers about booking, boarding, ticket inclusions and live tracking.': {
    en: 'Find out how to book a Sightseeing Shkodra tour, where to board, what your ticket includes and how to follow the minibus on the live map.',
    it: 'Scopri come prenotare un tour di Sightseeing Shkodra, dove salire, cosa include il biglietto e come seguire il minibus sulla mappa in tempo reale.',
    de: 'Erfahren Sie, wie Sie eine Tour mit Sightseeing Shkodra buchen, wo Sie einsteigen, was Ihr Ticket umfasst und wie Sie den Kleinbus live verfolgen.',
    es: 'Consulta cómo reservar un tour de Sightseeing Shkodra, dónde subir, qué incluye el billete y cómo seguir el minibús en el mapa en directo.',
  },
  'Discover Sightseeing Shkodra tours, explore the route and stops, and check current availability before booking.': {
    en: 'Compare a panoramic city tour and a Hop-On Hop-Off day ticket in Shkodra, Albania. See the current route, check seasonal availability and book direct.',
    it: 'Confronta il tour panoramico e il biglietto giornaliero Hop-On Hop-Off a Scutari. Consulta il percorso e la disponibilità stagionale e prenota direttamente.',
    de: 'Vergleiche Panoramatour und Hop-On Hop-Off-Tagesticket in Shkodra. Prüfe Route und saisonale Verfügbarkeit und buche direkt.',
    es: 'Compara el tour panorámico y el billete de un día Hop-On Hop-Off en Shkodra. Consulta la ruta y la disponibilidad de temporada y reserva directamente.',
  },
  'Surprise yourself by visiting it': {
    en: 'Explore the Venice Art Mask Factory in Shkodër, Albania. See the collection of Venetian masks and find the workshop on the map.',
    it: 'Scopri la Venice Art Mask Factory a Scutari, in Albania. Esplora la collezione di maschere veneziane e trova il laboratorio sulla mappa.',
    de: 'Entdecke die venezianischen Masken der Venice Art Mask Factory in Shkodra, Albanien. Die Karte zeigt den Weg zur Werkstatt.',
    es: 'Descubre la colección de máscaras venecianas de la Venice Art Mask Factory en Shkodra, Albania, y localiza el taller en el mapa.',
  },
  'Marubi National Museum of Photography': {
    en: 'Find the Marubi National Museum on Rruga Kolë Idromeno in Shkodër and discover how the Marubi studio documented life in Albania through photography.',
    it: 'Trova il Museo Marubi in Rruga Kolë Idromeno a Scutari e scopri come lo studio Marubi ha raccontato la vita in Albania attraverso la fotografia.',
    de: 'Finde das Marubi-Museum in der Rruga Kolë Idromeno in Shkodra und erfahre, wie das Fotostudio Marubi das Leben in Albanien dokumentierte.',
    es: 'Localiza el Museo Marubi en Rruga Kolë Idromeno, Shkodra, y descubre cómo el estudio Marubi documentó la vida en Albania a través de la fotografía.',
  },
  'Discover published visitor guides to Shkodra and its surroundings.': {
    en: 'Plan a day in Shkodër with local guides to Rozafa Castle, Mesi Bridge, the historic centre, the Marubi photography museum and the lakeside village of Shirokë.',
    it: 'Organizza una giornata a Scutari tra il castello di Rozafa, il ponte di Mes, il centro storico, il museo Marubi e il lungolago di Shirokë.',
    de: 'Entdecke Shkodra an einem Tag mit Tipps zur Burg Rozafa, zur Brücke von Mes, zur Altstadt, zum Marubi-Museum und zum Seeufer in Shirokë.',
    es: 'Planifica un día en Shkodra con guías del castillo de Rozafa, el puente de Mes, el casco antiguo, el museo Marubi y el paseo junto al lago en Shirokë.',
  },
  'Explore Shiroka on Lake Shkodra, with lakeside views and practical information for planning your sightseeing visit.': {
    en: 'Find Shirokë (Shiroka) on the map and explore the Lake Shkodra promenade, lakeside cafés, cycling spots and restaurants serving local fish.',
    it: 'Trova Shirokë sulla mappa e scopri il lungolago di Scutari, i caffè, le passeggiate in bicicletta e i ristoranti di pesce locale.',
    de: 'Finde Shirokë auf der Karte und entdecke die Promenade am Skutarisee, Cafés am Wasser, Radtouren und Restaurants mit Fisch aus dem See.',
    es: 'Localiza Shirokë en el mapa y descubre el paseo junto al lago de Shkodra, sus cafés, rutas en bici y restaurantes de pescado local.',
  },
  "Discover Mesi Bridge near Shkodra, an Ottoman stone bridge on the sightseeing route. Read the guide and plan your visit.": {
    en: "Find Mesi Bridge near Shkodër on Google Maps. Plan a 15-minute photo stop by the Kir River or a longer walk, and check the panoramic tour itinerary.",
    it: "Trova il ponte di Mesi vicino a Scutari su Google Maps. Organizza una sosta fotografica di 15 minuti sul fiume Kir o una passeggiata più lunga.",
    de: "Finde die Mesi-Brücke bei Shkodra auf Google Maps. Plane 15 Minuten für Fotos am Kir oder mehr Zeit für einen Spaziergang ein.",
    es: "Localiza el puente de Mesi cerca de Shkodra en Google Maps. Planifica una parada de 15 minutos para fotos junto al río Kir o un paseo más largo.",
  },
};

export const socialLocales = { en: 'en_GB', it: 'it_IT', de: 'de_DE', es: 'es_ES' };
