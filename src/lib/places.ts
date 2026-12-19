// Station → human place. Movacar names stations after the town the depot
// sits in ("Viladecans", "Champlan", "Goussainville"); travellers think in
// metros ("Barcelona", "Paris", "Paris CDG"). We show the metro and keep the
// town as a subtitle. Unknown stations fall back to Movacar's own
// `alternative_city` hint ("X (bei Y)" → Y) and a coarse country bbox.

import type { Coord } from './types';
import { haversineKm } from './geo';

type PlaceDef = [name: string, country: string];

// Keyed by Movacar's station `city`.
const STATIONS: Record<string, PlaceDef> = {
  // Germany
  'Aach': ['Konstanz', 'DE'], 'Aachen': ['Aachen', 'DE'], 'Achim bei Bremen': ['Bremen', 'DE'],
  'Augsburg': ['Augsburg', 'DE'], 'Berglern': ['Munich Airport', 'DE'], 'Berlin': ['Berlin', 'DE'],
  'Bielefeld': ['Bielefeld', 'DE'], 'Bochum': ['Bochum', 'DE'], 'Bonn': ['Bonn', 'DE'],
  'Braunschweig': ['Braunschweig', 'DE'], 'Bremen': ['Bremen', 'DE'], 'Brilon': ['Brilon', 'DE'],
  'Büdelsdorf': ['Rendsburg', 'DE'], 'Büren': ['Büren', 'DE'], 'Celle': ['Celle', 'DE'],
  'Dollern': ['Stade', 'DE'], 'Dormagen': ['Düsseldorf', 'DE'], 'Dortmund': ['Dortmund', 'DE'],
  'Dresden': ['Dresden', 'DE'], 'Duisburg': ['Duisburg', 'DE'], 'Düsseldorf': ['Düsseldorf', 'DE'],
  'Erfurt': ['Erfurt', 'DE'], 'Essen': ['Essen', 'DE'], 'Flensburg': ['Flensburg', 'DE'],
  'Frankfurt am Main': ['Frankfurt', 'DE'], 'Freilassing': ['Freilassing', 'DE'],
  'Gersthofen': ['Augsburg', 'DE'], 'Goslar': ['Goslar', 'DE'], 'Hamburg': ['Hamburg', 'DE'],
  'Hannover': ['Hanover', 'DE'], 'Hof': ['Hof', 'DE'], 'Ihringen': ['Freiburg', 'DE'],
  'Jena': ['Jena', 'DE'], 'Kassel': ['Kassel', 'DE'], 'Kastorf': ['Lübeck', 'DE'],
  'Kiel': ['Kiel', 'DE'], 'Köln': ['Cologne', 'DE'], 'Korntal-Münchingen': ['Stuttgart', 'DE'],
  'Laatzen': ['Hanover', 'DE'], 'Leer': ['Leer', 'DE'], 'Leipzig': ['Leipzig', 'DE'],
  'Lippstadt': ['Lippstadt', 'DE'], 'Mainz': ['Mainz', 'DE'], 'Mannheim': ['Mannheim', 'DE'],
  'Marburg': ['Marburg', 'DE'], 'München': ['Munich', 'DE'], 'Münster': ['Münster', 'DE'],
  'Neu-Ulm': ['Ulm', 'DE'], 'Nürnberg': ['Nuremberg', 'DE'], 'Oldenburg': ['Oldenburg', 'DE'],
  'Petersberg': ['Fulda', 'DE'], 'Regensburg': ['Regensburg', 'DE'], 'Soest': ['Soest', 'DE'],
  'Solingen': ['Solingen', 'DE'], 'Stuttgart': ['Stuttgart', 'DE'], 'Trier': ['Trier', 'DE'],
  'Wangen': ['Wangen im Allgäu', 'DE'], 'Weyhe': ['Bremen', 'DE'], 'Wolfsburg': ['Wolfsburg', 'DE'],
  // France
  'Bordeaux': ['Bordeaux', 'FR'], 'Cabriès': ['Marseille', 'FR'], 'Champlan': ['Paris', 'FR'],
  'Dagneux': ['Lyon', 'FR'], 'Gattières': ['Nice', 'FR'], 'Goussainville': ['Paris CDG', 'FR'],
  'Lille': ['Lille', 'FR'], 'Lyon': ['Lyon', 'FR'], 'Mérignac': ['Bordeaux', 'FR'],
  'Nantes': ['Nantes', 'FR'], 'Paris': ['Paris', 'FR'], 'Saint-Alban': ['Toulouse', 'FR'],
  'Saint-Jean-de-Gonville': ['Geneva (FR side)', 'FR'], 'Saint-Mesmes': ['Paris CDG', 'FR'],
  'Strasbourg': ['Strasbourg', 'FR'], 'Toulouse': ['Toulouse', 'FR'],
  // Italy
  'Bergamo': ['Bergamo', 'IT'], 'Bologna': ['Bologna', 'IT'], 'Castellanza': ['Milan', 'IT'],
  'Catania': ['Catania', 'IT'], 'Ferno': ['Milan Malpensa', 'IT'], 'Florence': ['Florence', 'IT'],
  'Milan': ['Milan', 'IT'], 'Napoli': ['Naples', 'IT'], 'Roma': ['Rome', 'IT'],
  'Turin': ['Turin', 'IT'], 'Venezia': ['Venice', 'IT'],
  // Spain / Portugal
  'Barcelona': ['Barcelona', 'ES'], 'Madrid': ['Madrid', 'ES'], 'Málaga': ['Málaga', 'ES'],
  'Sevilla': ['Seville', 'ES'], 'València': ['Valencia', 'ES'], 'Valencia': ['Valencia', 'ES'],
  'Viladecans': ['Barcelona', 'ES'], 'Zamudio': ['Bilbao', 'ES'],
  'Porto': ['Porto', 'PT'], 'Lisbon': ['Lisbon', 'PT'], 'Faro': ['Faro', 'PT'],
  // Alps
  'Graz': ['Graz', 'AT'], 'Hörsching': ['Linz', 'AT'], 'Innsbruck': ['Innsbruck', 'AT'],
  'Salzburg': ['Salzburg', 'AT'], 'Wien': ['Vienna', 'AT'], 'Wiener Neudorf': ['Vienna', 'AT'],
  'Wiesing': ['Innsbruck', 'AT'], 'Zürich': ['Zurich', 'CH'], 'Basel': ['Basel', 'CH'],
  // Benelux / North
  'Aartselaar': ['Antwerp', 'BE'], 'Antwerp': ['Antwerp', 'BE'], 'Brüssel': ['Brussels', 'BE'],
  'Sint-Pieters-Leeuw': ['Brussels', 'BE'], 'Amstelveen': ['Amsterdam', 'NL'],
  'Rotterdam': ['Rotterdam', 'NL'], 'Terschuur': ['Amersfoort', 'NL'],
  'Göteborgs Stad': ['Gothenburg', 'SE'], 'Stockholm': ['Stockholm', 'SE'],
  'Staffanstorps kommun': ['Malmö', 'SE'], 'Skedsmo': ['Oslo', 'NO'],
  'Split': ['Split', 'HR'], 'Zagreb': ['Zagreb', 'HR'], 'Warszawa': ['Warsaw', 'PL'],
  // Added 2026-12, when the feed grew to ~200 stations
  'Altenburg': ['Altenburg', 'DE'],
  'Amberg': ['Amberg', 'DE'],
  'Ansbach': ['Ansbach', 'DE'],
  'Backnang': ['Backnang', 'DE'],
  'Bamberg': ['Bamberg', 'DE'],
  'Bautzen': ['Bautzen', 'DE'],
  'Bayreuth': ['Bayreuth', 'DE'],
  'Bergkamen': ['Bergkamen', 'DE'],
  'Bottrop': ['Bottrop', 'DE'],
  'Chemnitz': ['Chemnitz', 'DE'],
  'Cottbus': ['Cottbus', 'DE'],
  'Crailsheim': ['Crailsheim', 'DE'],
  'Diez': ['Diez', 'DE'],
  'Dillenburg': ['Dillenburg', 'DE'],
  'Eisenach': ['Eisenach', 'DE'],
  'Erlangen': ['Erlangen', 'DE'],
  'Freiberg': ['Freiberg', 'DE'],
  'Friedrichshafen': ['Friedrichshafen', 'DE'],
  'Fulda': ['Fulda', 'DE'],
  'Fürth': ['Fürth', 'DE'],
  'Gera': ['Gera', 'DE'],
  'Göppingen': ['Göppingen', 'DE'],
  'Göttingen': ['Göttingen', 'DE'],
  'Hagen': ['Hagen', 'DE'],
  'Halle': ['Halle', 'DE'],
  'Heide': ['Heide', 'DE'],
  'Heidelberg': ['Heidelberg', 'DE'],
  'Heilbronn': ['Heilbronn', 'DE'],
  'Homburg': ['Homburg', 'DE'],
  'Hoyerswerda': ['Hoyerswerda', 'DE'],
  'Idar-Oberstein': ['Idar-Oberstein', 'DE'],
  'Iserlohn': ['Iserlohn', 'DE'],
  'Karlsruhe': ['Karlsruhe', 'DE'],
  'Kempten': ['Kempten', 'DE'],
  'Künzelsau': ['Künzelsau', 'DE'],
  'Lindau': ['Lindau', 'DE'],
  'Lingen': ['Lingen', 'DE'],
  'Ludwigsburg': ['Ludwigsburg', 'DE'],
  'Lünen': ['Lünen', 'DE'],
  'Magdeburg': ['Magdeburg', 'DE'],
  'Merseburg': ['Merseburg', 'DE'],
  'Neumarkt': ['Neumarkt', 'DE'],
  'Neuwied': ['Neuwied', 'DE'],
  'Nordhausen': ['Nordhausen', 'DE'],
  'Oberhausen': ['Oberhausen', 'DE'],
  'Osnabrück': ['Osnabrück', 'DE'],
  'Paderborn': ['Paderborn', 'DE'],
  'Pirmasens': ['Pirmasens', 'DE'],
  'Plauen': ['Plauen', 'DE'],
  'Recklinghausen': ['Recklinghausen', 'DE'],
  'Reutlingen': ['Reutlingen', 'DE'],
  'Salzgitter': ['Salzgitter', 'DE'],
  'Schwarzenberg': ['Schwarzenberg', 'DE'],
  'Schweinfurt': ['Schweinfurt', 'DE'],
  'Siegen': ['Siegen', 'DE'],
  'Sindelfingen': ['Sindelfingen', 'DE'],
  'Tübingen': ['Tübingen', 'DE'],
  'Ulm': ['Ulm', 'DE'],
  'Waiblingen': ['Waiblingen', 'DE'],
  'Weiden': ['Weiden', 'DE'],
  'Wetzlar': ['Wetzlar', 'DE'],
  'Würzburg': ['Würzburg', 'DE'],
  'Zeitz': ['Zeitz', 'DE'],
  'Zella-Mehlis': ['Zella-Mehlis', 'DE'],
  'Zwickau': ['Zwickau', 'DE'],
  'Esslingen am Neckar': ['Esslingen', 'DE'],
  'Ettlingenweier': ['Karlsruhe', 'DE'],
  'Geislingen an der Steige': ['Geislingen', 'DE'],
  'Hannover Flughafen': ['Hanover Airport', 'DE'],
  'Koblenz am Rhein': ['Koblenz', 'DE'],
  'Lauf an der Pegnitz': ['Nuremberg', 'DE'],
  'Mülheim an der Ruhr': ['Mülheim', 'DE'],
  'Offenbach am Main': ['Offenbach', 'DE'],
  'Rottendorf': ['Würzburg', 'DE'],
  'Schwäbisch Hall': ['Schwäbisch Hall', 'DE'],
  'St Wendel': ['St. Wendel', 'DE'],
  'Stuttgart Flughafen': ['Stuttgart Airport', 'DE'],
  'Alcalá de Henares': ['Madrid', 'ES'],
  'Bilbao': ['Bilbao', 'ES'],
  'Granadilla de Abona': ['Tenerife', 'ES'],
  'Broxburn': ['Edinburgh', 'GB'],
  'Edinburgh': ['Edinburgh', 'GB'],
  'London': ['London', 'GB'],
  'Paradiso': ['Lugano', 'CH'],
};

export const COUNTRY_NAMES: Record<string, string> = {
  DE: 'Germany', FR: 'France', IT: 'Italy', ES: 'Spain', PT: 'Portugal', AT: 'Austria',
  CH: 'Switzerland', BE: 'Belgium', NL: 'Netherlands', LU: 'Luxembourg', SE: 'Sweden',
  NO: 'Norway', DK: 'Denmark', PL: 'Poland', CZ: 'Czechia', HR: 'Croatia', SI: 'Slovenia',
  GB: 'United Kingdom', IE: 'Ireland', HU: 'Hungary',
};

/** Country of a station town we have an explicit entry for. */
export function knownCountry(city: string): string {
  return STATIONS[city]?.[1] ?? '';
}

export type Place = { name: string; town: string; country: string };

/** Resolve a Movacar station to a display place. */
export function resolvePlace(city: string, alternative: string | undefined, coord: Coord, known: Array<[Coord, string]>): Place {
  const def = STATIONS[city];
  if (def) return { name: def[0], town: city, country: def[1] };
  // "Aach (bei Konstanz)" → Konstanz; "Wien Süd" stays as-is.
  const bei = alternative?.match(/\((?:bei|near)\s+([^)]+)\)/i)?.[1]?.trim();
  return { name: bei || city, town: city, country: nearest(coord, known) };
}

function nearest(coord: Coord, known: Array<[Coord, string]>): string {
  let best = '', km = Infinity;
  for (const [c, country] of known) {
    const d = haversineKm(coord, c);
    if (d < km) { km = d; best = country; }
  }
  return best;
}

/** Other names for a place we show: "Cologne" → ["Köln", …]. */
export function otherNames(name: string): string[] {
  return Object.keys(STATIONS).filter(town => STATIONS[town][0] === name && town !== name);
}

// Cities people can always start from, whether or not a van leaves there today.
export const HOMETOWNS: Array<[name: string, coord: Coord]> = [
  ['Aachen', [50.78, 6.08]], ['Berlin', [52.52, 13.4]], ['Bielefeld', [52.02, 8.53]],
  ['Bochum', [51.48, 7.22]], ['Bonn', [50.73, 7.1]], ['Braunschweig', [52.27, 10.52]],
  ['Bremen', [53.08, 8.8]], ['Cologne', [50.94, 6.96]], ['Dortmund', [51.51, 7.47]],
  ['Dresden', [51.05, 13.74]], ['Duisburg', [51.43, 6.76]], ['Düsseldorf', [51.23, 6.78]],
  ['Erfurt', [50.98, 11.03]], ['Essen', [51.46, 7.01]], ['Frankfurt', [50.11, 8.68]],
  ['Freiburg', [47.99, 7.85]], ['Hamburg', [53.55, 9.99]], ['Hanover', [52.37, 9.73]],
  ['Karlsruhe', [49.01, 8.4]], ['Kassel', [51.31, 9.48]], ['Kiel', [54.32, 10.12]],
  ['Leipzig', [51.34, 12.37]], ['Mainz', [49.99, 8.25]], ['Mannheim', [49.49, 8.47]],
  ['Marburg', [50.8, 8.77]], ['Munich', [48.14, 11.58]], ['Münster', [51.96, 7.63]],
  ['Nuremberg', [49.45, 11.08]], ['Stuttgart', [48.78, 9.18]],
  ['Vienna', [48.21, 16.37]], ['Zurich', [47.38, 8.54]],
  ['Darmstadt', [49.87, 8.65]], ['Gelsenkirchen', [51.52, 7.1]], ['Gießen', [50.58, 8.67]],
  ['Hamm', [51.68, 7.82]], ['Herne', [51.54, 7.22]], ['Hildesheim', [52.15, 9.95]],
  ['Ingolstadt', [48.77, 11.42]], ['Krefeld', [51.33, 6.56]], ['Leverkusen', [51.03, 6.98]],
  ['Mönchengladbach', [51.19, 6.44]], ['Moers', [51.45, 6.63]], ['Neuss', [51.2, 6.69]],
  ['Passau', [48.57, 13.46]], ['Potsdam', [52.4, 13.06]], ['Remscheid', [51.18, 7.19]],
  ['Rostock', [54.09, 12.1]], ['Saarbrücken', [49.23, 7.0]], ['Schwerin', [53.63, 11.41]],
  ['Wiesbaden', [50.08, 8.24]], ['Witten', [51.44, 7.35]], ['Wuppertal', [51.26, 7.15]],
];

export function countryName(code: string): string {
  return COUNTRY_NAMES[code] ?? code;
}
