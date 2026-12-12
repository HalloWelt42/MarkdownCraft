/**
 * Anschluss der Seite an den Service Worker: anmelden, Stand des Vorrats zeigen, nachgeladene Pakete
 * anstoßen, dauerhaften Speicher erbitten und Fassungswechsel nach `fassung.ts` steuern. Nur in der Web-App im
 * sicheren Kontext (`main.ts`); die Desktop-App bringt alles selbst mit.
 */
import { ruhe } from '../kern/ruhe';
import { fassungEntscheiden, type FassungsAnlass } from './fassung';
import { VORRAT_VORGABEN, WORKER_DATEI, type AnWorker, type PaketStand, type VomWorker, type WorkerStand } from './regeln';

export type VorratArt = 'aus' | 'laedt' | 'bereit' | 'fehler';

class Vorrat {
  /** `aus`: kein Service Worker (Desktop-App, Entwicklung, unsicherer Ursprung). */
  art = $state<VorratArt>('aus');
  /**
   * Kennung des Vorrats, aus dem diese Seite stammt (Version und Prüfsumme). Leer, solange der aktive Worker einen
   * anderen Stand hält, etwa nach Übernahme durch einen anderen Tab: Sie gehört dann nicht zum laufenden Code.
   */
  fassung = $state('');
  pakete = $state.raw<Record<string, PaketStand>>({});
  /** Eine neue Version liegt bereit und konnte nicht von selbst geladen werden: der Kopf zeigt die Taste. */
  neueVersion = $state(false);
  /** Speicher dauerhaft gewährt (null: unbekannt). */
  dauerhaft = $state<boolean | null>(null);
  /** Belegung des Speichers dieser App in Bytes (null: unbekannt). */
  belegt = $state<number | null>(null);
}

export const vorrat = new Vorrat();

/** Ist ein Paket vollständig im Vorrat (etwa `satzkern` für PDF ohne Netz)? */
export function paketBereit(name: string): boolean {
  return !!vorrat.pakete[name]?.fertig;
}

const VERSUCHT = 'klartext.vorrat.versucht';

interface Lauf {
  reg: ServiceWorkerRegistration;
  container: ServiceWorkerContainer;
  einstieg: string;
  start: number;
  /**
   * Nach dem nächsten Wechsel des Workers neu laden (nur wenn die Seite es selbst angestoßen hat); `eingabeEgal` wie
   * bei der Entscheidung (die Taste zählt die letzte Eingabe nicht).
   */
  neuLaden: { eingabeEgal: boolean } | null;
  /** Ein anderer Tab hat übernommen; diese Seite ist älter als der aktive Worker. */
  veraltet: boolean;
}

let lauf: Lauf | null = null;
/** Einstiegsskript des aktiven Workers; weicht es von dem der Seite ab, ist die Seite eine andere Fassung. */
let einstiegAktiv = '';

function frage(worker: ServiceWorker, frist = 5_000): Promise<WorkerStand | null> {
  const kanal = new MessageChannel();
  return new Promise((ok) => {
    const uhr = setTimeout(() => ok(null), frist);
    kanal.port1.onmessage = (e: MessageEvent<VomWorker>) => {
      clearTimeout(uhr);
      ok(e.data?.art === 'stand' ? e.data.stand : null);
    };
    worker.postMessage({ art: 'stand' } satisfies AnWorker, [kanal.port2]);
  });
}

function senden(worker: ServiceWorker | null | undefined, n: AnWorker): void {
  worker?.postMessage(n);
}

function versucht(fassung: string): boolean {
  try {
    return sessionStorage.getItem(VERSUCHT) === fassung;
  } catch {
    return false;
  }
}

function versuchMerken(fassung: string): void {
  try {
    sessionStorage.setItem(VERSUCHT, fassung);
  } catch {
    /* ohne Speicher: höchstens ein Versuch mehr */
  }
}

async function standLesen(): Promise<void> {
  const aktiv = lauf?.reg.active;
  if (!aktiv) return;
  const s = await frage(aktiv);
  if (!s) return;
  einstiegAktiv = s.einstieg;
  vorrat.fassung = lauf?.einstieg && s.einstieg === lauf.einstieg ? s.fassung : '';
  vorrat.pakete = s.pakete;
  const fertig = Object.values(s.pakete).filter((p) => p.art === 'pflicht').every((p) => p.fertig);
  vorrat.art = fertig ? 'bereit' : 'laedt';
  if (!fertig) return;
  if (Object.values(s.pakete).some((p) => p.art === 'nachgeladen' && !p.fertig)) senden(aktiv, { art: 'nachladen' });
  void speicherPruefen();
}

/** Dauerhaften Speicher erbitten: in der installierten App immer, im Browser nur, wo er nicht mit einem Dialog fragt. */
async function speicherPruefen(): Promise<void> {
  const speicher = navigator.storage;
  if (!speicher) return;
  try {
    let dauerhaft = (await speicher.persisted?.()) ?? null;
    const installiert = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
    const fragtMitDialog = /firefox/i.test(navigator.userAgent);
    if (dauerhaft === false && (installiert || !fragtMitDialog)) dauerhaft = (await speicher.persist?.()) ?? dauerhaft;
    vorrat.dauerhaft = dauerhaft;
    vorrat.belegt = (await speicher.estimate?.())?.usage ?? null;
  } catch {
    /* unbekannt */
  }
}

/** Prüft, ob eine neue Fassung geladen werden kann, und tut, was `fassung.ts` sagt. Liefert, ob etwas geschieht. */
export async function fassungAnlass(anlass: FassungsAnlass): Promise<boolean> {
  const l = lauf;
  if (!l || !l.container.controller) return false;
  const wartend = l.reg.waiting;
  const stand = wartend ? await frage(wartend) : null;
  if (wartend && !stand) return false;
  const ziel = stand?.fassung ?? vorrat.fassung;
  const schritt = fassungEntscheiden({
    wartet: !!wartend || l.veraltet,
    gleich: !!stand && !!l.einstieg && stand.einstieg === l.einstieg,
    ruhig: ruhe.ruhig({ eingabeEgal: anlass === 'taste' }),
    versucht: versucht(ziel),
    imStartfenster: Date.now() - l.start < VORRAT_VORGABEN.startfensterMs,
    anlass,
  });
  switch (schritt) {
    case 'nichts':
      vorrat.neueVersion = !!wartend || l.veraltet;
      return false;
    case 'taste':
      vorrat.neueVersion = true;
      return false;
    case 'uebernehmen':
      senden(wartend, { art: 'uebernehmen' });
      vorrat.neueVersion = false;
      return true;
    case 'neu_laden':
      versuchMerken(ziel);
      if (wartend) {
        l.neuLaden = { eingabeEgal: anlass === 'taste' };
        senden(wartend, { art: 'uebernehmen' });
      } else {
        location.reload();
      }
      return true;
  }
}

/** Sucht beim Server nach einer neuen Fassung ("App aktualisieren", Takt). */
export async function nachFassungSehen(anlass: FassungsAnlass = 'takt'): Promise<boolean> {
  const l = lauf;
  if (!l) return false;
  try {
    await l.reg.update();
  } catch {
    /* ohne Netz oder Anmeldung: die alte Fassung bleibt */
  }
  const installiert = l.reg.installing;
  if (installiert) await new Promise<void>((ok) => installiert.addEventListener('statechange', () => installiert.state !== 'installing' && ok()));
  return fassungAnlass(anlass);
}

/** Grenze des Medienspiegels an den Worker (Einstellung "Bilder ohne Netz"). */
export function spiegelGrenzeMelden(bytes: number): void {
  senden(lauf?.container.controller, { art: 'grenzen', spiegelBytes: bytes });
}

export interface VorratStart {
  /** Einstiegsskript dieser Seite (`new URL(import.meta.url).pathname` im Einstieg). */
  einstieg: string;
  container?: ServiceWorkerContainer;
}

export async function vorratStarten(o: VorratStart): Promise<void> {
  const container = o.container ?? navigator.serviceWorker;
  let reg: ServiceWorkerRegistration;
  try {
    // Der Worker liegt in der Wurzel der App und gilt nur für sie (auf GitHub Pages nur unter ihrem Unterpfad).
    const wurzel = import.meta.env.BASE_URL;
    reg = await container.register(`${wurzel}${WORKER_DATEI}`, { scope: wurzel, updateViaCache: 'none' });
  } catch {
    vorrat.art = 'fehler';
    return;
  }
  const l: Lauf = { reg, container, einstieg: o.einstieg, start: Date.now(), neuLaden: null, veraltet: false };
  lauf = l;
  vorrat.art = 'laedt';

  container.addEventListener('controllerchange', () => {
    const neuLaden = l.neuLaden;
    l.neuLaden = null;
    // Zwischen Entscheidung und Wechsel vergeht die Aktivierung des Workers; wurde inzwischen etwas begonnen, lädt
    // die Seite nicht: Sie ist dann eine ältere Fassung (die vorige bleibt im Vorrat) und zeigt die Taste.
    if (neuLaden && ruhe.ruhig(neuLaden)) {
      location.reload();
      return;
    }
    // Erste Installation (der Worker übernimmt die Seite) oder ein anderer Tab hat übernommen.
    void standLesen().then(() => {
      l.veraltet = !!l.einstieg && !!einstiegAktiv && einstiegAktiv !== l.einstieg && !reg.waiting;
      if (l.veraltet) void fassungAnlass('takt');
    });
  });
  container.addEventListener('message', (e: MessageEvent<VomWorker>) => {
    if (e.data?.art === 'paket') void standLesen();
  });
  reg.addEventListener('updatefound', () => {
    const neu = reg.installing;
    neu?.addEventListener('statechange', () => {
      // Eine neue Fassung neben einer laufenden: entscheiden, ob und wann sie lädt (im Startfenster gilt der Start).
      if (neu.state === 'installed' && container.controller) void fassungAnlass(Date.now() - l.start < VORRAT_VORGABEN.startfensterMs ? 'start' : 'takt');
      if (neu.state === 'activated') void standLesen();
    });
  });

  await standLesen();
  if (!reg.active) {
    // Erste Installation: Der Worker holt den Vorrat; danach übernimmt er die Seite (controllerchange).
    const wartet = reg.installing ?? reg.waiting;
    wartet?.addEventListener('statechange', () => {
      if (wartet.state === 'activated') void standLesen();
      if (wartet.state === 'redundant') vorrat.art = 'fehler';
    });
  }
  void nachFassungSehen('start');

  setInterval(() => {
    if (document.visibilityState === 'visible') void nachFassungSehen('takt');
  }, VORRAT_VORGABEN.pruefTaktMs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void nachFassungSehen('sichtbar');
  });
}
