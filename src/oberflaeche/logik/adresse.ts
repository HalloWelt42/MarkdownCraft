/**
 * Adressen der App (Deeplinks, PLAN.md): reine Abbildung zwischen Ort und Pfad, ohne Browser und Zustand.
 *
 *   /                                         Startseite
 *   /<speicher>/<bereich>/<pfad ohne .md>     Seite, `#anker` springt zum Abschnitt, `?ansicht=lesen|quelltext`
 *   /<speicher>/<bereich>/~begriffe           Begriffe des Bereichs
 *   /<speicher>/<bereich>/~handschrift/<pfad> Handschrift des Bereichs
 *   /~einstellungen/<tab>                     Einstellungen
 *   /~hilfe/<datei>                           Hilfe-Seite, `#anker` springt zum Abschnitt
 *
 * Pfadteile bleiben lesbar: Umlaute stehen wörtlich, Leerzeichen werden zu `_` (ein echter `_` zu `%5F`),
 * kodiert wird nur, was die Adresse sonst bräche.
 */
import type { RelPfad } from '../../ablage/schnittstelle';
import { HANDSCHRIFT_ENDUNG, HANDSCHRIFT_ORDNER } from '../../kern/pfade';

export { HANDSCHRIFT_ENDUNG, HANDSCHRIFT_ORDNER };

export type AdressAnsicht = 'bearbeiten' | 'lesen' | 'quelltext';

export const EINSTELLUNGS_TABS = ['darstellung', 'editor', 'speichern', 'dateien', 'sicherung', 'kalender', 'drucken', 'anbindungen', 'kuerzel', 'info'] as const;
export type AdressTab = (typeof EINSTELLUNGS_TABS)[number];

export type Ort =
  | { art: 'start' }
  | { art: 'einstellungen'; tab: AdressTab }
  | { art: 'hilfe'; datei?: string; anker?: string }
  | { art: 'seite'; speicher: string; bereich: string; seite?: string; anker?: string; ansicht?: AdressAnsicht }
  | { art: 'begriffe'; speicher: string; bereich: string }
  | { art: 'handschrift'; speicher: string; bereich: string; pfad?: string }
  /** Scanmappe: `pfad` ist der Ordner der Mappe im Bereich. */
  | { art: 'scan'; speicher: string; bereich: string; pfad: string }
  /** Übersicht, mit `mappe` der Ordner einer Mappe. */
  | { art: 'uebersicht'; speicher: string; bereich: string; mappe?: string };

/** Reservierte Namen hinter dem Bereich und auf oberster Ebene. */
export const SONDER = { begriffe: '~begriffe', handschrift: '~handschrift', scan: '~scan', uebersicht: '~uebersicht', einstellungen: '~einstellungen', hilfe: '~hilfe' } as const;

// ---------- Pfadteile ----------

/** Ein Pfadteil lesbar kodiert; ein führendes `~` wird kodiert, damit keine Seite einen Sondernamen trifft. */
export function teilKodieren(teil: string): string {
  if (teil === '.' || teil === '..') return teil.replace(/\./g, '%2E');
  let aus = '';
  for (const z of teil) {
    if (z === ' ') aus += '_';
    else if (z === '_') aus += '%5F';
    else if (z === '%' || z === '/' || z === '?' || z === '#' || z === '\\' || z === '"' || z === '<' || z === '>' || z === '`'
      || z === '^' || z === '{' || z === '}' || z === '|' || /[\u0000-\u001f\u007f]/.test(z)) {
      aus += encodeURIComponent(z);
    } else aus += z;
  }
  return aus.startsWith('~') ? `%7E${aus.slice(1)}` : aus;
}

export function teilLesen(teil: string): string {
  const mitLeer = teil.replace(/_/g, ' ');
  try {
    return decodeURIComponent(mitLeer);
  } catch {
    return mitLeer;
  }
}

function pfadKodieren(pfad: string): string {
  return pfad.split('/').filter(Boolean).map(teilKodieren).join('/');
}

/** Seitenpfad in der Adresse: `.md` entfällt, andere Endungen bleiben. */
export function seiteInAdresse(datei: RelPfad): string {
  return datei.toLowerCase().endsWith('.md') ? datei.slice(0, -3) : datei;
}

/** Mögliche Dateien zu einem Seitenpfad der Adresse, in der Reihenfolge der Prüfung. */
export function seitenKandidaten(adressPfad: string): RelPfad[] {
  return [`${adressPfad}.md`, adressPfad];
}

/** Datei einer Handschrift aus dem Pfad hinter `~handschrift` (FORMAT.md, Abschnitt Handschrift). */

export function handschriftDatei(pfad: string): RelPfad {
  return `${HANDSCHRIFT_ORDNER}/${pfad}${HANDSCHRIFT_ENDUNG}`;
}

/** Umkehrung: Pfad hinter `~handschrift` aus der Datei (ohne Ordner und Endung). */
export function handschriftAusDatei(datei: RelPfad): string {
  const ohneOrdner = datei.startsWith(`${HANDSCHRIFT_ORDNER}/`) ? datei.slice(HANDSCHRIFT_ORDNER.length + 1) : datei;
  return ohneOrdner.endsWith(HANDSCHRIFT_ENDUNG) ? ohneOrdner.slice(0, -HANDSCHRIFT_ENDUNG.length) : ohneOrdner;
}

// ---------- Bilden und Lesen ----------

/** `vorgabe` ist die Ansicht beim Öffnen (Einstellung); nur eine abweichende Ansicht steht in der Adresse. */
export function adresseBilden(ort: Ort, vorgabe: 'bearbeiten' | 'lesen' = 'bearbeiten'): string {
  switch (ort.art) {
    case 'start':
      return '/';
    case 'einstellungen':
      return `/${SONDER.einstellungen}/${ort.tab}`;
    case 'hilfe': {
      const datei = ort.datei ? `/${teilKodieren(ort.datei)}` : '';
      return `/${SONDER.hilfe}${datei}${ort.anker ? `#${encodeURIComponent(ort.anker)}` : ''}`;
    }
    case 'begriffe':
      return `${bereichsWurzel(ort.speicher, ort.bereich)}/${SONDER.begriffe}`;
    case 'handschrift': {
      const rest = ort.pfad ? `/${pfadKodieren(ort.pfad)}` : '';
      return `${bereichsWurzel(ort.speicher, ort.bereich)}/${SONDER.handschrift}${rest}`;
    }
    case 'scan':
      return `${bereichsWurzel(ort.speicher, ort.bereich)}/${SONDER.scan}/${pfadKodieren(ort.pfad)}`;
    case 'uebersicht':
      return `${bereichsWurzel(ort.speicher, ort.bereich)}/${SONDER.uebersicht}${ort.mappe ? `/${pfadKodieren(ort.mappe)}` : ''}`;
    case 'seite': {
      let aus = bereichsWurzel(ort.speicher, ort.bereich);
      if (ort.seite) aus += `/${pfadKodieren(ort.seite)}`;
      if (ort.ansicht && ort.ansicht !== vorgabe) aus += `?ansicht=${ort.ansicht}`;
      if (ort.anker) aus += `#${encodeURIComponent(ort.anker)}`;
      return aus;
    }
  }
}

function bereichsWurzel(speicher: string, bereich: string): string {
  return `/${teilKodieren(speicher)}/${teilKodieren(bereich)}`;
}

function ankerLesen(hash: string): string | undefined {
  const roh = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!roh) return undefined;
  try {
    return decodeURIComponent(roh);
  } catch {
    return roh;
  }
}

function ansichtLesen(suche: string): AdressAnsicht | undefined {
  const wert = new URLSearchParams(suche).get('ansicht');
  return wert === 'lesen' || wert === 'quelltext' || wert === 'bearbeiten' ? wert : undefined;
}

// ---------- Basis der App ----------
// Die App kann unter einem Unterpfad liegen (`basis`, etwa `/MarkdownCraft/` auf GitHub Pages, sonst `/`). Die Adressen
// oben gelten ab dort; nur der Router im Browser (dienste/adresse.svelte.ts) nimmt die Basis ab und setzt sie davor.

/** Pfad ohne die Basis der App (`/MarkdownCraft/~hilfe` wird `/~hilfe`); was nicht darunter liegt, bleibt. */
export function ohneBasis(pfadname: string, basis: string): string {
  if (basis === '/') return pfadname;
  if (pfadname === basis.slice(0, -1)) return '/';
  return pfadname.startsWith(basis) ? `/${pfadname.slice(basis.length)}` : pfadname;
}

/** Adresse unter der Basis der App (`/~hilfe` wird `/MarkdownCraft/~hilfe`). */
export function mitBasis(adresse: string, basis: string): string {
  return basis === '/' ? adresse : `${basis.slice(0, -1)}${adresse}`;
}

/** Ort aus `location.pathname` (ohne Basis), `location.search` und `location.hash`; Unbekanntes führt zur Startseite. */
export function adresseLesen(pfadname: string, suche = '', hash = ''): Ort {
  const roh = pfadname.split('/').filter(Boolean);
  if (roh.length === 0) return { art: 'start' };
  if (roh[0] === SONDER.einstellungen) {
    const tab = roh[1] as AdressTab | undefined;
    return { art: 'einstellungen', tab: tab && EINSTELLUNGS_TABS.includes(tab) ? tab : 'darstellung' };
  }
  if (roh[0] === SONDER.hilfe) {
    const anker = ankerLesen(hash);
    return { art: 'hilfe', ...(roh[1] ? { datei: teilLesen(roh[1]) } : {}), ...(anker ? { anker } : {}) };
  }
  if (roh.length < 2) return { art: 'start' };
  const speicher = teilLesen(roh[0]);
  const bereich = teilLesen(roh[1]);
  const rest = roh.slice(2);
  if (rest[0] === SONDER.begriffe) return { art: 'begriffe', speicher, bereich };
  if (rest[0] === SONDER.handschrift) {
    const pfad = rest.slice(1).map(teilLesen).join('/');
    return { art: 'handschrift', speicher, bereich, ...(pfad ? { pfad } : {}) };
  }
  if (rest[0] === SONDER.scan) {
    const pfad = rest.slice(1).map(teilLesen).join('/');
    return pfad ? { art: 'scan', speicher, bereich, pfad } : { art: 'seite', speicher, bereich };
  }
  if (rest[0] === SONDER.uebersicht) {
    const mappe = rest.slice(1).map(teilLesen).join('/');
    return { art: 'uebersicht', speicher, bereich, ...(mappe ? { mappe } : {}) };
  }
  const seite = rest.map(teilLesen).join('/');
  const ansicht = ansichtLesen(suche);
  const anker = ankerLesen(hash);
  return {
    art: 'seite', speicher, bereich,
    ...(seite ? { seite } : {}),
    ...(ansicht ? { ansicht } : {}),
    ...(anker ? { anker } : {}),
  };
}

/** Pfadteil ohne Suche und Anker: Wechselt er, entsteht ein neuer Verlaufseintrag, sonst wird ersetzt. */
export function adressKern(adresse: string): string {
  return adresse.replace(/[?#].*$/, '');
}

// ---------- Ort aus dem Zustand ----------

export interface OrtsZustand {
  /** Offener Einstellungs-Tab, sonst undefined. */
  einstellungen?: AdressTab;
  /** Offene Hilfe-Seite (liegt über Startseite und Bereich). */
  hilfe?: { datei: string; anker?: string };
  speicher?: string;
  bereich?: string;
  /** Datei der offenen Seite (nur wenn sie im Bereich liegt). */
  seite?: RelPfad;
  anker?: string;
  ansicht: AdressAnsicht;
  sonder?: { art: 'begriffe' } | { art: 'handschrift'; pfad?: string } | { art: 'scan'; pfad: string } | { art: 'uebersicht'; mappe?: string };
  /** Ein Bereich wartet auf "Fortsetzen": seine Adresse bleibt stehen. */
  wartet?: Ort;
}

export function ortAusZustand(z: OrtsZustand): Ort {
  if (z.einstellungen) return { art: 'einstellungen', tab: z.einstellungen };
  if (z.hilfe) return { art: 'hilfe', datei: z.hilfe.datei, ...(z.hilfe.anker ? { anker: z.hilfe.anker } : {}) };
  if (z.speicher && z.bereich) {
    const basis = { speicher: z.speicher, bereich: z.bereich };
    if (z.sonder?.art === 'begriffe') return { art: 'begriffe', ...basis };
    if (z.sonder?.art === 'handschrift') return { art: 'handschrift', ...basis, ...(z.sonder.pfad ? { pfad: z.sonder.pfad } : {}) };
    if (z.sonder?.art === 'scan') return { art: 'scan', ...basis, pfad: z.sonder.pfad };
    if (z.sonder?.art === 'uebersicht') return { art: 'uebersicht', ...basis, ...(z.sonder.mappe ? { mappe: z.sonder.mappe } : {}) };
    if (!z.seite) return { art: 'seite', ...basis };
    return {
      art: 'seite', ...basis, seite: seiteInAdresse(z.seite), ansicht: z.ansicht,
      ...(z.anker ? { anker: z.anker } : {}),
    };
  }
  return z.wartet ?? { art: 'start' };
}
