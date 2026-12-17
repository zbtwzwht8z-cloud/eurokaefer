// Shared data shapes. Pure types — safe on server and client.

export type Coord = [number, number]; // [lat, lng]

/** One Movacar relocation offer, normalized from the JSON:API response. */
export type Offer = {
  id: string;             // JSON:API id (unique per offer+route)
  offerId: string;        // Movacar offer number
  refkey: string;         // reference shown in Movacar's own UI
  originName: string;     // display place, e.g. "Barcelona"
  destName: string;
  originTown: string;     // Movacar's station town, e.g. "Viladecans"
  destTown: string;
  originCountry: string;  // ISO 3166-1 alpha-2, '' if unknown
  destCountry: string;
  origin: Coord;
  dest: Coord;
  originStreet?: string;
  destStreet?: string;
  startUtc: string;       // pickup window opens
  endUtc: string;         // pickup window closes
  periodHours: number;    // hours allowed from pickup to drop-off
  distanceKm: number;
  freeKm: number;
  extraKmCents?: number;
  priceEur: number;
  model: string;
  brand?: string;         // rental company, e.g. Roadsurfer
  imageUrl?: string;
  sleeps?: number;
  seats?: number;
  minAge?: number;
};

export type OfferFeed = {
  offers: Offer[];
  generated: string;      // ISO time the feed was fetched
  error?: string;         // set when the live API could not be reached
};
