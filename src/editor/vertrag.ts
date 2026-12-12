/**
 * Vertrag zwischen Editor und Hülle. Der Editor kennt keine Ablage direkt, sondern nur diesen Kontext.
 */
import type { Editor, Range, Extension, Node, Mark } from '@tiptap/core';
import type { RelPfad } from '../ablage/schnittstelle';
import type { Tastaturart } from '../kern/tastaturart';
import type { ZeichenAuftrag, ZeichenLesung } from '../handschrift/schreiben/zeichen';
import type { KommentarAnker } from '../kern/kommentare/modell';
import type { EingabeEntwurf } from './eingaben';

export interface SeitenTreffer {
  titel: string;
  pfad: RelPfad;
  /** Ordnerpfad zur Anzeige ("Projekte / Alpha"). */
  ort: string;
}

/** Eine Handschrift-Notiz als Bild der Seite: Verweis relativ zur Seite (wie `![Titel](verweis)`) und ihr Titel. */
export interface NotizVerweis {
  verweis: string;
  titel: string;
}

/**
 * Handschrift-Notizen in Textseiten (Stufe 6). Die Notiz steht im Markdown als Bild auf eine
 * `.handschrift.svg`; geschrieben wird auf der Schreibseite der Hülle, nie im Editor.
 */
export interface HandschriftAnbindung {
  /** Darf hier eine Notiz entstehen (nicht am Telefon, nicht ohne Ort für Anhänge)? */
  anlegenMoeglich(): boolean;
  /** Notizen öffnen nur zum Lesen (Telefon: kein Stift, Finger zeichnen nie). */
  nurLesen(): boolean;
  /** Neue leere Notiz nach der Ablageregel der Anhänge; null, wenn nichts entstand (Meldung ist erfolgt). */
  anlegen(): Promise<NotizVerweis | null>;
  /** Vorhandene Notiz wählen (Dialog der Hülle); null bei Abbruch. */
  waehlen(): Promise<NotizVerweis | null>;
  /** Öffnet die Notiz auf der Schreibseite; "Fertig" dort führt zurück auf diese Seite (am Telefon nur lesen). */
  oeffnen(verweis: string): void;
}

/**
 * Formeln mit dem Stift: Die Hülle liest, was auf der Schreibfläche der Formel-Werkstatt steht, über den
 * Sync-Dienst. Ohne Angabe (Telefon, Druck) hat die Werkstatt keinen Stift.
 */
export interface FormelStift {
  /** Warum der Stift gerade nicht geht (kein Sync-Dienst, Erkennung nicht bereit), als Satz; null heißt bereit. */
  gesperrt(): string | null;
  /** Meldet, wenn sich `gesperrt` ändern kann; liefert die Abmeldung. */
  beiAenderung(rueckruf: () => void): () => void;
  /** Liest die Striche eines Felds; wirft `ZeichenFehler` mit Satz, bei Abbruch den AbortError. */
  erkennen(auftrag: ZeichenAuftrag, signal: AbortSignal): Promise<ZeichenLesung>;
}

/** Ein Bild aus dem Netz, das jetzt bei der Seite liegt. */
export interface NetzbildGespeichert {
  /** Verweis von der Seite aus, wie er ins Markdown kommt. */
  verweis: string;
  /** Dieselbe Datei lag schon im Ordner für Anhänge; nichts wurde doppelt abgelegt. */
  schonDa: boolean;
}

/**
 * Bilder aus dem Netz bei der Seite speichern: Die Hülle holt ein Bild unter einer http- oder https-Adresse (in der
 * App selbst, im Browser über den Sync-Dienst) und legt es ab wie eine abgelegte Datei. Ohne Angabe gibt es den Knopf
 * "Bei der Seite speichern" nicht.
 */
export interface NetzbildAnbindung {
  /** Warum gerade nichts gespeichert werden kann (kein Netz, kein Sync-Dienst, Seite ohne Ordner), als Satz; null heißt bereit. */
  gesperrt(): string | null;
  /** Meldet, wenn sich `gesperrt` ändern kann; liefert die Abmeldung. */
  beiAenderung(rueckruf: () => void): () => void;
  /** Holt das Bild und legt es ab; wirft einen Fehler, dessen Nachricht Ursache und Folge nennt. */
  speichern(adresse: string): Promise<NetzbildGespeichert>;
}

/** Wie ein Link öffnet. */
export interface LinkOeffnen {
  neuerTab?: boolean;
}

/** Eine gewählte Dienstkarte: Link auf den Eintrag und sein Titel (Linktext). */
export interface DienstkartenWahl {
  adresse: string;
  titel: string;
}

/**
 * Karten aus eigenen Diensten: Videos aus Videoarchiv, Dateien der Cloud, Bilder aus Bildarchiv. In der
 * Datei steht ein Link mit der Marke der Linkvorschau; Titel, Angaben und Bild holt der Sync-Dienst
 * (`EditorKontext.vorschauen`).
 */
export interface DienstkartenAnbindung {
  /** Liefert der Dienst gerade Karten (Eintrag im Menü "/")? */
  bereit(dienst: import('../kern/dienstkarten').DienstkartenArt): boolean;
  /** Dienst einer eingefügten Adresse, wenn er gerade Karten liefert; sonst null. */
  erkennen(adresse: string): { dienst: string; name: string } | null;
  /** Suchdialog der Hülle; die gewählte Karte oder null bei Abbruch. */
  waehlen(dienst: import('../kern/dienstkarten').DienstkartenArt): Promise<DienstkartenWahl | null>;
}

export interface EditorKontext {
  /** Pfad der Seite im Arbeitsbereich; undefined für ein neues, noch nicht gespeichertes Dokument. */
  seitenPfad(): RelPfad | undefined;
  /** Legt eine Datei als Anhang der Seite ab und liefert den relativen Verweis für das Markdown. */
  anhangSpeichern(datei: File): Promise<string>;
  /** Schreibt eine Datei neben der Seite neu oder überschreibt sie (Skizze, Zeichnung). */
  anhangSchreiben(verweis: string, daten: Uint8Array | string): Promise<void>;
  /** Liest eine Datei, auf die die Seite relativ verweist (Skizze, Zeichnung). */
  anhangLesen(verweis: string): Promise<Uint8Array | null>;
  /** Anzeigeadresse für einen relativen Verweis der Seite (Bild, Video, PDF); externe Adressen unverändert. */
  anzeigeUrl(verweis: string): Promise<string | null>;
  /** Seiten des Arbeitsbereichs suchen (für Links, `[[`, `@`). */
  seitenSuchen(anfrage: string): SeitenTreffer[];
  /** Relativen Link von der aktuellen Seite auf eine andere Seite bilden. */
  linkAufSeite(pfad: RelPfad, anker?: string): string;
  /**
   * Link öffnen (Seite im Arbeitsbereich, Anker oder externe Adresse). Mit `neuerTab` öffnet eine Seite in einem neuen
   * Tab der Hülle, wo es Tabs gibt; alles andere öffnet wie sonst.
   */
  linkOeffnen(href: string, optionen?: LinkOeffnen): void;
  /** Gibt es gerade Tabs, in denen ein Link als neuer Tab öffnen kann? Ohne Angabe nein. */
  neuerTabMoeglich?(): boolean;
  /** Neue Seite anlegen (für "Seite anlegen" im Linkmenü); liefert ihren Pfad. */
  seiteAnlegen(titel: string): Promise<RelPfad | null>;
  /**
   * Lassen sich hier Seiten anlegen? Ohne Angabe ja. Sonst bietet kein Link ohne Ziel "Seite anlegen" an (Klick,
   * Vorschaukarte, Vorschläge), etwa in der Hilfe oder bei einer einzeln geöffneten Datei.
   */
  seitenAnlegbar?(): boolean;
  /** Unterseiten der aktuellen Seite (aus der Ordnerstruktur). */
  unterseiten(): SeitenTreffer[];
  /** Meldung an die Nutzerin oder den Nutzer (Toast). */
  melden(text: string, art?: 'info' | 'erfolg' | 'fehler'): void;
  /** Aktuelles Farbschema ist dunkel (für Mermaid, Skizze, Zeichnung). */
  dunkel(): boolean;
  /** Quelle der Zeichnungs-Anwendung (Einstellung). */
  zeichnungQuelle(): string;
  /** Adresse der mitgelieferten Zeichnungs-Anwendung, wenn sie nicht neben der App liegt (Tauri: eigenes Schema). */
  zeichnungMitgeliefert?(): string | null;
  /**
   * Größte SVG-Datei in Bytes, die beim Ablegen oder Einfügen ein SVG-Block wird (Einstellung); größere
   * bleiben Bilddateien. 0 oder ohne Angabe: Jede SVG-Datei bleibt eine Bilddatei.
   */
  svgBlockBisBytes?(): number;
  /** Wiki-Ziel auflösen; Ergebnis wie `BegriffeDienst.aufloesen`. */
  linkAufloesen?(ziel: string): import('../kern/vertrag').LinkZiel;
  /** Vorschau einer Seite für die Karte beim Überfahren: Titel, Ort, erste Zeilen, Bild bei Handschrift. */
  seitenVorschau?(ziel: string): Promise<{ titel: string; ort: string; text: string; bild?: string } | null>;
  /** Überschriften einer Seite (für `[[Seite#`). */
  abschnitte?(pfad: RelPfad): { text: string; anker: string; ebene: number }[];
  /** Bekannte Begriffe und Titel im Text (Vorschläge beim Schreiben, Einstellung `linkVorschlaege`). */
  begriffeErkennen?(text: string): { start: number; ende: number; ziel: string }[];
  /** Begriff anlegen (aus einer Auswahl); öffnet bei Bedarf die Zielwahl der Hülle. */
  begriffAnlegen?(name: string): Promise<boolean>;
  /**
   * Code ausführen, nur vorhanden, wenn die Anbindung eingerichtet und erreichbar ist; sonst undefined,
   * dann zeigt der Codeblock keinen Knopf. Sprachen in der Schreibweise der Code-Zäune (python, javascript, php).
   */
  codeAusfuehren?: {
    sprachen(): string[];
    ausfuehren(sprache: string, code: string, signal?: AbortSignal): Promise<CodeLauf>;
  };
  /**
   * Lokal abgelegte Vorschauen: Linkvorschau und Kartenbild. Ohne Angabe zeigt der Editor bei Adressen
   * keinen Schalter "Als Vorschau zeigen" und bei Karten einen Link statt des Bilds.
   */
  vorschauen?: import('../kern/vorschau').VorschauAblage;
  /** Handschrift-Notizen als Block; ohne Angabe gibt es keinen Eintrag "Handschrift", Bilder bleiben Bilder. */
  handschrift?: HandschriftAnbindung;
  /** Stift in der Formel-Werkstatt; ohne Angabe gibt es dort keinen. */
  formelStift?: FormelStift;
  /** Bilder aus dem Netz bei der Seite speichern; ohne Angabe gibt es den Knopf dafür nicht. */
  netzbild?: NetzbildAnbindung;
  /** Karten aus eigenen Diensten; ohne Angabe gibt es weder Einträge im Menü "/" noch das Angebot beim Einfügen. */
  dienstkarten?: DienstkartenAnbindung;
  /** Rückruf bei jedem Wechsel des Farbschemas (Diagramme, Skizzen neu zeichnen). */
  beiSchemaWechsel?(rueckruf: () => void): () => void;
  /**
   * Darstellung für den Druck (Druckansicht): alles sofort zeichnen statt erst in Sichtweite, Diagramme in
   * Satzgröße. Ohne Angabe gilt der Bildschirm.
   */
  druck?: boolean;
  /**
   * Klappzustand der offenen Seite auf diesem Gerät: welche Überschriften und Aufklapper abweichend von
   * der Vorgabe zu- oder aufgeklappt sind. Der Editor holt ihn beim Laden einer Seite und schreibt jede Änderung
   * zurück; die Datei bleibt unverändert. Ohne Angabe (oder null) gilt der Zustand nur, solange die Seite offen ist.
   */
  klappzustand?(): KlappSpeicher | null;
  /**
   * Kommentare an Textstellen. Ohne Angabe gibt es keine (Hilfe, Entwurf ohne Ort, einzelne Datei); der
   * Editor hinterlegt dann nichts und bietet "Kommentar" nirgends an.
   */
  kommentare?: KommentarAnbindung;
}

export interface KommentarAnbindung {
  /** Geht gerade ein neuer Kommentar (Seite in einem Bereich, Datei lesbar, nicht nur zum Lesen)? */
  moeglich(): boolean;
  /** Neuer Kommentar zu dieser Stelle (Blasenmenü, Kontextmenü, Kürzel); die Hülle öffnet die Eingabe. */
  neu(anker: KommentarAnker): void;
  /** Klick auf eine hinterlegte Stelle: Die Hülle zeigt den Faden. */
  gewaehlt(id: string): void;
}

/** Faden mit Stelle, wie die Hülle ihn dem Editor gibt. */
export interface KommentarFaden {
  id: string;
  anker: KommentarAnker;
  erledigt: boolean;
}

/** Gefundene Stelle eines Fadens im Dokument. */
export interface KommentarFund {
  id: string;
  von: number;
  bis: number;
}

/** Klappzustand einer Seite: Schlüssel (aus Anker oder Titel) -> zugeklappt. */
export interface KlappSpeicher {
  lesen(): Record<string, boolean>;
  schreiben(zustand: Record<string, boolean>): void;
}

export type SlashGruppe = 'text' | 'listen' | 'bloecke' | 'medien' | 'diagramme' | 'einbetten' | 'einfuegen';

export interface SlashEintrag {
  id: string;
  gruppe: SlashGruppe;
  titel: string;
  beschreibung: string;
  /** Font-Awesome-Klassen, etwa "fa-solid fa-table". */
  symbol: string;
  suchwoerter: string[];
  /** Markdown-Kürzel als Hinweis, etwa "## " oder "```". */
  kuerzel?: string;
  /** Fügt nur Inhalt im Text ein (Formel, Emoji, Datum, Status, Bild im Text); nur solche gehen in Tabellenzellen. */
  imText?: boolean;
  /** Das Slash-Menü hat "/anfrage" schon entfernt; `bereich` ist die leere Einfügestelle. */
  ausfuehren(editor: Editor, bereich: Range): void;
  /** Wahl direkt im Eintrag, etwa die Farbe eines Status: kleine Knöpfe hinter dem Titel. */
  wahl?: SlashWahl;
  /** Geht der Eintrag gerade (etwa nur, solange ein Dienst bereit ist)? Ohne Angabe immer. Gefragt bei jedem Öffnen. */
  verfuegbar?(): boolean;
}

/** Wahl in einem Slash-Eintrag; der Eintrag selbst führt die Vorgabe aus. */
export interface SlashWahl {
  /** Wofür gewählt wird, für Bildschirmleser, etwa "Farbe". */
  titel: string;
  optionen: readonly SlashOption[];
}

export interface SlashOption {
  id: string;
  titel: string;
  /** Klassen des Knopfs, etwa für seine Farbe. */
  klasse: string;
  /** Wie `SlashEintrag.ausfuehren`, mit dieser Wahl. */
  ausfuehren(editor: Editor, bereich: Range): void;
}

/** Was ein Erweiterungspaket beiträgt. */
export interface ErweiterungsPaket {
  erweiterungen: (Extension | Node | Mark)[];
  slash: SlashEintrag[];
}

export type EditorModus = 'bearbeiten' | 'lesen';

/** Seite oder Notiz aus dem Seitenbaum, die als Wiki-Link in den Text gezogen wird. */
export interface LinkEintrag {
  titel: string;
  /** Pfad der Seite oder Notiz; bei Stapel und Heft der Handschrift ihr Ordner. */
  pfad: RelPfad;
  /** Notiz im Ordner Handschrift (Blatt, Stapel, Heft): Ziel `~handschrift/...` (FORMAT.md), sonst wie eine Seite. */
  handschrift: boolean;
}

/** Ziehen von außen, das der Zeiger lenkt: Linie an der Stelle, Ablegen fügt dort ein. */
export interface ZiehVorgang {
  /** Neue Lage im Fenster; liefert, ob dort abgelegt werden kann. */
  bewegen(x: number, y: number): boolean;
  /** Zeiger hoch (`ablegen`) oder abgebrochen; liefert, ob abgelegt wurde. */
  beenden(ablegen: boolean): boolean;
}

/**
 * Text für die Schreibmarke (`textEinfuegen`): `text` kommt hinein, zuvor entfallen die letzten `ersetzt` Zeichen vor ihr
 * (ein Trennstrich, wenn das Wort davor weitergeht).
 */
export interface Einfuegung {
  text: string;
  ersetzt: number;
}

/**
 * Einstieg in `editor/index.ts`:
 * `erstelleEditor(ziel, markdown, kontext, { modus }) => MarkdownCraftEditor`.
 * Menüs liefert `editor/menues`: `menuePaket(kontext, slash)` sowie die Svelte-Komponenten
 * `Werkzeugleiste.svelte` und `SuchenErsetzen.svelte` (Props: `editor: MarkdownCraftEditor`), die die Hülle platziert.
 */
export type ErstelleEditor = (
  ziel: HTMLElement,
  markdown: string,
  kontext: EditorKontext,
  optionen?: { modus?: EditorModus },
) => MarkdownCraftEditor;

export interface MarkdownCraftEditor {
  /**
   * Der Tiptap-Editor darunter, für Menüs und Leisten. Die Regel nach dem Abbau (`zerstoeren`) gilt nur für die
   * Methoden: Über dieses Feld lässt sich auch ein abgebauter Editor noch ändern (`tiptap.view.dispatch` ändert den
   * eingefrorenen Stand). Heute geschieht das nicht, weil die Hülle `sitzung.editor` vor dem Abbau auf null setzt; wer
   * das Feld hält, fragt vorher `tiptap.isDestroyed`.
   */
  readonly tiptap: Editor;
  /** Markdown des Dokuments (Vorspann wörtlich vorn, unveränderte Blöcke byte-genau). */
  markdown(): string;
  /** Neuer Inhalt (etwa nach Änderung von außen), ohne Rückgängig-Verlauf zu vermischen. */
  setzeMarkdown(text: string): void;
  /**
   * Ersetzt den Vorspann wörtlich (samt `---`-Zeilen und Zeilenenden, leer ohne Vorspann). Ein eigener Schritt
   * im Verlauf: Rückgängig nimmt ihn zurück wie eine Änderung am Text.
   */
  setzeVorspann(vorspann: string): void;
  /** Wurde seit dem Laden oder `alsGespeichertMarkieren` geändert? */
  geaendert(): boolean;
  alsGespeichertMarkieren(): void;
  setzeModus(modus: EditorModus): void;
  /** Überschriften für die Gliederung. */
  gliederung(): { ebene: number; text: string; anker: string; pos: number }[];
  springeZu(anker: string): void;
  /** Markdown des Blocks an `pos` (für "Als Markdown kopieren"). */
  blockAlsMarkdown?(pos: number): string;
  /**
   * Schalter der Linkvorschau für den Absatz an der Schreibmarke: null, wenn dort kein Absatz nur mit einem
   * Link steht; `moeglich` sagt, ob Einschalten etwas bewirkt (Ausschalten geht immer).
   */
  linkVorschau?(): { an: boolean; moeglich: boolean } | null;
  /** Schaltet die Linkvorschau an der Schreibmarke an, aus oder um (ohne Angabe); ein Schritt im Verlauf. */
  linkVorschauSchalten?(an?: boolean): boolean;
  /** Wie viele Überschriften und Aufklapper gerade offen bzw. zugeklappt sind. */
  klappStand?(): { offen: number; zu: number };
  /** Öffnet das Kontextmenü an der Schreibmarke; false, wenn es dort nichts anzubieten gibt. */
  kontextmenue?(): boolean;
  /** Klappt alle Überschriften und Aufklapper auf oder zu; ändert die Datei nicht. */
  alleKlappen?(zu: boolean): void;
  /** Springt zum nächsten (1) bzw. vorigen (-1) Treffer der Suche auf der Seite; false, wenn sie keine Treffer hat. */
  weitersuchen?(schritt: 1 | -1): boolean;
  /** Bildschirmtastatur der Fläche; `keine` beim Schreiben mit dem Stift. */
  setzeTastatur?(art: Tastaturart): void;
  /** Fokus: Alle Absätze außer dem mit der Schreibmarke treten zurück; ändert weder Datei noch Verlauf. */
  setzeFokus?(an: boolean): void;
  /**
   * Fügt Text an der Schreibmarke ein; `text` bekommt den Text des Absatzes vor ihr (leer am Anfang eines Absatzes, ein
   * Baustein als `￼`) und sagt, was dort hinkommt. `fortsetzung`: Die Schreibmarke steht ohne Auswahl noch genau am
   * Ende der vorigen Einfügung, nichts wurde dort getippt (das Wort davor kam so aus dem Schreibfeld).
   */
  textEinfuegen?(text: (davor: string, fortsetzung: boolean) => Einfuegung): void;
  /** Neuer Absatz an der Schreibmarke. */
  absatz?(): void;
  /**
   * Seite oder Notiz aus dem Seitenbaum in den Text ziehen: dieselbe Linie wie beim Ziehen im Editor,
   * Ablegen setzt dort einen Wiki-Link `[[Ziel]]`. Null, wenn sich der Text gerade nicht bearbeiten lässt.
   */
  linkZiehen?(eintrag: LinkEintrag): ZiehVorgang | null;
  /**
   * Fäden mit Stelle: Der Editor sucht ihre Stellen und hinterlegt sie. Schon gefundene behalten ihre Lage, die
   * mit jeder Änderung mitwandert; nach neuem Inhalt (`setzeMarkdown`) sucht er alle neu.
   */
  kommentareSetzen?(faeden: readonly KommentarFaden[]): void;
  /** Gefundene Stellen in der Reihenfolge des Texts; fehlt ein Faden, ist seine Stelle nicht mehr da. */
  kommentarStellen?(): KommentarFund[];
  /** Anker der gefundenen Stellen im jetzigen Text (nach dem Speichern, um veraltete Anker neu zu schreiben). */
  kommentarAnker?(): Map<string, KommentarAnker>;
  /** Hebt einen Faden hervor (null: keinen); mit `springen` legt er die Stelle frei und rollt hin. */
  kommentarZeigen?(id: string | null, springen?: boolean): void;
  /** Neuer Kommentar zur Auswahl (Kürzel): hinterlegt sie und meldet den Anker; false, wenn hier keiner geht. */
  kommentarBeginnen?(): boolean;
  /** Der begonnene Kommentar ist gespeichert oder verworfen. */
  kommentarBeenden?(): void;
  fokus(): void;
  /**
   * Offene Eingaben (Formelfeld, Formel-Werkstatt, Quelltext eines Diagramms, Rohblock) ins Dokument, ohne den Fokus zu
   * holen; vor dem Wechsel der Seite. False, wenn eine bleiben will (Rückfrage der Werkstatt).
   */
  eingabenUebernehmen(): Promise<boolean>;
  /** Verwirft offene Eingaben, ohne den Fokus zu holen (die Seite geht in den Papierkorb). */
  eingabenVerwerfen(): void;
  /** Bringt Getipptes, das auf eine Tipp-Pause wartet, sofort ins Dokument; die Eingaben bleiben offen (Mod+S). */
  eingabenFesthalten(): void;
  /** Holt den Fokus zur offenen Eingabe, die bleiben wollte (Werkstatt nach "Weiter bearbeiten"). */
  eingabeFokussieren(): void;
  /** Was offene Eingaben noch nicht übernommen haben, für das Neuladen. */
  eingabenEntwuerfe(): EingabeEntwurf[];
  /** Öffnet die Eingaben gemerkter Entwürfe wieder, noch nicht übernommen; ohne gleichen Knoten an der Stelle entfällt einer. */
  entwuerfeEinsetzen(entwuerfe: readonly EingabeEntwurf[]): void;
  /**
   * Baut den Editor ab. Danach wirft keine Methode, und keine hat eine Wirkung: Lesende liefern den Stand beim
   * Abbau, alle anderen ändern nichts (Regel je Methode in `editor/nach-abbau.ts`).
   */
  zerstoeren(): void;
  /** Rückruf bei jeder Inhaltsänderung. */
  beiAenderung(rueckruf: () => void): () => void;
  /** Rückruf bei Auswahl- oder Zustandsänderung (für Leisten). */
  beiZustand(rueckruf: () => void): () => void;
}

/** Ergebnis eines Codelaufs. */
export interface CodeLauf {
  ausgabe: string;
  hinweise: string;
  fehler: string | null;
  fehlerzeile: number | null;
  gekuerzt: boolean;
  zeitueberschreitung: boolean;
  laufzeitMs: number;
}
