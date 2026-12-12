/**
 * Was der Kopf über den Stand des offenen Dokuments sagt, ohne Oberfläche: "Gespeichert 22:41",
 * "Speichert ...", "Wartet auf Netz" bzw. "Wartet auf Anmeldung", "Nicht gespeichert" mit Ursache,
 * Konflikt. Einzige Stelle für diese Regel.
 */
import type { OffenesDokument } from '../../kern/vertrag';
import { T } from '../../texte/huelle';
import { uhrzeitText } from '../logik/text';

export type SpeicherAnzeige =
  /** Steht in der Datei; ohne Zeitpunkt ohne Uhrzeit, eine Sicherung vor dem ersten Schreiben ganz ohne Text. */
  | { art: 'gespeichert'; text: string; titel: string }
  | { art: 'speichert'; text: string }
  /** Liegt im Gerät und geht raus, sobald Verbindung besteht. */
  | { art: 'wartet'; text: string; titel: string }
  /** Automatisch speichern ist an und gleich dran. */
  | { art: 'gleich'; titel: string }
  /** Nicht gespeichert, ohne dass etwas schiefging; `speichern` bietet die Taste an. */
  | { art: 'nicht'; text: string; ursache: string; speichern: boolean }
  | { art: 'fehler'; text: string; ursache: string }
  | { art: 'konflikt'; text: string };

export interface AnzeigeLage {
  /** Text liegt im Gerät und wartet auf Verbindung (Ablage mit Ausgang). */
  wartet: boolean;
  /** Es wartet, weil die Anmeldung abgelaufen ist. */
  anmeldung?: boolean;
  /** Es wartet hinter einem vorgemerkten Umbau, der eine Entscheidung braucht. */
  wahl?: boolean;
  /** Der Ort speichert automatisch. */
  automatisch: boolean;
  /** Sicherung eines neuen Dokuments, noch ohne Ort; `ortName` sagt, wo gesichert wird ("Im Browser"). */
  ohneOrt: boolean;
  ortName: string;
  jetzt?: number;
}

export function speicherAnzeige(dok: Pick<OffenesDokument, 'pfad' | 'zustand' | 'fassung' | 'meldung'>, lage: AnzeigeLage): SpeicherAnzeige {
  switch (dok.zustand) {
    case 'konflikt':
      return { art: 'konflikt', text: T.kopf.konflikt };
    case 'fehler':
      return { art: 'fehler', text: T.speichern.nicht, ursache: dok.meldung ?? T.kopf.fehler };
    case 'speichert':
      return { art: 'speichert', text: T.speichern.speichert };
    case 'ungespeichert':
      if (dok.pfad === undefined) return { art: 'nicht', text: T.speichern.nicht, ursache: T.speichern.ursacheOhneOrt, speichern: false };
      if (!lage.automatisch) return { art: 'nicht', text: T.speichern.nicht, ursache: T.speichern.ursacheAus, speichern: true };
      return { art: 'gleich', titel: T.speichern.gleich };
    case 'gespeichert':
      if (lage.wartet && lage.wahl) return { art: 'wartet', text: T.speichern.wartetWahl, titel: T.speichern.wartetWahlTitel };
      if (lage.wartet && lage.anmeldung) return { art: 'wartet', text: T.speichern.wartetAnmeldung, titel: T.speichern.wartetAnmeldungTitel };
      if (lage.wartet) return { art: 'wartet', text: T.speichern.wartet, titel: T.speichern.wartetTitel };
      return gespeichert(dok, lage);
  }
}

function gespeichert(dok: Pick<OffenesDokument, 'fassung'>, lage: AnzeigeLage): SpeicherAnzeige {
  const zeit = dok.fassung ? uhrzeitText(dok.fassung.geaendert, lage.jetzt) : '';
  if (lage.ohneOrt) {
    // Vor dem ersten Schreiben liegt noch nichts im Speicher; es gibt auch nichts zu verlieren.
    if (!zeit) return { art: 'gespeichert', text: '', titel: T.speichern.sicherungFolgt(lage.ortName) };
    return { art: 'gespeichert', text: T.speichern.gesichert(zeit), titel: T.speichern.gesichertTitel(lage.ortName) };
  }
  const text = zeit ? T.speichern.gespeichert(zeit) : T.kopf.gespeichert;
  return { art: 'gespeichert', text, titel: text };
}

/** Wie deutlich ein Zustand ist, in den Farben des Speicherzustands: ruhig grau, merklich im Akzent, deutlich in Rot. */
export type ZustandStufe = 'ruhig' | 'merklich' | 'deutlich';

/**
 * Was der Kopf über das Netz sagt: ohne Netz, Anmeldung abgelaufen, neue Version wartet; dazu vorgemerkte
 * Umbauten und wie viele davon eine Entscheidung brauchen.
 */
export interface NetzLageKopf {
  ohneNetz: boolean;
  anmeldung: boolean;
  neueVersion: boolean;
  umbauten?: number;
  klaeren?: number;
}

const RANG: Record<ZustandStufe, number> = { ruhig: 1, merklich: 2, deutlich: 3 };

function speicherStufe(a: SpeicherAnzeige): ZustandStufe | null {
  switch (a.art) {
    case 'gespeichert':
      return null;
    case 'speichert':
    case 'gleich':
    case 'wartet':
      return 'ruhig';
    case 'nicht':
      return 'merklich';
    case 'fehler':
    case 'konflikt':
      return 'deutlich';
  }
}

/**
 * Punkt am Seitenmenü, wenn Speicherzustand und Netz im engen Kopf dort stehen: die deutlichste Stufe von
 * beiden, nichts, solange alles gespeichert und verbunden ist.
 */
export function zustandStufe(speicher: SpeicherAnzeige | null, netz: NetzLageKopf): ZustandStufe | null {
  const stufen: (ZustandStufe | null)[] = [
    speicher ? speicherStufe(speicher) : null,
    netz.ohneNetz || (netz.umbauten ?? 0) > 0 ? 'ruhig' : null,
    netz.anmeldung || netz.neueVersion || (netz.klaeren ?? 0) > 0 ? 'merklich' : null,
  ];
  return stufen.reduce<ZustandStufe | null>((h, s) => (s && (!h || RANG[s] > RANG[h]) ? s : h), null);
}

export interface KopfZustand {
  /** Punkt am Seitenmenü; nichts, solange alles gespeichert und verbunden ist. */
  stufe: ZustandStufe | null;
  /** Kurz in Worten, für Titel und Beschriftung des Seitenmenüs. */
  texte: string[];
}

/** Zustand für den Knopf des Seitenmenüs im engen Kopf. */
export function kopfZustand(speicher: SpeicherAnzeige | null, lage: NetzLageKopf): KopfZustand {
  const stufe = zustandStufe(speicher, lage);
  if (!stufe) return { stufe, texte: [] };
  const texte: string[] = [];
  if (lage.ohneNetz) texte.push(T.netz.ohneNetz);
  if (lage.anmeldung) texte.push(T.netz.anmelden);
  if (lage.neueVersion) texte.push(T.netz.neueVersion);
  if ((lage.klaeren ?? 0) > 0) texte.push(T.umbau.klaeren(lage.klaeren ?? 0));
  else if ((lage.umbauten ?? 0) > 0) texte.push(T.umbau.vorgemerkt(lage.umbauten ?? 0));
  if (speicher && speicher.art !== 'gespeichert') texte.push('text' in speicher ? speicher.text : speicher.titel);
  return { stufe, texte };
}
