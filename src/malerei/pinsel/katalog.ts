/** Eingebaute Pinsel. Namen stehen in den Texten unter `malerei.pinselNamen.<id>`. */
import { pinselAus, type Familie, type Pinsel } from './modell';

type Werte = Partial<Omit<Pinsel, 'id' | 'familie'>>;
const reihe = (familie: Familie, liste: Record<string, Werte>): Pinsel[] => Object.entries(liste).map(([id, werte]) => pinselAus(id, familie, werte));

const WISCHEN: Werte = { druckGroesse: 0, druckDeckung: 0.6, haerte: 0.35, abstand: 0.06, glaettung: 0.1, groesse: 70 };

export const KATALOG: readonly Pinsel[] = [
  ...reihe('zeichnen', {
    // Bleistifte von hart nach weich: Weiche Minen sind breiter, dunkler und zeigen mehr vom Papier.
    bleistift4h: { groesse: 4, haerte: 0.92, abstand: 0.12, fluss: 0.34, druckGroesse: 0.12, druckDeckung: 0.6, neigungGroesse: 2.5, neigungDeckung: 0.4, korn: 'fein', kornTiefe: 0.55, kornMass: 0.6, glaettung: 0.25 },
    hartstift: { groesse: 4, haerte: 0.9, abstand: 0.12, fluss: 0.5, druckGroesse: 0.2, druckDeckung: 0.6, neigungGroesse: 3, neigungDeckung: 0.4, korn: 'fein', kornTiefe: 0.6, kornMass: 0.6, glaettung: 0.25 },
    bleistift: { groesse: 7, haerte: 0.75, abstand: 0.12, fluss: 0.62, druckGroesse: 0.35, druckDeckung: 0.75, neigungGroesse: 5, neigungDeckung: 0.5, korn: 'papier', kornTiefe: 0.85, kornMass: 0.5, kornKontrast: 0.45, glaettung: 0.15 },
    bleistift2b: { groesse: 10, haerte: 0.65, abstand: 0.11, fluss: 0.7, druckGroesse: 0.38, druckDeckung: 0.75, neigungGroesse: 4.6, neigungDeckung: 0.45, korn: 'papier', kornTiefe: 0.88, kornMass: 0.6, kornKontrast: 0.42 },
    weichstift: { groesse: 14, haerte: 0.55, abstand: 0.1, fluss: 0.75, druckGroesse: 0.4, druckDeckung: 0.7, neigungGroesse: 4, neigungDeckung: 0.4, korn: 'papier', kornTiefe: 0.9, kornMass: 0.7, kornKontrast: 0.4, zufallGroesse: 0.08 },
    bleistift6b: { groesse: 18, haerte: 0.5, abstand: 0.09, fluss: 0.84, druckGroesse: 0.45, druckDeckung: 0.7, neigungGroesse: 3.8, neigungDeckung: 0.35, korn: 'papier', kornTiefe: 0.9, kornMass: 0.85, kornKontrast: 0.42, zufallGroesse: 0.1 },
    bleistift8b: { groesse: 24, haerte: 0.45, abstand: 0.08, fluss: 0.94, druckGroesse: 0.5, druckDeckung: 0.62, neigungGroesse: 3.4, neigungDeckung: 0.3, korn: 'papier', kornTiefe: 0.88, kornMass: 1, kornKontrast: 0.45, zufallGroesse: 0.12 },
    druckbleistift: { groesse: 3, haerte: 0.95, abstand: 0.1, fluss: 0.75, druckGroesse: 0, druckDeckung: 0.6, korn: 'fein', kornTiefe: 0.5, kornMass: 0.5, glaettung: 0.3 },
    graphit: { groesse: 60, spitze: 'flach', drehung: 'stift', rundheit: 0.35, haerte: 0.55, abstand: 0.06, fluss: 0.6, druckGroesse: 0.1, druckDeckung: 0.8, neigungGroesse: 2, neigungDeckung: 0.3, korn: 'papier', kornTiefe: 0.95, kornMass: 1, kornKontrast: 0.5 },
    skizze: { groesse: 18, spitze: 'kohle', abstand: 0.09, fluss: 0.5, druckGroesse: 0.45, druckDeckung: 0.7, neigungGroesse: 3, drehung: 'zufall', korn: 'papier', kornTiefe: 0.8, kornMass: 0.8 },
    buntstift: { groesse: 12, haerte: 0.6, abstand: 0.1, fluss: 0.55, druckGroesse: 0.3, druckDeckung: 0.7, neigungGroesse: 3.5, korn: 'aquarell', kornTiefe: 0.85, kornMass: 0.5, kornKontrast: 0.35, pigment: true, farbHelligkeit: 0.05 },
  }),
  ...reihe('tinte', {
    feder: { groesse: 14, haerte: 0.96, abstand: 0.04, druckGroesse: 0.9, druckKurve: 1.2, glaettung: 0.45, auslaufAnfang: 1.5, auslaufEnde: 3 },
    fineliner: { groesse: 6, haerte: 0.94, abstand: 0.05, druckGroesse: 0.05, glaettung: 0.35 },
    pinselstift: { groesse: 30, haerte: 0.96, abstand: 0.03, druckGroesse: 0.95, druckKurve: 1.4, glaettung: 0.5, auslaufAnfang: 2, auslaufEnde: 5 },
    kalligrafie: { groesse: 34, haerte: 0.96, abstand: 0.02, rundheit: 0.16, winkel: 135, druckGroesse: 0.15, glaettung: 0.4 },
    tusche: { groesse: 36, spitze: 'borsten', haerte: 1, abstand: 0.03, druckGroesse: 0.8, drehung: 'strich', fluss: 0.99, korn: 'papier', kornTiefe: 0.35, kornMass: 0.8, auslaufEnde: 4, glaettung: 0.35 },
    marker: { groesse: 40, spitze: 'flach', haerte: 0.95, abstand: 0.02, winkel: 45, rundheit: 0.4, druckGroesse: 0, aufbau: false, fluss: 1, deckkraft: 0.55, nasskante: 0.2, glaettung: 0.3 },
    textmarker: { groesse: 60, spitze: 'flach', haerte: 0.95, abstand: 0.02, winkel: 80, rundheit: 0.35, druckGroesse: 0, aufbau: false, deckkraft: 0.35, glaettung: 0.4 },
  }),
  ...reihe('malen', {
    rundpinsel: { groesse: 50, haerte: 0.75, abstand: 0.05, fluss: 0.95, druckGroesse: 0.6, druckDeckung: 0.35, glaettung: 0.2 },
    oel: { wirkung: 'nass', groesse: 60, spitze: 'borsten', drehung: 'strich', abstand: 0.04, fluss: 0.99, druckGroesse: 0.35, druckDeckung: 0.1, ladung: 0.82, zug: 0.75, verbrauch: 0.15, pigment: true, korn: 'leinwand', kornTiefe: 0.3 },
    oelflach: { wirkung: 'nass', groesse: 80, spitze: 'borsten', drehung: 'strich', rundheit: 0.35, winkel: 90, abstand: 0.03, fluss: 0.95, druckGroesse: 0.2, ladung: 0.8, zug: 0.7, verbrauch: 0.1, pigment: true, korn: 'leinwand', kornTiefe: 0.25 },
    acryl: { groesse: 60, spitze: 'borsten', drehung: 'strich', abstand: 0.04, fluss: 0.96, druckGroesse: 0.35, druckDeckung: 0.3, pigment: true, farbHelligkeit: 0.04, farbeJeStrich: true },
    gouache: { groesse: 56, haerte: 0.85, spitze: 'flach', drehung: 'strich', rundheit: 0.7, abstand: 0.05, fluss: 0.97, druckGroesse: 0.3, druckDeckung: 0.25, korn: 'papier', kornTiefe: 0.3, kornKontrast: 0.3, nasskante: 0.08, pigment: true },
    mischer: { wirkung: 'nass', groesse: 70, haerte: 0.3, abstand: 0.06, fluss: 0.7, druckGroesse: 0.2, druckDeckung: 0.4, ladung: 0.35, zug: 0.8, pigment: true },
    trockenpinsel: { groesse: 80, spitze: 'trocken', drehung: 'strich', abstand: 0.03, fluss: 0.96, druckGroesse: 0.25, druckDeckung: 0.5, korn: 'leinwand', kornTiefe: 0.75, kornMass: 1, kornKontrast: 0.6 },
    spachtel: { wirkung: 'nass', groesse: 90, spitze: 'flach', haerte: 0.95, rundheit: 0.18, winkel: 90, drehung: 'strich', abstand: 0.02, fluss: 1, druckGroesse: 0, ladung: 0.6, zug: 0.92, verbrauch: 0.25, pigment: true },
  }),
  ...reihe('aquarell', {
    aquarell: { groesse: 90, spitze: 'fleck', haerte: 0.6, drehung: 'zufall', abstand: 0.07, fluss: 0.55, druckGroesse: 0.55, druckDeckung: 0.4, deckkraft: 0.75, nasskante: 0.7, korn: 'aquarell', kornTiefe: 0.35, kornMass: 1, kornKontrast: 0.2, pigment: true },
    lasur: { groesse: 140, haerte: 0.55, abstand: 0.05, fluss: 0.5, druckGroesse: 0.2, druckDeckung: 0.4, aufbau: false, deckkraft: 0.4, nasskante: 0.45, korn: 'aquarell', kornTiefe: 0.3, kornKontrast: 0.2, pigment: true },
    nassinnass: { wirkung: 'nass', groesse: 110, spitze: 'fleck', drehung: 'zufall', haerte: 0.3, abstand: 0.08, fluss: 0.35, druckGroesse: 0.4, druckDeckung: 0.5, ladung: 0.45, zug: 0.6, pigment: true, korn: 'aquarell', kornTiefe: 0.3, kornKontrast: 0.2 },
    farbverlauf: { groesse: 90, spitze: 'fleck', haerte: 0.6, drehung: 'zufall', abstand: 0.07, fluss: 0.55, druckGroesse: 0.3, zweitfarbe: 1, deckkraft: 0.8, nasskante: 0.6, korn: 'aquarell', kornTiefe: 0.3, kornKontrast: 0.2, pigment: true },
    tuschewasser: { groesse: 70, spitze: 'fleck', haerte: 0.8, abstand: 0.05, fluss: 0.6, druckGroesse: 0.8, druckDeckung: 0.6, deckkraft: 0.7, nasskante: 0.9, korn: 'papier', kornTiefe: 0.2, pigment: true, auslaufEnde: 2 },
    sprenkel: { groesse: 160, spitze: 'spritzer', drehung: 'zufall', abstand: 0.35, streuung: 0.6, zufallGroesse: 0.7, druckGroesse: 0.4, fluss: 0.9, deckkraft: 0.75, nasskante: 0.5, farbTon: 0.03, farbHelligkeit: 0.1, pigment: true },
  }),
  ...reihe('kreide', {
    kreide: { groesse: 44, spitze: 'kreide', drehung: 'zufall', abstand: 0.08, fluss: 0.75, druckGroesse: 0.15, druckDeckung: 0.6, korn: 'stein', kornTiefe: 0.9, kornMass: 0.9, kornKontrast: 0.6, neigungGroesse: 1.5 },
    pastell: { groesse: 60, spitze: 'kreide', drehung: 'zufall', haerte: 0.4, abstand: 0.07, fluss: 0.6, druckGroesse: 0.2, druckDeckung: 0.5, korn: 'papier', kornTiefe: 0.7, kornMass: 1.2, kornKontrast: 0.3, pigment: true, farbHelligkeit: 0.05 },
    oelpastell: { wirkung: 'nass', groesse: 44, spitze: 'kreide', drehung: 'zufall', abstand: 0.07, fluss: 0.95, druckGroesse: 0.15, druckDeckung: 0.4, ladung: 0.85, zug: 0.7, pigment: true, korn: 'papier', kornTiefe: 0.8, kornMass: 1.4, kornKontrast: 0.6 },
    kohle: { groesse: 36, spitze: 'kohle', drehung: 'stift', abstand: 0.06, fluss: 0.7, druckGroesse: 0.25, druckDeckung: 0.7, neigungGroesse: 3, korn: 'kohle', kornTiefe: 0.9, kornMass: 0.8, kornKontrast: 0.5 },
    wachs: { groesse: 34, spitze: 'kohle', drehung: 'zufall', abstand: 0.07, fluss: 0.9, druckGroesse: 0.2, druckDeckung: 0.4, korn: 'leinwand', kornTiefe: 0.95, kornMass: 0.9, kornKontrast: 0.75 },
  }),
  ...reihe('spruehen', {
    airbrush: { groesse: 180, haerte: 0, abstand: 0.05, fluss: 0.28, druckGroesse: 0, druckDeckung: 0.9, glaettung: 0.1 },
    airbrushhart: { groesse: 120, haerte: 0.6, abstand: 0.05, fluss: 0.5, druckGroesse: 0, druckDeckung: 0.8 },
    spruehdose: { groesse: 160, spitze: 'spritzer', haerte: 0.2, drehung: 'zufall', abstand: 0.09, fluss: 0.35, druckGroesse: 0.1, druckDeckung: 0.6, zufallGroesse: 0.3 },
    spritzer: { groesse: 40, haerte: 0.95, abstand: 0.7, streuung: 3, anzahl: 4, zufallGroesse: 0.97, druckGroesse: 0.4, fluss: 1 },
    leuchten: { groesse: 120, haerte: 0, abstand: 0.04, fluss: 0.4, druckGroesse: 0.5, druckDeckung: 0.5, farbHelligkeit: 0.1 },
  }),
  ...reihe('struktur', {
    wolken: { groesse: 220, spitze: 'wolke', drehung: 'zufall', abstand: 0.14, streuung: 0.25, fluss: 0.35, druckGroesse: 0.3, druckDeckung: 0.6, zufallGroesse: 0.4 },
    laub: { groesse: 60, spitze: 'blatt', drehung: 'zufall', abstand: 0.45, streuung: 1.1, anzahl: 2, zufallGroesse: 0.5, druckGroesse: 0.2, farbTon: 0.06, farbHelligkeit: 0.3, farbSaettigung: 0.15 },
    gras: { groesse: 110, spitze: 'gras', winkel: 0, zufallWinkel: 0.08, abstand: 0.18, streuung: 0.15, zufallGroesse: 0.5, druckGroesse: 0.4, farbTon: 0.04, farbHelligkeit: 0.3 },
    schwamm: { groesse: 120, spitze: 'schwamm', drehung: 'zufall', abstand: 0.3, streuung: 0.2, fluss: 0.75, druckGroesse: 0.1, druckDeckung: 0.4, zufallGroesse: 0.2 },
    haare: { groesse: 40, spitze: 'faeden', drehung: 'strich', abstand: 0.02, fluss: 0.99, druckGroesse: 0.6, auslaufAnfang: 1, auslaufEnde: 6, glaettung: 0.35, farbHelligkeit: 0.08, farbeJeStrich: true },
    sterne: { groesse: 40, spitze: 'stern', drehung: 'zufall', abstand: 0.9, streuung: 2, zufallGroesse: 0.9, zufallDeckung: 0.5, druckGroesse: 0.2, farbHelligkeit: 0.15 },
    schraffur: { groesse: 90, haerte: 0.9, abstand: 0.05, druckGroesse: 0.4, korn: 'schraffur', kornTiefe: 1, kornKontrast: 0.95, aufbau: false },
    rasterpunkte: { groesse: 100, haerte: 0.95, abstand: 0.05, druckGroesse: 0.1, korn: 'raster', kornTiefe: 1, kornKontrast: 0.95, aufbau: false },
    holzmaserung: { groesse: 120, spitze: 'flach', drehung: 'strich', winkel: 90, abstand: 0.04, fluss: 0.8, druckGroesse: 0, korn: 'holz', kornTiefe: 0.8, kornKontrast: 0.6 },
  }),
  ...reihe('wischen', {
    finger: { ...WISCHEN, wirkung: 'schmieren', fluss: 0.85, zug: 0.55 },
    wischer: { ...WISCHEN, wirkung: 'schmieren', groesse: 34, haerte: 0.6, fluss: 0.9, zug: 0.35 },
    borstenwischer: { ...WISCHEN, wirkung: 'schmieren', groesse: 80, spitze: 'borsten', drehung: 'strich', fluss: 0.95, zug: 0.8, abstand: 0.03 },
    verreiben: { ...WISCHEN, wirkung: 'abstumpfen', groesse: 90, fluss: 0.6, zug: 0.75, pigment: true },
    papierwischer: { ...WISCHEN, wirkung: 'abstumpfen', groesse: 46, fluss: 0.7, zug: 0.5, korn: 'papier', kornTiefe: 0.5 },
    weichzeichner: { ...WISCHEN, wirkung: 'weich', groesse: 100, haerte: 0.4, fluss: 0.95, druckDeckung: 0.4 },
    wassertropfen: { ...WISCHEN, wirkung: 'schmieren', groesse: 110, spitze: 'fleck', drehung: 'zufall', fluss: 0.8, zug: 0.7, streuung: 0.06 },
    schieben: { ...WISCHEN, wirkung: 'verfluessigen', groesse: 180, haerte: 0.1, fluss: 0.8, abstand: 0.04, druckDeckung: 0.3 },
    stempel: { ...WISCHEN, wirkung: 'klonen', groesse: 90, haerte: 0.6, fluss: 1, druckDeckung: 0 },
  }),
  ...reihe('radierer', {
    radierhart: { wirkung: 'radieren', groesse: 40, haerte: 0.95, abstand: 0.05, druckGroesse: 0.3 },
    radierweich: { wirkung: 'radieren', groesse: 110, haerte: 0.05, abstand: 0.05, fluss: 0.6, druckGroesse: 0.1, druckDeckung: 0.6 },
    knetgummi: { wirkung: 'radieren', groesse: 70, spitze: 'fleck', drehung: 'zufall', haerte: 0.4, abstand: 0.1, fluss: 0.4, druckDeckung: 0.7, korn: 'papier', kornTiefe: 0.5 },
    borstenradierer: { wirkung: 'radieren', groesse: 80, spitze: 'borsten', drehung: 'strich', abstand: 0.04, fluss: 0.9, druckDeckung: 0.3 },
  }),
];

const NACH_ID = new Map(KATALOG.map((p) => [p.id, p]));

/** Eingebauter Pinsel mit dieser Kennung. */
export const katalogPinsel = (id: string): Pinsel | undefined => NACH_ID.get(id);

/** Pinsel aus eigenen und eingebauten; ein geänderter eingebauter Pinsel steht unter derselben Kennung in `eigene`. */
export function pinselFinden(id: string, eigene: readonly Pinsel[]): Pinsel | undefined {
  return eigene.find((p) => p.id === id) ?? NACH_ID.get(id);
}
