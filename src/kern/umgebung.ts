/**
 * Plattform, auf der MarkdownCraft läuft: die Web-App im Browser oder die App für den Rechner. Texte, die je Plattform
 * etwas anderes meinen (der Ort beim Namen, "in diesem Browser" oder "auf diesem Rechner"), wählen hierüber.
 */
export type Umgebung = 'browser' | 'tauri';

export function ermittleUmgebung(): Umgebung {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? 'tauri' : 'browser';
}

/** Ein Wert je Plattform. */
export type JeUmgebung<W> = Readonly<Record<Umgebung, W>>;

/** Der Wert für die Plattform, auf der MarkdownCraft gerade läuft (oder die angegebene). */
export function jeUmgebung<W>(werte: JeUmgebung<W>, umgebung: Umgebung = ermittleUmgebung()): W {
  return werte[umgebung];
}
