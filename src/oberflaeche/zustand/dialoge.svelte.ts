/**
 * Welcher Dialog gerade offen ist. Genau einer zur Zeit; Bestätigungen liefern ein Versprechen. Darüber kann eine
 * Rückfrage liegen (`bestaetigenDarueber`): Der Dialog bleibt darunter stehen, samt Eingaben und Rollstand.
 */
import type { Folgen, Fundstelle } from '../../kern/vertrag';
import type { AdressTab } from '../logik/adresse';
import type { DienstkartenArt } from '../../kern/dienstkarten';
import type { DienstkartenWahl } from '../../editor/vertrag';
import type { SeitenDateityp } from '../../export/png';
import type { GeleseneSicherung } from '../../sicherung/einspielen';

/** Tabs der Einstellungen; dieselbe Liste bildet die Adresse `/~einstellungen/<tab>`. */
export type EinstellungsTab = AdressTab;

export interface BestaetigungsAnfrage {
  titel: string;
  /** Hinweis vor dem Text, etwa warum die Vorschau neu erscheint (im Dialog statt als Meldung, die ihn verdecken würde). */
  hinweis?: string;
  text: string;
  knopf: string;
  gefahr?: boolean;
  folgen?: Folgen;
  /** Wirkung auf die Links: angepasst (Umbenennen, Verschieben) oder ins Leere (Papierkorb). */
  verweisArt?: 'anpassen' | 'leer';
  /** Stellen im Text je Seite (Begriffe umbenennen, entfernen, Links umschreiben). */
  fundstellen?: Fundstelle[];
  /** Überschrift der Stellen; ohne Angabe "Betroffene Stellen". */
  fundstellenTitel?: string;
  /** Kurze Angaben oben (Speicher, Ort, Umfang). */
  angaben?: { name: string; wert: string }[];
  /**
   * Bild dessen, was wegkommt (etwa eine Seite eines Hefts), neben den Angaben. Nur selbst erzeugte SVG aus
   * Zahlen (`handschrift/vorschau.ts`), nie Text aus einer Datei.
   */
  bild?: { svg: string; beschriftung: string };
  /** Weitere Listen nach "Betroffene Dateien", gekürzt wie diese; `zusatz` steht darunter. */
  abschnitte?: { titel: string; symbol: string; eintraege: string[]; zusatz?: string }[];
  /**
   * Geschützt (Notizkalender): Bestätigt wird erst mit dem richtigen Kennwort. `pruefen` vergleicht mit dem
   * Fingerabdruck; bei false bleibt der Dialog offen und nennt `falsch`.
   */
  kennwort?: { feld: string; pruefen: (eingabe: string) => Promise<boolean>; falsch: string };
}

/** Nachfrage vor dem Verlassen eines Dokuments mit ungespeicherten Änderungen. */
export interface UngesichertAnfrage {
  /** Dateiname für den Titel. */
  name: string;
  /** Wo die Datei liegt, für die Folgenvorschau ("Cloud / Notizen / Idee.md"). */
  ort: string;
}

export type UngesichertWahl = 'speichern' | 'verwerfen' | 'abbrechen';

/** Übernehmen an einen anderen Ort; der Inhalt steht in `dienste/uebernehmen.ts`. */
export type UebernahmeQuelle =
  /** Das offene Dokument ("Speichern unter"); `name` ist der gewünschte Dateiname, `speicher` der vorgewählte Speicher. */
  | { art: 'offen'; name: string; speicher?: string }
  /** Ein Dokument im Speicher des Browsers (Liste "Im Browser"). */
  | { art: 'dokument'; id: string; name: string }
  /** Ein Bereich im Speicher des Browsers. */
  | { art: 'bereich'; id: string; name: string };

/** Begriff anlegen oder ändern; `antwort` meldet, ob etwas geändert wurde. */
export type BegriffModus = 'anlegen' | 'umbenennen' | 'umlenken' | 'zusammenlegen';

export type Dialog =
  | { art: 'einstellungen'; tab: EinstellungsTab }
  | { art: 'bestaetigen'; anfrage: BestaetigungsAnfrage; antwort: (ja: boolean) => void }
  | { art: 'konflikt' }
  /** Vorgemerkte Umbauten des offenen Bereichs. */
  | { art: 'umbauten' }
  | { art: 'verschieben'; id: string }
  | { art: 'ungesichert'; anfrage: UngesichertAnfrage; antwort: (wahl: UngesichertWahl) => void }
  | { art: 'uebernehmen'; quelle: UebernahmeQuelle; antwort?: (erledigt: boolean) => void }
  /** Exportdialog des PDF; mit `png` macht er Bilder der Seiten daraus. */
  | { art: 'pdf'; dateityp: SeitenDateityp }
  /** Ordner als ZIP: Knoten mit Unterseiten oder, mit null, der ganze Bereich. */
  | { art: 'zip'; id: string | null }
  | { art: 'begriff'; modus: BegriffModus; name: string; antwort?: (geaendert: boolean) => void }
  /** Handschrift-Notiz für einen Block wählen (Stufe 6); `antwort` mit der Datei oder null bei Abbruch. */
  | { art: 'handschrift'; antwort: (datei: string | null) => void }
  /** Karte aus einem eigenen Dienst suchen; `antwort` mit Adresse und Titel oder null bei Abbruch. */
  | { art: 'dienstkarte'; dienst: DienstkartenArt; antwort: (wahl: DienstkartenWahl | null) => void }
  /** Notizkalender anlegen; mit `ordner` einen vorhandenen gestalten. */
  | { art: 'kalender'; ordner?: string }
  /** Gesamtsicherung einspielen: Vorschau der gelesenen Sicherung, dann die gewählten Einträge. */
  | { art: 'sicherung'; gelesen: GeleseneSicherung; dateiname: string }
  /** Importieren: Dateien, Ordner oder ZIP in den offenen Bereich, unter `eltern` oder oben (null). */
  | { art: 'importieren'; eltern: string | null };

/** Rückfrage über dem offenen Dialog; `antwort` mit ja oder nein, nein auch beim Schließen. */
export interface Rueckfrage {
  anfrage: BestaetigungsAnfrage;
  antwort: (ja: boolean) => void;
}

export const dialoge = $state<{ offen: Dialog | null; darueber: Rueckfrage | null }>({ offen: null, darueber: null });

/** Eine Rückfrage über dem Dialog bekommt ein Nein, wenn sie ersetzt wird oder der Dialog darunter geht. */
function rueckfrageVerneinen(): void {
  dialoge.darueber?.antwort(false);
  dialoge.darueber = null;
}

/** Ein Dialog, der auf Antwort wartet, bekommt beim Ersetzen oder Schließen ein Nein, ebenso eine Rückfrage darüber. */
function offeneAntwortVerneinen(): void {
  rueckfrageVerneinen();
  const offen = dialoge.offen;
  if (offen?.art === 'bestaetigen' || offen?.art === 'begriff' || offen?.art === 'uebernehmen') offen.antwort?.(false);
  else if (offen?.art === 'ungesichert') offen.antwort('abbrechen');
  else if (offen?.art === 'handschrift' || offen?.art === 'dienstkarte') offen.antwort(null);
}

export function dialogOeffnen(dialog: Dialog): void {
  offeneAntwortVerneinen();
  dialoge.offen = dialog;
}

export function dialogSchliessen(): void {
  offeneAntwortVerneinen();
  dialoge.offen = null;
}

/** Schließt einen Dialog mit Antwort "ja" (ohne vorher Nein zu melden); eine Rückfrage darüber bekommt ein Nein. */
export function dialogBeantworten(): void {
  rueckfrageVerneinen();
  const offen = dialoge.offen;
  dialoge.offen = null;
  if (offen?.art === 'begriff' || offen?.art === 'uebernehmen') offen.antwort?.(true);
}

export function bestaetigen(anfrage: BestaetigungsAnfrage): Promise<boolean> {
  return new Promise((aufloesen) => {
    dialogOeffnen({
      art: 'bestaetigen',
      anfrage,
      antwort: (ja) => {
        dialoge.offen = null;
        aufloesen(ja);
      },
    });
  });
}

/**
 * Wie `bestaetigen`, aber über dem offenen Dialog: Er bleibt darunter stehen und ist nach der Antwort
 * unverändert da, statt neu aufgebaut zu werden. Ohne offenen Dialog dasselbe wie `bestaetigen`.
 */
export function bestaetigenDarueber(anfrage: BestaetigungsAnfrage): Promise<boolean> {
  if (!dialoge.offen) return bestaetigen(anfrage);
  rueckfrageVerneinen();
  return new Promise((aufloesen) => {
    dialoge.darueber = {
      anfrage,
      antwort: (ja) => {
        dialoge.darueber = null;
        aufloesen(ja);
      },
    };
  });
}

/**
 * Eine Rückfrage, die sich von selbst erledigen kann: Liefert `erledigt` true, bevor jemand antwortet, geht
 * sie zu, und das Ergebnis ist `dann`. Etwa nach der Frist beim Beenden, wenn das Speichern doch noch fertig wird.
 */
export function rueckfrageBisErledigt<T, D>(fragen: () => Promise<T>, erledigt: Promise<boolean>, dann: D): Promise<T | D> {
  const antwort = fragen();
  const gestellt = dialoge.offen;
  const vonSelbst = erledigt.then(
    (ja): Promise<T | D> | D => {
      if (!ja || dialoge.offen !== gestellt) return antwort;
      dialoge.offen = null;
      return dann;
    },
    () => antwort,
  );
  return Promise.race([antwort, vonSelbst]);
}

/** Fragt vor dem Verlassen nach: Speichern, Nicht speichern oder Abbrechen (Abbrechen auch beim Schließen). */
export function ungesichertFragen(anfrage: UngesichertAnfrage): Promise<UngesichertWahl> {
  return new Promise((aufloesen) => {
    dialogOeffnen({
      art: 'ungesichert',
      anfrage,
      antwort: (wahl) => {
        dialoge.offen = null;
        aufloesen(wahl);
      },
    });
  });
}

/** Fragt nach einer Handschrift-Notiz (Datei im Bereich); null bei Abbruch. */
export function handschriftWaehlen(): Promise<string | null> {
  return new Promise((aufloesen) => {
    dialogOeffnen({
      art: 'handschrift',
      antwort: (datei) => {
        dialoge.offen = null;
        aufloesen(datei);
      },
    });
  });
}

/** Sucht in einem eigenen Dienst nach einer Karte; null bei Abbruch. */
export function dienstkarteWaehlen(dienst: DienstkartenArt): Promise<DienstkartenWahl | null> {
  return new Promise((aufloesen) => {
    dialogOeffnen({
      art: 'dienstkarte',
      dienst,
      antwort: (wahl) => {
        dialoge.offen = null;
        aufloesen(wahl);
      },
    });
  });
}
