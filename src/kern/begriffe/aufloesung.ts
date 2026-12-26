/**
 * Auflösung eines Wiki-Ziels `[[...]]` nach FORMAT.md, als reine Logik ohne Ablage:
 *
 * 1. `~handschrift/...` zeigt auf Blätter und Hefte im Ordner `Handschrift/`, externe Adressen bleiben extern.
 * 2. Begriffe samt Varianten (Groß/Klein egal), zuerst die der Mappen der Seite von innen nach außen, dann die des
 *    ganzen Bereichs (`mappenKette`). Ziel eines Begriffs: Pfad (mit `#Anker`), Adresse oder `-> Begriff`;
 *    Ketten werden verfolgt (eine Weiterleitung sucht von der Mappe ihres Begriffs aus), Kreise erkannt. Zeigt ein
 *    Begriff ins Leere, geht die Suche mit Titel und Pfad weiter.
 * 3. Seitentitel (bei gleichen Titeln gewinnt der kürzeste Pfad, bei gleichem Namen mit anderer Endung `.md` vor
 *    `.markdown` vor `.txt`), 4. Pfad ohne Endung, bei wörtlichem Text auch mit Endung (`probe.txt` neben `probe.md`),
 * 5. bei einem Pfad, der nicht mehr stimmt (Seite verschoben oder umbenannt), sein letzter Teil wie ein Titel.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import type { Begriff, BegriffKennung, LinkZiel } from '../vertrag';
import { dateiName, dokumentArt, elternPfad, endung, istOrdnerSeitenName, natuerlich, SEITEN_ENDUNGEN } from '../pfade';
import { begriffSchluessel, mappeNormal, mappeSchluessel, weiterleitungAuf } from './tabelle';

import { HANDSCHRIFT_VORSILBE, seiteAusAnker } from '../links';
export { HANDSCHRIFT_VORSILBE };
export const HANDSCHRIFT_ORDNER = 'Handschrift';
export const HANDSCHRIFT_ENDUNG = '.handschrift.svg';
export { HEFT_DATEI } from '../pfade';

export interface SeitenInfo {
  pfad: RelPfad;
  titel: string;
}

export interface AufloesungsQuelle {
  begriffe: readonly Begriff[];
  seiten: readonly SeitenInfo[];
  /** Alle Dateien und Ordner des Bereichs (für Handschrift). */
  eintraege: readonly { pfad: RelPfad; art: 'datei' | 'ordner' }[];
}

/**
 * Wie ein Ziel aufgelöst wurde. `stufe`: über den Namen eines Begriffs, über eine Variante, über den letzten Teil
 * eines veralteten Pfads, direkt über Titel oder Pfad, oder gar nicht. `kette` nennt die benutzten Begriffe.
 */
export interface Aufloesung {
  ziel: LinkZiel;
  kette: Begriff[];
  stufe: 'name' | 'variante' | 'rest' | 'direkt' | 'fehlt';
}

/**
 * Mappen, deren Begriffe ein Link auf der Seite `von` findet, innerste zuerst, zuletzt `''` für den ganzen Bereich
 *: der Pfad der Seite ohne Endung (eine Seite mit Unterseiten ist selbst eine Mappe) und alle Ordner
 * darüber. `Astrax/Wirtschaft.md` -> `Astrax/Wirtschaft`, `Astrax`, `''`. Ohne Seite nur der ganze Bereich.
 */
export function mappenKette(von?: RelPfad): string[] {
  if (!von) return [''];
  const stamm = istOrdnerSeitenName(dateiName(von)) && elternPfad(von) ? elternPfad(von) : ohneEndungPfad(von);
  return mappenKetteAb(stamm);
}

/** Die Mappe selbst und alle darüber bis zum ganzen Bereich (`''`). */
export function mappenKetteAb(mappe: string): string[] {
  const kette: string[] = [];
  let m = mappeNormal(mappe);
  while (m) {
    kette.push(m);
    m = m.includes('/') ? m.slice(0, m.lastIndexOf('/')) : '';
  }
  kette.push('');
  return kette;
}

/** Die Kennung eines Begriffs (Name und Mappe), etwa für `LinkZiel.ueber`. */
export function kennungVon(b: Begriff): BegriffKennung {
  return { name: b.name, mappe: b.mappe };
}

interface BegriffTreffer {
  begriff: Begriff;
  variante: boolean;
}

const HOECHSTE_KETTE = 32;

/** Pfad ohne Endung. */
function ohneEndungPfad(pfad: RelPfad): string {
  const e = endung(pfad);
  return e ? pfad.slice(0, -e.length) : pfad;
}

/** Vorrang bei gleichem Namen mit anderer Endung, wie im Seitenbaum: `.md`, `.markdown`, `.txt`, dann der Rest. */
function endungsRang(pfad: RelPfad): number {
  const i = (SEITEN_ENDUNGEN as readonly string[]).indexOf(endung(pfad));
  return i < 0 ? SEITEN_ENDUNGEN.length : i;
}

/** Flache Seiten zuerst, dann nach Namen, bei gleichem Namen nach Endung. */
function seitenVorrang(a: SeitenInfo, b: SeitenInfo): number {
  return a.pfad.split('/').length - b.pfad.split('/').length
    || natuerlich.compare(ohneEndungPfad(a.pfad), ohneEndungPfad(b.pfad))
    || endungsRang(a.pfad) - endungsRang(b.pfad)
    || natuerlich.compare(a.pfad, b.pfad);
}

/** Pfad ohne Endung; bei `Ordner/index.md` auch der Ordner. */
function pfadSchluessel(pfad: RelPfad): string[] {
  const schluessel = [begriffSchluessel(pfad), begriffSchluessel(ohneEndungPfad(pfad))];
  if (istOrdnerSeitenName(dateiName(pfad)) && elternPfad(pfad)) schluessel.push(begriffSchluessel(elternPfad(pfad)));
  return schluessel;
}

export class Aufloeser {
  /** Je Mappe (Schlüssel) die Namen und Varianten ihrer Begriffe. */
  private readonly begriffe = new Map<string, Map<string, BegriffTreffer>>();
  private readonly titel = new Map<string, RelPfad>();
  private readonly pfade = new Map<string, RelPfad>();
  private readonly eintraege = new Map<string, { pfad: RelPfad; art: 'datei' | 'ordner' }>();

  constructor(q: AufloesungsQuelle) {
    const ebene = (b: Begriff) => {
      const m = mappeSchluessel(b.mappe);
      const vorhanden = this.begriffe.get(m);
      if (vorhanden) return vorhanden;
      const neu = new Map<string, BegriffTreffer>();
      this.begriffe.set(m, neu);
      return neu;
    };
    for (const b of q.begriffe) {
      const e = ebene(b);
      const s = begriffSchluessel(b.name);
      if (!e.has(s) || e.get(s)?.variante) e.set(s, { begriff: b, variante: false });
    }
    for (const b of q.begriffe) {
      const e = ebene(b);
      for (const v of b.varianten) {
        const s = begriffSchluessel(v);
        if (!e.has(s)) e.set(s, { begriff: b, variante: true });
      }
    }
    const seiten = [...q.seiten].sort(seitenVorrang);
    for (const s of seiten) {
      const t = begriffSchluessel(s.titel);
      if (t && !this.titel.has(t)) this.titel.set(t, s.pfad);
      for (const p of pfadSchluessel(s.pfad)) if (!this.pfade.has(p)) this.pfade.set(p, s.pfad);
    }
    for (const e of q.eintraege) this.eintraege.set(begriffSchluessel(e.pfad), e);
  }

  /** Begriff zu einem Namen oder einer Variante, gesucht in den Mappen von `kette` (innerste zuerst). */
  begriff(name: string, kette: readonly string[] = ['']): Begriff | undefined {
    return this.treffer(name, kette)?.begriff;
  }

  private treffer(name: string, kette: readonly string[]): BegriffTreffer | undefined {
    const s = begriffSchluessel(name);
    for (const m of kette) {
      const t = this.begriffe.get(mappeSchluessel(m))?.get(s);
      if (t) return t;
    }
    return undefined;
  }

  /** Seite zu einem Titel. */
  seiteMitTitel(titel: string): RelPfad | undefined {
    return this.titel.get(begriffSchluessel(titel));
  }

  /** `mappen`: die Mappen, deren Begriffe gelten, innerste zuerst (`mappenKette` der Seite des Links). */
  aufloesen(roh: string, mappen: readonly string[] = ['']): Aufloesung {
    const { seite, anker } = zerlegen(roh.trim());
    if (!seite) return { ziel: { art: 'seite', pfad: '', anker }, kette: [], stufe: 'direkt' };
    const erster = this.treffer(seite, mappen);
    const kette: Begriff[] = [];
    const mitKette = (ziel: LinkZiel, stufe: Aufloesung['stufe']): Aufloesung => {
      if (ziel.art !== 'fehlt' && kette[0]) ziel.ueber = kennungVon(kette[0]);
      return { ziel, kette, stufe };
    };
    const ueber = this.ueberBegriffe(seite, anker, mappen, kette, new Set());
    if (ueber && erster) return mitKette(ueber, erster.variante ? 'variante' : 'name');
    kette.length = 0;
    const direkt = this.direkt(seite, anker);
    if (direkt) return { ziel: direkt, kette: [], stufe: 'direkt' };
    const rest = this.ueberRest(seite, anker, mappen, kette, new Set());
    if (rest) return kette.length ? mitKette(rest, 'rest') : { ziel: rest, kette: [], stufe: 'rest' };
    return { ziel: { art: 'fehlt', ziel: seite }, kette: [], stufe: 'fehlt' };
  }

  /** Begriff (mit Kette) zu `name`; null, wenn es keinen gibt oder er ins Leere zeigt. */
  private ueberBegriffe(name: string, anker: string | undefined, mappen: readonly string[], kette: Begriff[], besucht: Set<string>): LinkZiel | null {
    const treffer = this.treffer(name, mappen);
    if (!treffer) return null;
    const b = treffer.begriff;
    const schluessel = `${mappeSchluessel(b.mappe)}\u0000${begriffSchluessel(b.name)}`;
    if (besucht.has(schluessel) || besucht.size >= HOECHSTE_KETTE) return null;
    besucht.add(schluessel);
    kette.push(b);
    const weiter = weiterleitungAuf(b.ziel);
    if (weiter !== null) {
      const { seite, anker: zielAnker } = zerlegen(weiter);
      // Eine Weiterleitung sucht von der Mappe ihres Begriffs aus, nicht von der Seite des Links.
      return this.ueberBegriffe(seite, anker ?? zielAnker, mappenKetteAb(b.mappe), kette, besucht) ?? this.direkt(seite, anker ?? zielAnker);
    }
    const { seite, anker: zielAnker } = zerlegen(b.ziel.trim());
    if (!seite) return null;
    return this.direkt(seite, anker ?? zielAnker, true);
  }

  /** Ohne Begriffe: Handschrift, Adresse, Titel, Pfad. `pfadZuerst` für Ziele aus der Begriffe-Datei. */
  private direkt(seite: string, anker: string | undefined, pfadZuerst = false): LinkZiel | null {
    if (seite.toLowerCase().startsWith(HANDSCHRIFT_VORSILBE)) return this.handschrift(seite.slice(HANDSCHRIFT_VORSILBE.length), anker);
    if (istAdresse(seite)) return { art: 'extern', adresse: anker === undefined ? seite : `${seite}#${anker}` };
    const titel = this.titel.get(begriffSchluessel(seite));
    const pfad = this.pfade.get(begriffSchluessel(seite));
    // Ziel aus der Begriffe-Datei, dessen Seite verschoben wurde: der letzte Teil wie ein Titel.
    const rest = pfadZuerst && seite.includes('/') ? this.titel.get(begriffSchluessel(seite.slice(seite.lastIndexOf('/') + 1))) : undefined;
    const treffer = pfadZuerst ? (pfad ?? titel ?? rest) : (titel ?? pfad);
    return treffer ? { art: 'seite', pfad: treffer, anker } : null;
  }

  /** Ein Pfad, den es nicht mehr gibt: sein letzter Teil als Begriff oder Titel. */
  private ueberRest(seite: string, anker: string | undefined, mappen: readonly string[], kette: Begriff[], besucht: Set<string>): LinkZiel | null {
    if (!seite.includes('/') || seite.toLowerCase().startsWith(HANDSCHRIFT_VORSILBE) || istAdresse(seite)) return null;
    const rest = seite.slice(seite.lastIndexOf('/') + 1);
    if (!rest) return null;
    const ueber = this.ueberBegriffe(rest, anker, mappen, kette, besucht);
    if (ueber) return ueber;
    kette.length = 0;
    return this.direkt(rest, anker);
  }

  /**
   * `Stapel/Blatt` -> `Handschrift/Stapel/Blatt.handschrift.svg`, mit `#Seite 2` auf dieser Seite des Blatts;
   * `Heft#Seite 3` -> Heftordner mit Seite 3.
   */
  private handschrift(rest: string, anker: string | undefined): LinkZiel | null {
    const basis = `${HANDSCHRIFT_ORDNER}/${rest.replace(/^\/+|\/+$/g, '')}`;
    const blatt = this.eintraege.get(begriffSchluessel(basis + HANDSCHRIFT_ENDUNG)) ?? this.eintraege.get(begriffSchluessel(basis));
    // Nur ein Seitenanker ("Seite 2", "2") ist eine Seite; ein anderer Anker öffnet das Blatt auf der ersten.
    const seite = seiteAusAnker(anker);
    if (blatt?.art === 'datei' && blatt.pfad.toLowerCase().endsWith(HANDSCHRIFT_ENDUNG)) {
      return { art: 'handschrift', pfad: blatt.pfad, ...(seite !== undefined ? { seite } : {}) };
    }
    if (blatt?.art !== 'ordner') return null;
    return { art: 'handschrift', pfad: blatt.pfad, seite };
  }
}

/** Externe Adresse (`https://`, `mailto:`, `tel:` und andere `schema://`); ein Titel wie "Notiz: Montag" ist keine. */
export function istAdresse(ziel: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:\/\/|mailto:|tel:)/i.test(ziel.trim());
}

/** `Seite#Anker` in Seite und Anker (Anker ohne Rand-Leerraum, leer = keiner). */
export function zerlegen(ziel: string): { seite: string; anker?: string } {
  const raute = ziel.indexOf('#');
  if (raute < 0) return { seite: ziel.trim() };
  const anker = ziel.slice(raute + 1).trim();
  return { seite: ziel.slice(0, raute).trim(), anker: anker || undefined };
}

/**
 * Pfad einer Seite, wie ihn die Begriffe-Datei und Wiki-Links schreiben: Markdown ohne Endung (Ordnerseite: der
 * Ordner), wörtlicher Text mit Endung. So trifft `probe.txt` neben `probe.md` genau die Textdatei, denn ohne Endung
 * hat Markdown Vorrang.
 */
export function seitenZielPfad(pfad: RelPfad): string {
  if (dokumentArt(pfad) === 'text') return pfad;
  return istOrdnerSeitenName(dateiName(pfad)) && elternPfad(pfad) ? elternPfad(pfad) : ohneEndungPfad(pfad);
}
