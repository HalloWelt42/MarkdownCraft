/** Was die Bausteine der Leisten tun, an einer Stelle für Leisten, Schnellmenü, Gesten und Tastatur. */
import { AUSGABE } from '$ausgabe';
import { BAUSTEINE, type BausteinId } from '../../malerei/arbeitsplatz';
import type { FingerRolle } from '../../malerei/eingabe/gesten';
import type { FeldId, GestenZiel, KonstruktionWerkzeug } from '../../malerei/wahl';
import { istSvg } from '../../malerei/svg/lesen';
import { MALEREI } from '../../malerei/vorgaben';
import { M } from '../../texte/malerei';
import * as aktion from '../dienste/aktionen';
import { kuerzelText } from '../../kern/befehle';
import { hilfeOeffnen } from '../hilfe/zustand.svelte';
import { bildBenennen } from './bilder.svelte';
import type { Ort, Studio, Werkzeug } from './studio.svelte';

export interface Bedienung {
  tun(anker?: HTMLElement): void;
  an?: boolean;
  gesperrt?: boolean;
  /** Ein zweiter Tipp öffnet eine Auswahl; die Taste zeigt es mit einer kleinen Ecke. */
  mehr?: boolean;
}

export type TastenId = { [K in BausteinId]: (typeof BAUSTEINE)[K]['art'] extends 'taste' ? K : never }[BausteinId];
/** Was ohne Sync-Dienst nichts täte, fehlt in Ausgaben ohne Anbindungen. */
export const angeboten = (id: BausteinId): boolean => id !== 'sammlung' || AUSGABE.faehigkeiten.anbindungen;
export const istTaste = (id: BausteinId): id is TastenId => BAUSTEINE[id].art === 'taste';

export function feldUmschalten(s: Studio, id: FeldId, anker?: HTMLElement): void {
  const fest = s.wahl.felder.findIndex((f) => f.id === id);
  if (fest >= 0) s.wahl.felder.splice(fest, 1);
  else s.feld = s.feld?.id === id ? null : { id, anker: anker?.getBoundingClientRect() ?? null };
}
export const feldOffen = (s: Studio, id: FeldId): boolean => s.feld?.id === id || s.wahl.felder.some((f) => f.id === id);

/** Pinselwerkzeug: erst wählen, ein zweiter Tipp öffnet seine Pinsel. */
function werkzeug(s: Studio, w: Werkzeug, mitFeld = false): Bedienung {
  return {
    an: s.werkzeug === w,
    mehr: mitFeld,
    tun: (anker) => {
      if (s.werkzeug !== w) s.werkzeugWaehlen(w);
      else if (mitFeld) feldUmschalten(s, 'pinsel', anker);
    },
  };
}
const feld = (s: Studio, id: FeldId): Bedienung => ({ an: feldOffen(s, id), tun: (anker) => feldUmschalten(s, id, anker) });
const fingerRolle = (s: Studio, rolle: FingerRolle): Bedienung => ({
  an: s.wahl.finger.rolle === rolle,
  tun: () => (s.wahl.finger.rolle = s.wahl.finger.rolle === rolle ? 'bewegen' : rolle),
});

async function benennen(s: Studio): Promise<void> {
  const bild = await s.gesamtDatei('jpeg', false, MALEREI.sichern.namenSeite);
  if (bild) await bildBenennen(s.ordner, bild);
}

/** Bild aus einer Datei: beim Konstruieren als Objekt, sonst als neue Ebene. Ein SVG kommt immer mit änderbaren Formen. */
export async function dateiEinfuegen(s: Studio, datei: File): Promise<boolean> {
  try {
    if (istSvg(datei)) return await s.konstruktion.svgEinfuegen(await datei.text(), datei.name.replace(/\.[^.]+$/, ''));
    if (s.konstruktion.aktiv) return await s.konstruktion.bildEinfuegen(datei);
    const bild = await createImageBitmap(datei);
    s.bildDazu(bild, datei.name.replace(/\.[^.]+$/, '') || M.ebenen.eingefuegt);
    bild.close();
    return true;
  } catch {
    return false;
  }
}

/** Baustein je Werkzeug der Konstruktion. */
export const KONSTRUKTION_TASTEN = {
  waehlen: 'kWaehlen', linie: 'kLinie', zug: 'kZug', rechteck: 'kRechteck', kreis: 'kKreis', ellipse: 'kEllipse', vieleck: 'kVieleck', bogen: 'kBogen', kurve: 'kKurve', text: 'kText', mass: 'kMass', fuellen: 'kFuellen',
} as const satisfies Record<KonstruktionWerkzeug, BausteinId>;
function konstruktionstaste(s: Studio, id: TastenId): Bedienung {
  const w = (Object.keys(KONSTRUKTION_TASTEN) as KonstruktionWerkzeug[]).find((x) => KONSTRUKTION_TASTEN[x] === id) ?? 'waehlen';
  return { an: s.konstruktion.aktiv && s.konstruktion.wahl.werkzeug === w, tun: () => s.konstruktion.werkzeugWaehlen(w) };
}

export function bedienung(s: Studio, id: TastenId): Bedienung {
  const stelle = s.bild.ebenen.findIndex((e) => e.id === s.bild.aktiv);
  switch (id) {
    case 'pinsel': case 'wischen': case 'radieren': return werkzeug(s, id, true);
    case 'fuellen': case 'pipette': case 'auswahl': case 'verschieben': case 'hand': case 'messen': return werkzeug(s, id);
    case 'konstruktion': return { an: s.konstruktion.aktiv, mehr: true, tun: (anker) => (s.konstruktion.aktiv ? feldUmschalten(s, 'objekt', anker) : s.werkzeugWaehlen('konstruktion')) };
    case 'kWaehlen': case 'kLinie': case 'kZug': case 'kRechteck': case 'kKreis': case 'kEllipse': case 'kVieleck': case 'kBogen': case 'kKurve': case 'kText': case 'kMass': case 'kFuellen':
      return konstruktionstaste(s, id);
    case 'einrasten': return { an: s.konstruktion.wahl.fang.an, tun: () => (s.konstruktion.wahl.fang.an = !s.konstruktion.wahl.fang.an) };
    case 'maske': return { ...feld(s, id), an: feldOffen(s, id) || s.maskeOffen };
    case 'objekt': case 'schrift': case 'vorlagen': case 'sammlung': case 'studio': case 'finger': case 'farbe': case 'mischpalette': case 'ebenen': case 'anpassen': case 'referenz': case 'blatt': case 'ausgeben': case 'arbeitsplatz': case 'ansicht':
      return feld(s, id);
    case 'symmetrie': return { ...feld(s, id), an: feldOffen(s, id) || s.symmetrie.art !== 'aus' };
    case 'raster': return { ...feld(s, id), an: feldOffen(s, id) || s.raster.art !== 'aus' };
    case 'hilfslinien': return { an: s.wahl.hilfslinien.zeigen, tun: () => (s.wahl.hilfslinien.zeigen = !s.wahl.hilfslinien.zeigen) };
    case 'fingerWischen': return fingerRolle(s, 'wischen');
    case 'fingerMalen': return fingerRolle(s, 'malen');
    case 'farbtausch': return { tun: () => s.farbenTauschen() };
    case 'ebeneNeu': return { tun: () => s.ebeneDazu(), gesperrt: s.plaetze >= s.hoechstens };
    case 'ebeneHoch': return { tun: () => s.ebeneSchieben(1), gesperrt: stelle >= s.bild.ebenen.length - 1 };
    case 'ebeneRunter': return { tun: () => s.ebeneSchieben(-1), gesperrt: stelle <= 0 };
    case 'alphaSperre': return { an: s.aktive.alphaSperre, tun: () => s.ebeneAendern(s.aktive.id, { alphaSperre: !s.aktive.alphaSperre }) };
    case 'ebeneLeeren': return { tun: () => s.ebeneLeeren() };
    case 'zurueck': return { tun: () => s.zurueck(), gesperrt: !s.kannZurueck && !s.filter && !s.verwandelt && !s.konstruktion.entwurf && !s.messen.offen };
    case 'vor': return { tun: () => s.vor(), gesperrt: !s.kannVor };
    case 'kopieren': return { tun: () => s.kopieren() };
    case 'einfuegen': return { tun: () => s.einfuegen(), gesperrt: !s.hatAblage && !s.konstruktion.hatAblage };
    case 'auswahlWeg': return { tun: () => s.auswahlAufheben(), gesperrt: !s.hatAuswahl };
    case 'auswahlUmkehren': return { tun: () => s.auswahlUmkehren(), gesperrt: !s.hatAuswahl };
    case 'bildEinfuegen': return { tun: () => s.beiBildwahl() };
    case 'einpassen': return { tun: () => s.einpassen() };
    case 'ansichtFest': return { an: s.wahl.ansichtFest, tun: () => (s.wahl.ansichtFest = !s.wahl.ansichtFest) };
    case 'zoomRein': return { tun: () => s.zoomen(1.25) };
    case 'zoomRaus': return { tun: () => s.zoomen(0.8) };
    case 'spiegeln': return { an: s.ansicht.spiegel, tun: () => s.spiegeln() };
    case 'aufrecht': return { tun: () => s.aufrecht(), gesperrt: Math.abs(s.ansicht.drehung) < 0.001 };
    case 'allesAus': return { an: s.leistenAus, tun: () => (s.leistenAus = !s.leistenAus) };
    case 'formHalten': return { an: s.wahl.formHalten, tun: () => (s.wahl.formHalten = !s.wahl.formHalten) };
    case 'schliessen': return { tun: () => void aktion.ebeneHoeher() };
    case 'hilfe': return { tun: () => hilfeOeffnen('malbuch') };
    case 'bildname': return { tun: () => void benennen(s) };
    case 'schnellmenue': return { an: !!s.schnellmenue, tun: () => (s.schnellmenue = s.schnellmenue ? null : { x: s.groesse.b / 2, y: s.groesse.h / 2 }) };
  }
}

/** Fingergeste: führt den gewählten Baustein aus; das Schnellmenü öffnet sich am Finger. */
export function gesteAusfuehren(s: Studio, ziel: GestenZiel, ort: Ort): void {
  if (ziel === 'schnellmenue') s.schnellmenue = ort;
  else if (ziel !== 'nichts' && istTaste(ziel)) {
    const b = bedienung(s, ziel);
    if (!b.gesperrt) b.tun();
  }
}

const TASTEN: Record<string, TastenId> = {
  b: 'pinsel', s: 'wischen', e: 'radieren', g: 'fuellen', i: 'pipette', l: 'auswahl', v: 'verschieben', k: 'konstruktion', h: 'hand', n: 'messen', x: 'farbtausch', m: 'spiegeln',
  a: 'ansichtFest', f: 'farbe', p: 'ebenen', r: 'raster', '0': 'einpassen', '+': 'zoomRein', '-': 'zoomRaus',
};
/** Einfügen fehlt hier: Es kommt als Ereignis `paste`, damit auch Bilder aus anderen Programmen ankommen. */
const TASTEN_MIT: Record<string, TastenId> = { z: 'zurueck', c: 'kopieren', d: 'auswahlWeg', i: 'auswahlUmkehren' };
const TASTEN_FEST: Partial<Record<BausteinId, string>> = { vor: 'Mod+Shift+Z', einfuegen: 'Mod+V', allesAus: 'Tab', groesse: ', .' };
/** Ziffern wählen das Werkzeug, solange nichts entsteht; sonst gehören sie den Maßen. */
const ZIFFERN: Partial<Record<string, BausteinId>> = { 1: 'kWaehlen', 2: 'kLinie', 3: 'kZug', 4: 'kRechteck', 5: 'kKreis', 6: 'kVieleck', 7: 'kBogen', 8: 'kMass', 9: 'kFuellen' };
for (const [z, id] of Object.entries(ZIFFERN)) if (id) TASTEN_FEST[id] = z;

/** Kürzel eines Bausteins in der Schreibweise des Registers ("Mod+Z"); undefined, wenn er keins hat. */
export function kuerzelVon(id: BausteinId): string | undefined {
  const nach = (t: Record<string, TastenId>): string | undefined => Object.keys(t).find((k) => t[k] === id)?.toUpperCase();
  const mit = nach(TASTEN_MIT);
  return TASTEN_FEST[id] ?? (mit ? `Mod+${mit}` : nach(TASTEN));
}
/** Name mit Kürzel für den Hinweis an einer Taste. */
export function mitKuerzel(name: string, id: BausteinId): string {
  const k = kuerzelVon(id);
  return k ? `${name} (${id === 'groesse' ? k : kuerzelText(k)})` : name;
}

/** Schließt oder verwirft das Oberste; false, wenn nichts offen ist. */
function abbrechen(s: Studio): boolean {
  if (s.anordnen) s.anordnen = false;
  else if (s.feld || s.schnellmenue) {
    s.feld = null;
    s.schnellmenue = null;
  } else if (s.filter || s.verwandelt) s.offenesVerwerfen();
  else if (s.konstruktion.aktiv && s.konstruktion.zurueckziehen()) return true;
  else if (s.werkzeug === 'messen' && s.messen.zurueckziehen()) return true;
  else if (s.hatAuswahl) s.auswahlAufheben();
  else return false;
  return true;
}

const PFEILTASTEN: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
/** Tasten beim Konstruieren; true, wenn es eine war. */
function konstruktionsTaste(s: Studio, k: string, mit: boolean, umschalt: boolean): boolean {
  const o = s.konstruktion;
  const wahl = o.gewaehlt.length > 0;
  if (mit) {
    if (k === 'a') {
      o.werkzeugWaehlen('waehlen');
      o.allesWaehlen();
    } else if (k === 'j' && wahl) o.duplizieren();
    else if (k === 'd' && wahl) o.gewaehlt = [];
    else if (k === 'g' && wahl) umschalt ? o.aufloesen() : o.gruppieren();
    else return false;
    return true;
  }
  if (o.entwurf && /^[0-9]$/.test(k)) o.zifferAn?.(k);
  else if (ZIFFERN[k]) konstruktionstaste(s, ZIFFERN[k] as TastenId).tun();
  else if (k === 'enter' && o.entwurf) o.abschliessen();
  else if (k === 't') o.werkzeugWaehlen('text');
  else if (k === 'backspace' && o.entwurf) o.punktZurueck();
  else if ((k === 'delete' || k === 'backspace') && wahl) o.loeschen();
  else if (PFEILTASTEN[k] && wahl) {
    const [x, y] = PFEILTASTEN[k];
    o.schiebenUm(x * (umschalt ? 10 : 1), y * (umschalt ? 10 : 1));
  } else return false;
  return true;
}

/** Tasten ohne eigenen Baustein; true, wenn es eine war. */
function sondertaste(s: Studio, k: string, mit: boolean): boolean {
  if (mit) {
    if (k === 'a') s.auswahlAlles();
    else if (k === 'j') s.ebeneVerdoppeln();
    else return false;
    return true;
  }
  // Auf deutschen Tastaturen brauchen eckige Klammern eine Zusatztaste, deshalb auch Komma und Punkt.
  if (k === '[' || k === ',') s.groesseStufen(-1);
  else if (k === ']' || k === '.') s.groesseStufen(1);
  else if (k === 'tab') s.leistenAus = !s.leistenAus;
  else if (k === 'escape') return abbrechen(s);
  else if (s.werkzeug === 'messen' && k === 'enter') s.messen.abschliessen();
  else if (s.werkzeug === 'messen' && k === 'backspace') s.messen.punktZurueck();
  else if (k === 'enter' && (s.filter || s.verwandelt)) {
    if (s.verwandelt) s.verschiebenFertig();
    else s.offenesAbschliessen();
  } else if ((k === 'delete' || k === 'backspace') && s.hatAuswahl) s.ebeneLeeren();
  else return false;
  return true;
}

/** Kürzel der Malfläche; true, wenn die Taste eines war. */
export function taste(s: Studio, e: KeyboardEvent): boolean {
  if (e.altKey && e.key !== '[' && e.key !== ']') return false;
  const k = e.key.toLowerCase();
  const mit = e.metaKey || e.ctrlKey;
  if (s.konstruktion.aktiv && konstruktionsTaste(s, k, mit, e.shiftKey)) return true;
  if (sondertaste(s, k, mit)) return true;
  const id = mit ? (k === 'z' && e.shiftKey ? 'vor' : TASTEN_MIT[k]) : TASTEN[k];
  if (!id) return false;
  const b = bedienung(s, id);
  if (!b.gesperrt) b.tun();
  return true;
}
