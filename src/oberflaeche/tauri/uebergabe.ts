/**
 * Öffnen von außen in der App: Doppelklick, "Öffnen mit", Ablegen aufs Dock-Symbol, Startargumente und weitere
 * Aufrufe (Rust puffert sie, hier werden sie abgeholt) sowie Ablegen aufs Fenster. Ordner öffnen als Bereich,
 * .md, .markdown, .txt und .handschrift.svg als Einzeldokument an ihrem echten Ort; andere Dateien nimmt die offene
 * Seite selbst als Anhang, wie im Browser.
 *
 * Ablegen aufs Fenster läuft über die gewöhnlichen Zieh-Ereignisse der Webansicht. Den Ablege-Empfänger von
 * Tauri hat die App aus, denn unter macOS nahm er der Webansicht jedes Ziehen ab, auch das Ziehen im Editor, in Tabellen
 * und im Seitenbaum. Die Webansicht kennt beim Ablegen nur Namen und Inhalte; die Pfade holt die Rust-Seite aus der
 * Ziehablage des Systems, nur zu den abgelegten Namen (`uebergabe.rs`). Ordner und Dokumente fängt dieser Teil vor
 * allen anderen ab (Einfangphase), andere Dateien gehen an den, der sie nimmt; was niemand nimmt, bekommt einen Hinweis,
 * und nichts Abgelegtes lässt die Webansicht die Seite verlassen.
 */
import type { AblageFehler, Arbeitsbereich, Ergebnis } from '../../ablage/schnittstelle';
import type { AbgelegterEintrag } from '../../ablage/tauri';
import { uebergabeWaehlen } from '../../ablage/browser-ordner';
import { TAURI_TEXTE as T } from '../../texte/tauri';

export type ZiehenAnzeige = 'ordner' | 'dokument';

export interface UebergabeAblage {
  uebergabenAbholen(): Promise<string[]>;
  beiUebergabe(rueckruf: () => void): Promise<() => void>;
  wiederOeffnen(id: string): Promise<Ergebnis<Arbeitsbereich>>;
  abgelegtOeffnen(nr: number): Promise<Ergebnis<Arbeitsbereich>>;
  /** Was beim Loslassen öffnen würde (Ziehablage des Systems); null: nichts davon. */
  ziehenAnsehen(): Promise<ZiehenAnzeige | null>;
  /** Pfade zu den abgelegten Namen übernehmen; leer, wo das System keine Ziehablage hat. */
  ablegenUebernehmen(namen: string[]): Promise<AbgelegterEintrag[]>;
}

export interface UebergabeUmgebung {
  ablage: UebergabeAblage;
  /** Öffnet einen Bereich als Dokument bzw. Ordner, oder Dateien als Kopie (`uebergabeOeffnen` der Startlogik). */
  oeffnen: (bereich: Arbeitsbereich | File[]) => Promise<boolean>;
  melden: (text: string, art: 'info' | 'fehler') => void;
  /** Verständliche Meldung zu einem Fehler; null, wenn nichts zu melden ist (Abbruch). */
  fehlerText: (fehler: AblageFehler) => string | null;
  /** Hinweis beim Ziehen über das Fenster (null: keiner). */
  anzeigen: (anzeige: ZiehenAnzeige | null) => void;
  /** Fenster mit den Zieh-Ereignissen (Vorgabe: `window`). */
  fenster?: Window;
}

/** Wählt einen bearbeitbaren Editor am Element (Tiptap rendert ihn als `.ProseMirror`). */
export function editorAn(element: Element | null): Element | null {
  const editor = element?.closest('.ProseMirror') ?? null;
  return editor?.getAttribute('contenteditable') === 'true' ? editor : null;
}

/** Felder und bearbeitbare Flächen nehmen Abgelegtes selbst (Text einfügen). */
function bearbeitbar(ziel: EventTarget | null): boolean {
  return ziel instanceof Element && !!ziel.closest('input, textarea, [contenteditable="true"], [contenteditable=""]');
}

/** Ein Zug mit Dateien (nicht Text oder Links aus der Seite). */
function mitDateien(e: DragEvent): e is DragEvent & { dataTransfer: DataTransfer } {
  return !!e.dataTransfer && e.dataTransfer.types.includes('Files');
}

/** Meldet die Übergaben an; liefert das Abmelden. Was beim Start schon wartet (Kaltstart), wird sofort abgeholt. */
export function uebergabeAnmelden(u: UebergabeUmgebung): () => void {
  const fenster = u.fenster ?? window;
  let kette: Promise<unknown> = Promise.resolve();
  const nacheinander = (arbeit: () => Promise<unknown>) => {
    kette = kette.then(arbeit).catch(() => undefined);
    return kette;
  };

  const fehler = (f: AblageFehler) => {
    const text = u.fehlerText(f);
    if (text) u.melden(text, 'fehler');
  };

  const oeffnenAus = async (r: Ergebnis<Arbeitsbereich>) => {
    if (r.ok) await u.oeffnen(r.wert);
    else fehler(r.fehler);
  };

  // Mehrere Übergaben auf einmal: Es gilt die jüngste (ein Fenster zeigt einen Bereich).
  const abholen = () =>
    nacheinander(async () => {
      const id = (await u.ablage.uebergabenAbholen()).at(-1);
      if (id) await oeffnenAus(await u.ablage.wiederOeffnen(id));
    });

  // ---- Hinweis beim Ziehen über das Fenster ----
  // dragenter und dragleave kommen je Element; gezählt ist der Zug über dem ganzen Fenster.
  let tiefe = 0;
  const ende = () => {
    tiefe = 0;
    u.anzeigen(null);
  };
  const hinein = (e: DragEvent) => {
    if (!mitDateien(e) || tiefe++ > 0) return;
    void u.ablage.ziehenAnsehen().then((a) => {
      if (tiefe > 0) u.anzeigen(a);
    });
  };
  const hinaus = (e: DragEvent) => {
    if (!mitDateien(e)) return;
    tiefe = Math.max(0, tiefe - 1);
    if (tiefe === 0) u.anzeigen(null);
  };

  // ---- Ordner und Dokumente: vor allen anderen ----
  const oeffnenAbgelegt = (namen: string[], wahl: { ordner: boolean; datei: File | null }) =>
    nacheinander(async () => {
      const eintrag = (await u.ablage.ablegenUebernehmen(namen)).find((e) => e.art !== 'datei');
      if (eintrag) await oeffnenAus(await u.ablage.abgelegtOeffnen(eintrag.nr));
      else if (wahl.datei) await u.oeffnen([wahl.datei]);
      else u.melden(T.ablegen.ordnerOhnePfad, 'info');
      if (namen.length > 1) u.melden(T.ablegen.nurErstes(namen.length), 'info');
    });
  const abfangen = (e: DragEvent) => {
    ende();
    if (!mitDateien(e)) return;
    // Nur während des Ereignisses lesbar: Ordner an der Art des Eintrags, Dokumente am Namen.
    const wahl = uebergabeWaehlen(e.dataTransfer);
    if (!wahl) return;
    e.preventDefault();
    e.stopPropagation();
    void oeffnenAbgelegt([...e.dataTransfer.files].map((d) => d.name), wahl);
  };

  // ---- Was niemand nahm (nach allen anderen) ----
  const ueber = (e: DragEvent) => {
    if (e.defaultPrevented || bearbeitbar(e.target) || !e.dataTransfer) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = mitDateien(e) ? 'copy' : 'none';
  };
  const liegengelassen = (e: DragEvent) => {
    if (e.defaultPrevented) return;
    const dateien = mitDateien(e);
    if (!dateien && bearbeitbar(e.target)) return;
    // Sonst öffnete die Webansicht die Datei oder den Link selbst und verließe MarkdownCraft.
    e.preventDefault();
    if (dateien) u.melden(editorAn(e.target instanceof Element ? e.target : null) ? T.ablegen.keineSeite : T.ablegen.nichtOeffenbar, 'info');
  };

  const hoerer: [keyof WindowEventMap, (e: DragEvent) => void, boolean][] = [
    ['dragenter', hinein, true],
    ['dragleave', hinaus, true],
    ['drop', abfangen, true],
    ['dragover', ueber, false],
    ['drop', liegengelassen, false],
    ['dragend', ende, true],
  ];
  for (const [art, f, fangen] of hoerer) fenster.addEventListener(art, f as EventListener, fangen);
  const uebergabeAbmelden = u.ablage.beiUebergabe(() => void abholen());
  void abholen();
  return () => {
    for (const [art, f, fangen] of hoerer) fenster.removeEventListener(art, f as EventListener, fangen);
    void uebergabeAbmelden.then((f) => f()).catch(() => undefined);
  };
}
