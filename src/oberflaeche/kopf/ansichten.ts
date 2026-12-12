/**
 * Die Ansichten einer Seite mit Titel und Symbol: Segment im Seitenkopf, Gruppe im Seitenmenü, Statusleiste.
 *
 * Markdown kennt Bearbeiten, Lesen und Quelltext. Wörtlicher Text kennt nur Bearbeiten und Lesen: Bearbeiten
 * ist dort der schlichte Texteditor und intern die Ansicht 'quelltext', damit Suche, Konflikt, Export und Statistik den
 * Text an derselben Stelle finden wie bei Markdown im Quelltext. Nur hier wird zwischen beiden Bedeutungen übersetzt;
 * Kopf, Seitenmenü, Befehle, Kürzel und Adresse fragen hier, welche Ansicht gilt und welche es gibt.
 */
import { T } from '../../texte/huelle';
import type { OffenesDokumentVoll } from '../../kern/dokument.svelte';
import type { DokumentArt } from '../../kern/pfade';
import { sitzung, type Ansicht } from '../zustand/sitzung.svelte';

type DokumentForm = Pick<OffenesDokumentVoll, 'art' | 'nurQuelltext'>;

export interface AnsichtEintrag {
  id: Ansicht;
  titel: string;
  symbol: string;
}

export const ANSICHTEN: readonly AnsichtEintrag[] = [
  { id: 'bearbeiten', titel: T.kopf.bearbeiten, symbol: 'fa-solid fa-pen' },
  { id: 'lesen', titel: T.kopf.lesen, symbol: 'fa-solid fa-book-open' },
  { id: 'quelltext', titel: T.kopf.quelltext, symbol: 'fa-solid fa-code' },
];

const TEXT_ANSICHTEN: readonly AnsichtEintrag[] = ANSICHTEN.filter((a) => a.id !== 'quelltext');

/** Ansicht, in der ein Dokument dieser Art bearbeitet wird. */
export function bearbeitenAnsicht(art: DokumentArt): Ansicht {
  return art === 'text' ? 'quelltext' : 'bearbeiten';
}

/** Ansichten, die für das Dokument Sinn haben. */
export function ansichtenFuer(dok: Pick<OffenesDokumentVoll, 'art'> | null | undefined): readonly AnsichtEintrag[] {
  // Handschrift hat nur ihre Schreibseite.
  if (dok?.art === 'handschrift') return [];
  return dok?.art === 'text' ? TEXT_ANSICHTEN : ANSICHTEN;
}

/** Welche der angebotenen Ansichten gerade gilt (bei Text heißt 'quelltext' Bearbeiten). */
export function gezeigteAnsicht(dok: Pick<OffenesDokumentVoll, 'art'> | null | undefined, ansicht: Ansicht = sitzung.ansicht): Ansicht {
  return dok?.art === 'text' && ansicht !== 'lesen' ? 'bearbeiten' : ansicht;
}

/** Gibt es für das Dokument mehr als eine Ansicht? Sonst steht keine Wahl da (Kopf, Seitenmenü, Mod+Shift+M). */
export function ansichtWaehlbar(dok: Pick<OffenesDokumentVoll, 'art'> | null | undefined): boolean {
  return ansichtenFuer(dok).length > 1;
}

/** Gesperrt ist eine Ansicht nur bei sehr großen Markdown-Dateien (Text hat ohnehin nur seine zwei). */
export function ansichtGesperrt(dok: DokumentForm, id: Ansicht): boolean {
  return dok.art === 'markdown' && dok.nurQuelltext && id !== 'quelltext';
}

/** Lässt sich das Dokument in dieser Ansicht zeigen (angeboten und nicht gesperrt)? Für Befehle und Kürzel. */
export function ansichtMoeglich(dok: DokumentForm | null | undefined, id: Ansicht): boolean {
  return !!dok && ansichtenFuer(dok).some((a) => a.id === id) && !ansichtGesperrt(dok, id);
}

/**
 * Ansicht, die für eine gewünschte gilt (Knopf, Befehl, Adresse): bei Text heißt Bearbeiten intern 'quelltext' und
 * ein `?ansicht=quelltext` alter Adressen ist dort Bearbeiten; null, wenn die Ansicht gesperrt ist.
 */
export function wirksameAnsicht(dok: DokumentForm | null | undefined, gewuenscht: Ansicht): Ansicht | null {
  if (dok?.art === 'text') return gewuenscht === 'lesen' ? 'lesen' : 'quelltext';
  if (dok && ansichtGesperrt(dok, gewuenscht)) return null;
  return gewuenscht;
}

/** Nächste Ansicht der Reihe (Mod+Shift+M), nur unter den angebotenen und nicht gesperrten. */
export function naechsteAnsicht(dok: DokumentForm | null | undefined, ansicht: Ansicht = sitzung.ansicht): Ansicht {
  const reihe = ansichtenFuer(dok).filter((a) => !dok || !ansichtGesperrt(dok, a.id)).map((a) => a.id);
  if (!reihe.length) return ansicht;
  const jetzt = reihe.indexOf(gezeigteAnsicht(dok, ansicht));
  return wirksameAnsicht(dok, reihe[(jetzt + 1) % reihe.length]) ?? ansicht;
}
