/**
 * Service Worker der Web-App: MarkdownCraft startet und arbeitet ohne Heimnetz. Gebaut von `vite-vorrat.ts` als
 * `dist/sw.js`; Fassung, Einstiegsskript und Paketverweise stehen davor (`__FASSUNG__`, `__EINSTIEG__`, `__PAKETE__`).
 *
 * - `install`: alle Pflichtpakete gegen ihre Prüfsummen in den Vorrat dieser Fassung, Unverändertes aus dem vorigen
 *   Vorrat kopiert. Scheitert etwas, scheitert die Installation und die alte Fassung bleibt.
 * - Kein selbsttätiges Übernehmen: Eine neue Fassung wartet, bis die Seite `uebernehmen` schickt (sie tut das nur, wenn
 *   nichts Ungespeichertes offen ist) oder alle Tabs zu sind. So fehlt einem offenen Tab nie ein Teil, den er noch
 *   nachladen will.
 * - `activate`: behält den Vorrat der vorigen Fassung bis zum nächsten Wechsel, räumt ältere weg (eigene Bau-Dateien,
 *   keine Nutzerdaten) und übernimmt die offenen Seiten.
 * - `fetch`: Weg je Anfrage nach `wege.ts`.
 * - `message`: Stand melden, übernehmen, nachgeladene Pakete holen (Satzkern), Grenze des Spiegels.
 */
import { KONFIGURATION_ADRESSE } from '../../ablage/anbindung-adresse';
import {
  VORRAT_VORGABEN,
  ZWISCHENSPEICHER,
  OHNE_NETZ_VORGABEN,
  vorratName,
  type AnWorker,
  type PaketListe,
  type PaketStand,
  type PaketVerweis,
  type VomWorker,
  type WorkerStand,
} from '../regeln';
import { ausAltemVorrat, EinlagernFehler, paketEinlagern, pruefen, schluessel, vorratHolen } from './einlagern';
import { konfigurationAntworten, konfigurationPruefen, schnittstelleAusAblage } from './laufzeit';
import { seiteAntworten } from './seite';
import { MedienSpiegel, spiegelbar, spiegelGrundVon } from './spiegel';
import { wegWaehlen } from './wege';

declare const __FASSUNG__: string;
declare const __EINSTIEG__: string;
declare const __PAKETE__: PaketVerweis[];

// ---- Schmale Typen der Worker-Umgebung (das Projekt bindet die DOM-Typen ein, nicht die des Workers) ----

interface ErweiterbaresEreignis extends Event {
  waitUntil(arbeit: Promise<unknown>): void;
}
interface AbrufEreignis extends ErweiterbaresEreignis {
  request: Request;
  respondWith(antwort: Response | Promise<Response>): void;
}
interface Empfaenger {
  postMessage(nachricht: unknown): void;
}
interface NachrichtEreignis extends ErweiterbaresEreignis {
  data: unknown;
  ports: readonly MessagePort[];
  source: Empfaenger | null;
}
interface WorkerUmgebung {
  location: Location;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void>; matchAll(o?: { includeUncontrolled?: boolean }): Promise<Empfaenger[]> };
  addEventListener(art: 'install' | 'activate', f: (e: ErweiterbaresEreignis) => void): void;
  addEventListener(art: 'fetch', f: (e: AbrufEreignis) => void): void;
  addEventListener(art: 'message', f: (e: NachrichtEreignis) => void): void;
}

const sw = globalThis as unknown as WorkerUmgebung;
const FASSUNG = __FASSUNG__;
const basis = sw.location.origin;
/** Wurzel der App: der Ordner, in dem `sw.js` liegt (`/` oder ein Unterpfad wie `/MarkdownCraft/` auf GitHub Pages). */
const wurzel = new URL('./', sw.location.href).href;
const MEIN_VORRAT = vorratName(FASSUNG);
const META = {
  aktiv: `${wurzel}__klartext/aktiv`,
  grenzen: `${wurzel}__klartext/grenzen`,
  kontingent: `${wurzel}__klartext/kontingent`,
  paket: (name: string) => `${wurzel}__klartext/paket/${encodeURIComponent(name)}`,
};
const KONFIGURATION = `${basis}${KONFIGURATION_ADRESSE}`;

interface Aktiv {
  fassung: string;
  vorher?: string;
}

const spiegel = new MedienSpiegel(() => caches.open(ZWISCHENSPEICHER.spiegel), wurzel);

// ---- Kleine Hilfen ----

async function jsonLesen<T>(cache: Cache, adresse: string): Promise<T | undefined> {
  const r = await cache.match(adresse);
  if (!r) return undefined;
  try {
    return (await r.json()) as T;
  } catch {
    return undefined;
  }
}

function jsonSchreiben(cache: Cache, adresse: string, wert: unknown): Promise<void> {
  return cache.put(adresse, new Response(JSON.stringify(wert), { headers: { 'Content-Type': 'application/json' } }));
}

/** Vorräte anderer Fassungen (zum Kopieren und für ältere offene Tabs). */
async function andereVorraete(): Promise<Cache[]> {
  const namen = (await caches.keys()).filter((n) => n.startsWith(ZWISCHENSPEICHER.vorratVorsilbe) && n !== MEIN_VORRAT);
  return Promise.all(namen.map((n) => caches.open(n)));
}

/** Datei aus dem eigenen Vorrat, sonst aus dem einer anderen Fassung (ältere Tabs laden ihre Teile nach). */
async function vorratFinden(adresse: string): Promise<Response | undefined> {
  const eigen = await (await caches.open(MEIN_VORRAT)).match(adresse);
  if (eigen) return eigen;
  for (const c of await andereVorraete()) {
    const r = await c.match(adresse);
    if (r) return r;
  }
  return undefined;
}

// ---- Paketlisten ----

/** Liste eines Pakets: aus dem Vorrat, aus einem älteren Vorrat oder geprüft aus dem Netz. */
async function listeHolen(v: PaketVerweis, ziel: Cache): Promise<PaketListe> {
  const adresse = schluessel(v.liste, wurzel);
  let r = await ziel.match(adresse);
  if (!r) {
    const alt = await ausAltemVorrat(await andereVorraete(), adresse, v.sha256);
    if (alt) {
      await ziel.put(adresse, alt.clone());
      r = alt;
    }
  }
  if (!r) {
    const geprueft = await pruefen(await vorratHolen(adresse), { pfad: v.liste, sha256: v.sha256, bytes: 0 });
    if (typeof geprueft === 'string') throw new EinlagernFehler(v.liste, geprueft);
    await ziel.put(adresse, geprueft.clone());
    r = geprueft;
  }
  return (await r.json()) as PaketListe;
}

interface IndexEintrag {
  sha256: string;
  bytes: number;
}

let dateiIndex: Promise<Map<string, IndexEintrag>> | null = null;

/** Alle Dateien der Pakete dieser Fassung mit Prüfsumme (für das Ablegen beim ersten Gebrauch). */
function indexHolen(): Promise<Map<string, IndexEintrag>> {
  dateiIndex ??= (async () => {
    const ziel = await caches.open(MEIN_VORRAT);
    const index = new Map<string, IndexEintrag>();
    for (const v of __PAKETE__) {
      const liste = await listeHolen(v, ziel).catch(() => null);
      for (const d of liste?.dateien ?? []) index.set(d.pfad, { sha256: d.sha256, bytes: d.bytes });
    }
    return index;
  })().catch((f: unknown) => {
    dateiIndex = null;
    throw f;
  });
  return dateiIndex;
}

/** Entfernt die Dateien eines Pakets aus einem Vorrat (nur seine eigenen: Jede Datei gehört genau einem Paket). */
async function paketEntfernen(v: PaketVerweis, ziel: Cache): Promise<void> {
  const liste = await listeHolen(v, ziel);
  for (const d of liste.dateien) await ziel.delete(schluessel(d.pfad, wurzel));
  await ziel.delete(META.paket(v.name));
}

async function paketEinlagernMitMarke(v: PaketVerweis, ziel: Cache): Promise<void> {
  const liste = await listeHolen(v, ziel);
  const ergebnis = await paketEinlagern({ liste, ziel, alt: await andereVorraete(), basis: wurzel, gleichzeitig: VORRAT_VORGABEN.gleichzeitig });
  await jsonSchreiben(ziel, META.paket(v.name), { fertig: true, dateien: liste.dateien.length, bytes: ergebnis.bytes });
}

// ---- Lebenslauf ----

/** Speicher voll: Der Platz gehört dann zuerst den Nutzerdaten (Ausgang, Dokumente im Browser), nicht dem Vorrat. */
const kontingentVoll = (f: unknown): boolean => f instanceof DOMException && f.name === 'QuotaExceededError';

sw.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      // Der Browser versucht eine gescheiterte Fassung bei jeder Suche (jede Minute) neu; nach vollem Speicher erst
      // nach einer Pause, sonst kopierte er jedes Mal den Vorrat, bis der Speicher wieder voll ist.
      const meta = await caches.open(ZWISCHENSPEICHER.meta);
      const voll = await jsonLesen<{ fassung: string; zeit: number }>(meta, META.kontingent);
      if (voll?.fassung === FASSUNG && Date.now() - voll.zeit < VORRAT_VORGABEN.kontingentPauseMs) throw new Error('Speicher voll, Pause');
      const ziel = await caches.open(MEIN_VORRAT);
      try {
        for (const v of __PAKETE__) {
          await listeHolen(v, ziel);
          if (v.art === 'pflicht') await paketEinlagernMitMarke(v, ziel);
        }
      } catch (f) {
        // Sonst bliebe der halbe Vorrat liegen und füllte das Kontingent, bis eine Fassung durchkommt: Ungesendetes im
        // Ausgang ließe sich dann nicht mehr ablegen. Andere Fehler (Netz, Prüfsumme) behalten ihn für den nächsten Versuch.
        if (kontingentVoll(f)) {
          await caches.delete(MEIN_VORRAT).catch(() => undefined);
          await jsonSchreiben(meta, META.kontingent, { fassung: FASSUNG, zeit: Date.now() }).catch(() => undefined);
        }
        throw f;
      }
      // Die Seite holte die Konfiguration beim ersten Start schon, bevor dieser Worker sie sah: hier einmal selbst.
      await konfigurationAuffrischen().catch(() => undefined);
    })(),
  );
});

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const meta = await caches.open(ZWISCHENSPEICHER.meta);
      const bisher = await jsonLesen<Aktiv>(meta, META.aktiv);
      const vorher = bisher && bisher.fassung !== FASSUNG ? bisher.fassung : bisher?.vorher;
      await jsonSchreiben(meta, META.aktiv, { fassung: FASSUNG, vorher } satisfies Aktiv);
      const behalten = new Set([MEIN_VORRAT, ...(vorher ? [vorratName(vorher)] : [])]);
      for (const name of await caches.keys()) {
        if (name.startsWith(ZWISCHENSPEICHER.vorratVorsilbe) && !behalten.has(name)) await caches.delete(name);
      }
      await sw.clients.claim();
    })(),
  );
});

// ---- Abrufe ----

/** Adresse der Schnittstelle aus der zuletzt geprüften Konfiguration; bis sie gelesen ist, derselbe Ursprung. */
let schnittstelle: string | undefined;
void caches
  .open(ZWISCHENSPEICHER.laufzeit)
  .then((c) => c.match(KONFIGURATION))
  .then((r) => schnittstelleAusAblage(r, basis))
  .then((s) => {
    schnittstelle ??= s;
  })
  .catch(() => undefined);

/** Merkt eine geprüfte Konfiguration (ohne sie ist ein zentraler Speicher ohne Netz unsichtbar). */
async function konfigurationMerken(text: string): Promise<void> {
  const laufzeit = await caches.open(ZWISCHENSPEICHER.laufzeit);
  await laufzeit.put(KONFIGURATION, new Response(text, { headers: { 'Content-Type': 'application/json' } }));
  schnittstelle = await schnittstelleAusAblage(new Response(text), basis);
}

async function konfigurationAuffrischen(): Promise<void> {
  const antwort = await fetch(KONFIGURATION, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' });
  const geprueft = await konfigurationPruefen(antwort, basis);
  if (geprueft) await konfigurationMerken(geprueft.text);
}

async function ausVorratOderNetz(anfrage: Request, pfad: string): Promise<Response> {
  const adresse = schluessel(pfad, wurzel);
  const gemerkt = await vorratFinden(adresse);
  if (gemerkt) return gemerkt;
  let antwort: Response;
  try {
    antwort = await fetch(anfrage);
  } catch {
    return Response.error();
  }
  const soll = (await indexHolen().catch(() => new Map<string, IndexEintrag>())).get(pfad);
  if (soll) {
    const geprueft = await pruefen(antwort.clone(), { pfad, ...soll });
    if (typeof geprueft !== 'string') await (await caches.open(MEIN_VORRAT)).put(adresse, geprueft).catch(() => undefined);
  }
  return antwort;
}

async function grenzeDesSpiegels(): Promise<number> {
  const g = await jsonLesen<{ spiegelBytes?: number }>(await caches.open(ZWISCHENSPEICHER.meta), META.grenzen);
  return typeof g?.spiegelBytes === 'number' && g.spiegelBytes >= 0 ? g.spiegelBytes : OHNE_NETZ_VORGABEN.bilderBytes;
}

async function spiegeln(e: AbrufEreignis): Promise<Response> {
  const adresse = e.request.url;
  let antwort: Response;
  try {
    antwort = await fetch(e.request);
  } catch {
    return (await spiegel.holen(adresse, 'netz')) ?? Response.error();
  }
  const grund = spiegelGrundVon(antwort);
  if (grund) return (await spiegel.holen(adresse, grund)) ?? antwort;
  if (spiegelbar(antwort)) {
    const kopie = antwort.clone();
    e.waitUntil(grenzeDesSpiegels().then((g) => spiegel.merken(adresse, kopie, g)).catch(() => undefined));
  }
  return antwort;
}

/**
 * Antwortet über `arbeit`; scheitert der Worker selbst (Zwischenspeicher nicht lesbar, Fehler im Code), geht die
 * Anfrage unverändert ans Netz. Ein Fehler im Worker legt so nie eine Seite lahm, die das Netz erreicht.
 */
function antworten(e: AbrufEreignis, arbeit: () => Promise<Response>): void {
  e.respondWith(
    (async () => {
      try {
        return await arbeit();
      } catch {
        return fetch(e.request);
      }
    })(),
  );
}

sw.addEventListener('fetch', (e) => {
  const r = e.request;
  const weg = wegWaehlen({ url: r.url, methode: r.method, modus: r.mode, ursprung: basis, wurzel: new URL(wurzel).pathname, schnittstelle });
  switch (weg.art) {
    case 'vorrat':
      return antworten(e, () => ausVorratOderNetz(r, weg.pfad));
    case 'seite':
      return antworten(e, () =>
        seiteAntworten({
          netz: () => fetch(r),
          ausVorrat: () => vorratFinden(schluessel('index.html', wurzel)),
          fristMs: VORRAT_VORGABEN.seitenFristMs,
        }),
      );
    case 'konfiguration':
      return antworten(e, async () => {
        const laufzeit = await caches.open(ZWISCHENSPEICHER.laufzeit);
        return konfigurationAntworten({
          netz: () => fetch(r),
          gemerkt: () => laufzeit.match(KONFIGURATION),
          merken: konfigurationMerken,
          basis,
        });
      });
    case 'spiegel':
      return antworten(e, () => spiegeln(e));
    case 'durch':
      return;
  }
});

// ---- Nachrichten der Seite ----

async function stand(): Promise<WorkerStand> {
  const ziel = await caches.open(MEIN_VORRAT);
  const pakete: Record<string, PaketStand> = {};
  for (const v of __PAKETE__) {
    const marke = await jsonLesen<{ fertig: boolean; bytes: number }>(ziel, META.paket(v.name));
    pakete[v.name] = { art: v.art, fertig: !!marke?.fertig, dateien: v.dateien, bytes: v.bytes };
  }
  return { fassung: FASSUNG, einstieg: __EINSTIEG__, pakete };
}

async function allenMelden(n: VomWorker): Promise<void> {
  for (const c of await sw.clients.matchAll({ includeUncontrolled: true })) c.postMessage(n);
}

let nachladenLauf: Promise<void> | null = null;

/** Holt die nachgeladenen Pakete in den Vorrat dieser Fassung; je Paket eine Meldung an alle Seiten. */
function nachladen(): Promise<void> {
  nachladenLauf ??= (async () => {
    const ziel = await caches.open(MEIN_VORRAT);
    for (const v of __PAKETE__.filter((p) => p.art === 'nachgeladen')) {
      if ((await jsonLesen<{ fertig: boolean }>(ziel, META.paket(v.name)))?.fertig) continue;
      try {
        await paketEinlagernMitMarke(v, ziel);
        await allenMelden({ art: 'paket', name: v.name, fertig: true });
      } catch (f) {
        // Speicher voll: den halben Satzkern wieder entfernen, der Platz gehört den Nutzerdaten.
        if (kontingentVoll(f)) await paketEntfernen(v, ziel).catch(() => undefined);
        await allenMelden({ art: 'paket', name: v.name, fertig: false, fehler: f instanceof Error ? f.name : String(f) });
      }
    }
  })().finally(() => (nachladenLauf = null));
  return nachladenLauf;
}

sw.addEventListener('message', (e) => {
  const n = e.data as AnWorker | null;
  switch (n?.art) {
    case 'stand':
      e.waitUntil(
        stand().then((s) => {
          const antwort: VomWorker = { art: 'stand', stand: s };
          if (e.ports[0]) e.ports[0].postMessage(antwort);
          else e.source?.postMessage(antwort);
        }),
      );
      return;
    case 'uebernehmen':
      e.waitUntil(sw.skipWaiting());
      return;
    case 'nachladen':
      e.waitUntil(nachladen());
      return;
    case 'grenzen':
      e.waitUntil(
        (async () => {
          await jsonSchreiben(await caches.open(ZWISCHENSPEICHER.meta), META.grenzen, { spiegelBytes: n.spiegelBytes });
          await spiegel.grenzenHalten(n.spiegelBytes);
        })(),
      );
      return;
  }
});

