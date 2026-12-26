/**
 * Texte des Datenkerns und der Ablage: Meldungen mit Folge, Vorgabenamen, Ordnernamen im Papierkorb.
 * Die Oberfläche zeigt nur diese Texte, nie rohe Ausnahmetexte.
 */
import type { AblageFehler, AblehnungsAngaben, FehlerArt } from '../ablage/schnittstelle';
import { KEINE_VERBINDUNG } from '../ablage/zentral-dienst';
import { groesseText } from './editor-medien';
import { LOKAL_NAME, ORT, SPEICHER_ORT } from './orte';
import { katalog } from '../sprachen/katalog';
import { liste } from '../sprachen/format';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/kern.json (tools/sprachen/herausziehen.mjs). */
const { m } = katalog('kern');

export const KERN_TEXTE = {
  ohneTitel: m('KERN_TEXTE.ohneTitel'),
  neuerOrdner: m('KERN_TEXTE.neuerOrdner'),
  kopieZusatz: m('KERN_TEXTE.kopieZusatz'),
  einzeldateiName: m('KERN_TEXTE.einzeldateiName'),
  speicherbereichName: m('KERN_TEXTE.speicherbereichName'),
  ortTrenner: ' / ',
  wurzelOrt: '',
  /** Beschreibung der Weiterleitung, die Umbenennen einer Seite in `.klartext/begriffe.md` anlegt. */
  weiterleitungBeschreibung: m('KERN_TEXTE.weiterleitungBeschreibung'),
  /** Auslassung am Rand eines Ausschnitts. */
  auslassung: '...',
  /** Link mit einem Schema, das MarkdownCraft nicht nach außen öffnet; `erlaubt` aus `kern/extern-schemata.json`. */
  externGesperrt: (schema: string | null, erlaubt: readonly string[]) =>
    m('KERN_TEXTE.externGesperrt', { hatSchema: Boolean(schema), schema: schema ?? '', erlaubt: liste(erlaubt, 'oder') }),
  /** Das System fand kein Programm für einen erlaubten Link (App für den Rechner). */
  externFehler: m('KERN_TEXTE.externFehler'),
  /** Die Webansicht der App wollte eine Adresse laden, die nicht zu MarkdownCraft gehört, etwa aus einer eingebetteten Seite. */
  ladenGesperrt: (wirt: string | null) => m('KERN_TEXTE.ladenGesperrt', { hatWirt: Boolean(wirt), wirt }),
} as const;

/** Meldung je Fehlerart: was passiert ist und was daraus folgt. */
const FEHLER_MELDUNGEN: Record<FehlerArt, string> = {
  nicht_gefunden: m('FEHLER_MELDUNGEN.nicht_gefunden'),
  keine_berechtigung: m('FEHLER_MELDUNGEN.keine_berechtigung'),
  konflikt: m('FEHLER_MELDUNGEN.konflikt'),
  existiert_schon: m('FEHLER_MELDUNGEN.existiert_schon'),
  ablage_voll: m('FEHLER_MELDUNGEN.ablage_voll'),
  zu_gross: m('FEHLER_MELDUNGEN.zu_gross'),
  ungueltiger_name: m('FEHLER_MELDUNGEN.ungueltiger_name'),
  abgebrochen: m('FEHLER_MELDUNGEN.abgebrochen'),
  ohne_geste: m('FEHLER_MELDUNGEN.ohne_geste'),
  bereich_weg: m('FEHLER_MELDUNGEN.bereich_weg', { hier: ORT.hier }),
  unbekannt: m('FEHLER_MELDUNGEN.unbekannt'),
};

export function fehlerMeldung(art: FehlerArt): string {
  return FEHLER_MELDUNGEN[art];
}

/**
 * Zu groß: über der Größengrenze des Sync-Dienstes, mit Größe und Grenze, soweit er sie nennt, oder für den
 * Speicher hinter ihm. Ohne jede Angabe gilt die Meldung der Art.
 */
export const ZU_GROSS_TEXTE = {
  mitGroesse: (groesse: string, grenze: string) => m('ZU_GROSS_TEXTE.mitGroesse', { groesse, grenze }),
  /** Knapp über der Grenze sähen Größe und Grenze gleich aus: Die Meldung nennt, um wie viel die Datei zu groß ist. */
  knappDarueber: (zuviel: string, grenze: string) => m('ZU_GROSS_TEXTE.knappDarueber', { zuviel, grenze }),
  /** Der Dienst hat an der Grenze aufgehört zu lesen und kennt die Größe nicht. */
  ueberGrenze: (grenze: string) => m('ZU_GROSS_TEXTE.ueberGrenze', { grenze }),
  /** Gemessen hat der Dienst nur die ganze Anfrage (neuer Text samt vorigem Stand), nicht die Datei. */
  anfrage: (grenze: string) =>
    m('ZU_GROSS_TEXTE.anfrage', { grenze }),
  /** Der Speicher hinter dem Sync-Dienst lehnt ab und nennt keine Grenze. */
  fuerSpeicher: (speicher: string) => m('ZU_GROSS_TEXTE.fuerSpeicher', { speicher }),
} as const;

/** Meldung zu `zu_gross`; nennt nur, was der Speicher gemessen hat. Größen mit drei Ziffern wie überall (`groesseText`). */
export function zuGrossMeldung(angaben?: AblehnungsAngaben): string {
  if (angaben?.grenze !== undefined) return dateiZuGross(angaben.grenze, angaben.groesse);
  if (angaben?.anfrageGrenze !== undefined) return ZU_GROSS_TEXTE.anfrage(groesseText(angaben.anfrageGrenze));
  if (angaben?.speicher !== undefined) return ZU_GROSS_TEXTE.fuerSpeicher(angaben.speicher);
  return FEHLER_MELDUNGEN.zu_gross;
}

function dateiZuGross(grenzeBytes: number, groesseBytes: number | undefined): string {
  const grenze = groesseText(grenzeBytes);
  if (groesseBytes === undefined) return ZU_GROSS_TEXTE.ueberGrenze(grenze);
  const groesse = groesseText(groesseBytes);
  return groesse === grenze ? ZU_GROSS_TEXTE.knappDarueber(groesseText(groesseBytes - grenzeBytes), grenze) : ZU_GROSS_TEXTE.mitGroesse(groesse, grenze);
}

/** Texte der Ablage: Speicher in der Auswahl und Verbindung zum zentralen Speicher. */
export const ABLAGE_TEXTE = {
  lokalName: LOKAL_NAME,
  /** Unterzeile der Speicher auf der Startseite und im Wechsler. */
  lokalOrt: SPEICHER_ORT.lokal,
  zentralOrt: SPEICHER_ORT.zentral,
  keineVerbindung: m('ABLAGE_TEXTE.keineVerbindung'),
} as const;

/**
 * Meldung zu einem Fehler der Ablage; berücksichtigt "keine Verbindung" (Art `abgebrochen` mit eigener Ursache) und nennt
 * bei `zu_gross` Größe und Grenze.
 */
export function ablageFehlerMeldung(fehler: Pick<AblageFehler, 'art' | 'ursache' | 'angaben'>): string {
  if (fehler.ursache === KEINE_VERBINDUNG) return ABLAGE_TEXTE.keineVerbindung;
  return fehler.art === 'zu_gross' ? zuGrossMeldung(fehler.angaben) : fehlerMeldung(fehler.art);
}

export const DOKUMENT_MELDUNGEN = {
  speichernFehlgeschlagen: (grund: string) => m('DOKUMENT_MELDUNGEN.speichernFehlgeschlagen', { grund }),
  aussenEntfernt: m('DOKUMENT_MELDUNGEN.aussenEntfernt'),
  ohneOrt: m('DOKUMENT_MELDUNGEN.ohneOrt'),
  ungespeichertVerlassen: m('DOKUMENT_MELDUNGEN.ungespeichertVerlassen'),
  /** Speicherzustand der Ablage "zentral" ohne Verbindung: Text liegt im Ausgang und geht später raus. */
  wirdGesendet: m('DOKUMENT_MELDUNGEN.wirdGesendet'),
  kein_bereich: m('DOKUMENT_MELDUNGEN.kein_bereich'),
} as const;

/** Anbindungen an andere Dienste: Einrichtungskarten in den Einstellungen und Code ausführen. */
export const ANBINDUNG_TEXTE = {
  tab: m('ANBINDUNG_TEXTE.tab'),
  einleitung: m('ANBINDUNG_TEXTE.einleitung'),
  extern: m('ANBINDUNG_TEXTE.extern'),
  externHinweis: m('ANBINDUNG_TEXTE.externHinweis'),
  ohneDienst: m('ANBINDUNG_TEXTE.ohneDienst'),
  dienstGetrennt: m('ANBINDUNG_TEXTE.dienstGetrennt'),
  laedt: m('ANBINDUNG_TEXTE.laedt'),
  keine: m('ANBINDUNG_TEXTE.keine'),
  adresse: m('ANBINDUNG_TEXTE.adresse'),
  ohneAdresse: m('ANBINDUNG_TEXTE.ohneAdresse'),
  jedeAdresse: m('ANBINDUNG_TEXTE.jedeAdresse'),
  geprueft: m('ANBINDUNG_TEXTE.geprueft'),
  nieGeprueft: m('ANBINDUNG_TEXTE.nieGeprueft'),
  pruefen: m('ANBINDUNG_TEXTE.pruefen'),
  prueft: m('ANBINDUNG_TEXTE.prueft'),
  lampe: {
    gruen: m('ANBINDUNG_TEXTE.lampe.gruen'),
    gelb: m('ANBINDUNG_TEXTE.lampe.gelb'),
    rot: m('ANBINDUNG_TEXTE.lampe.rot'),
    grau: m('ANBINDUNG_TEXTE.lampe.grau'),
  },
  zweck: {
    codesandbox: m('ANBINDUNG_TEXTE.zweck.codesandbox'),
    linkvorschau: m('ANBINDUNG_TEXTE.zweck.linkvorschau'),
    karte: m('ANBINDUNG_TEXTE.zweck.karte'),
    pdfsatz: m('ANBINDUNG_TEXTE.zweck.pdfsatz'),
    handschrift: m('ANBINDUNG_TEXTE.zweck.handschrift'),
    videoarchiv: m('ANBINDUNG_TEXTE.zweck.videoarchiv'),
    'cloud-dateien': m('ANBINDUNG_TEXTE.zweck.cloud-dateien'),
    bildarchiv: m('ANBINDUNG_TEXTE.zweck.bildarchiv'),
    netzbild: m('ANBINDUNG_TEXTE.zweck.netzbild'),
    pinnwand: m('ANBINDUNG_TEXTE.zweck.pinnwand'),
    buecherfreunde: m('ANBINDUNG_TEXTE.zweck.buecherfreunde'),
  } as Record<string, string>,
  keineVerbindung: m('ANBINDUNG_TEXTE.keineVerbindung'),
  dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.dienstFehler', { status }),
  unlesbar: m('ANBINDUNG_TEXTE.unlesbar'),
  /**
   * Statt der Kennungen, mit denen die App selbst antwortet (`zugang.rs`). Ohne Verbindung gilt je Aufruf sein
   * `keineVerbindung`.
   */
  anmeldungNoetig: m('ANBINDUNG_TEXTE.anmeldungNoetig'),
  anderesZiel: m('ANBINDUNG_TEXTE.anderesZiel'),
  buchseite: {
    keineVerbindung: m('ANBINDUNG_TEXTE.buchseite.keineVerbindung'),
    dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.buchseite.dienstFehler', { status }),
    unlesbar: m('ANBINDUNG_TEXTE.buchseite.unlesbar'),
  },
  pdf: {
    keineVerbindung: m('ANBINDUNG_TEXTE.pdf.keineVerbindung'),
    dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.pdf.dienstFehler', { status }),
    unlesbar: m('ANBINDUNG_TEXTE.pdf.unlesbar'),
  },
  handschrift: {
    keineVerbindung: m('ANBINDUNG_TEXTE.handschrift.keineVerbindung'),
    dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.handschrift.dienstFehler', { status }),
    unlesbar: m('ANBINDUNG_TEXTE.handschrift.unlesbar'),
    zuLangsam: m('ANBINDUNG_TEXTE.handschrift.zuLangsam'),
  },
  /** Stift in der Formel-Werkstatt: Die Striche bleiben zum Nachschreiben stehen, nichts geht von selbst erneut raus. */
  zeichen: {
    keineVerbindung: m('ANBINDUNG_TEXTE.zeichen.keineVerbindung'),
    dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.zeichen.dienstFehler', { status }),
    unlesbar: m('ANBINDUNG_TEXTE.zeichen.unlesbar'),
    zuLangsam: m('ANBINDUNG_TEXTE.zeichen.zuLangsam'),
  },
  /** Bilder aus dem Netz im Browser; die Sätze zu Adresse, Größe und Inhalt kommen aus dem Dienst. */
  netzbild: {
    keineVerbindung: m('ANBINDUNG_TEXTE.netzbild.keineVerbindung'),
    dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.netzbild.dienstFehler', { status }),
    unlesbar: m('ANBINDUNG_TEXTE.netzbild.unlesbar'),
  },
  vorschau: {
    keineVerbindung: m('ANBINDUNG_TEXTE.vorschau.keineVerbindung'),
    dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.vorschau.dienstFehler', { status }),
    unlesbar: m('ANBINDUNG_TEXTE.vorschau.unlesbar'),
    nurZentral: m('ANBINDUNG_TEXTE.vorschau.nurZentral'),
  },
  /** Karte "Zugang für andere Programme": Schlüssel für Skripte und KI-Programme. */
  zugang: {
    titel: m('ANBINDUNG_TEXTE.zugang.titel'),
    zweck: m('ANBINDUNG_TEXTE.zugang.zweck'),
    api: m('ANBINDUNG_TEXTE.zugang.api'),
    mcp: m('ANBINDUNG_TEXTE.zugang.mcp'),
    hilfe: m('ANBINDUNG_TEXTE.zugang.hilfe'),
    neu: m('ANBINDUNG_TEXTE.zugang.neu'),
    name: m('ANBINDUNG_TEXTE.zugang.name'),
    namePlatzhalter: m('ANBINDUNG_TEXTE.zugang.namePlatzhalter'),
    rechte: m('ANBINDUNG_TEXTE.zugang.rechte'),
    recht: { lesen: m('ANBINDUNG_TEXTE.zugang.recht.lesen'), suchen: m('ANBINDUNG_TEXTE.zugang.recht.suchen'), schreiben: m('ANBINDUNG_TEXTE.zugang.recht.schreiben'), kommentieren: m('ANBINDUNG_TEXTE.zugang.recht.kommentieren'), anhaenge: m('ANBINDUNG_TEXTE.zugang.recht.anhaenge') },
    rechtText: { lesen: m('ANBINDUNG_TEXTE.zugang.rechtText.lesen'), suchen: m('ANBINDUNG_TEXTE.zugang.rechtText.suchen'), schreiben: m('ANBINDUNG_TEXTE.zugang.rechtText.schreiben'), kommentieren: m('ANBINDUNG_TEXTE.zugang.rechtText.kommentieren'), anhaenge: m('ANBINDUNG_TEXTE.zugang.rechtText.anhaenge') },
    bereiche: m('ANBINDUNG_TEXTE.zugang.bereiche'),
    alleBereiche: m('ANBINDUNG_TEXTE.zugang.alleBereiche'),
    alleBereicheText: m('ANBINDUNG_TEXTE.zugang.alleBereicheText'),
    keineBereiche: m('ANBINDUNG_TEXTE.zugang.keineBereiche'),
    anlegen: m('ANBINDUNG_TEXTE.zugang.anlegen'),
    abbrechen: m('ANBINDUNG_TEXTE.zugang.abbrechen'),
    wertTitel: m('ANBINDUNG_TEXTE.zugang.wertTitel'),
    wertHinweis: m('ANBINDUNG_TEXTE.zugang.wertHinweis'),
    kopieren: m('ANBINDUNG_TEXTE.zugang.kopieren'),
    kopiert: m('ANBINDUNG_TEXTE.zugang.kopiert'),
    kopierenFehler: m('ANBINDUNG_TEXTE.zugang.kopierenFehler'),
    fertig: m('ANBINDUNG_TEXTE.zugang.fertig'),
    keine: m('ANBINDUNG_TEXTE.zugang.keine'),
    umbenennen: m('ANBINDUNG_TEXTE.zugang.umbenennen'),
    speichern: m('ANBINDUNG_TEXTE.zugang.speichern'),
    widerrufen: m('ANBINDUNG_TEXTE.zugang.widerrufen'),
    widerrufenAm: (wann: string) => m('ANBINDUNG_TEXTE.zugang.widerrufenAm', { wann }),
    angelegt: (wann: string) => m('ANBINDUNG_TEXTE.zugang.angelegt', { wann }),
    nutzung: (anzahl: number, wann: string) => m('ANBINDUNG_TEXTE.zugang.nutzung', { anzahl, wann }),
    nieBenutzt: m('ANBINDUNG_TEXTE.zugang.nieBenutzt'),
    unbekannterBereich: m('ANBINDUNG_TEXTE.zugang.unbekannterBereich'),
    frage: (name: string) => m('ANBINDUNG_TEXTE.zugang.frage', { name }),
    folge:
      m('ANBINDUNG_TEXTE.zugang.folge'),
    angaben: { name: m('ANBINDUNG_TEXTE.zugang.angaben.name'), anfang: m('ANBINDUNG_TEXTE.zugang.angaben.anfang'), rechte: m('ANBINDUNG_TEXTE.zugang.angaben.rechte'), bereiche: m('ANBINDUNG_TEXTE.zugang.angaben.bereiche'), zuletzt: m('ANBINDUNG_TEXTE.zugang.angaben.zuletzt') },
    widerrufenErledigt: (name: string) => m('ANBINDUNG_TEXTE.zugang.widerrufenErledigt', { name }),
    protokoll: m('ANBINDUNG_TEXTE.zugang.protokoll'),
    protokollLeer: m('ANBINDUNG_TEXTE.zugang.protokollLeer'),
    unbekannterSchluessel: m('ANBINDUNG_TEXTE.zugang.unbekannterSchluessel'),
    vorgang: {
      bereiche: m('ANBINDUNG_TEXTE.zugang.vorgang.bereiche'),
      seitenbaum: m('ANBINDUNG_TEXTE.zugang.vorgang.seitenbaum'),
      seite_lesen: m('ANBINDUNG_TEXTE.zugang.vorgang.seite_lesen'),
      seite_schreiben: m('ANBINDUNG_TEXTE.zugang.vorgang.seite_schreiben'),
      seite_anlegen: m('ANBINDUNG_TEXTE.zugang.vorgang.seite_anlegen'),
      suchen: m('ANBINDUNG_TEXTE.zugang.vorgang.suchen'),
      begriffe: m('ANBINDUNG_TEXTE.zugang.vorgang.begriffe'),
      abgewiesen: m('ANBINDUNG_TEXTE.zugang.vorgang.abgewiesen'),
      gebremst: m('ANBINDUNG_TEXTE.zugang.vorgang.gebremst'),
    } as Record<string, string>,
    laedt: m('ANBINDUNG_TEXTE.zugang.laedt'),
    getrennt: m('ANBINDUNG_TEXTE.zugang.getrennt'),
    gesperrt: m('ANBINDUNG_TEXTE.zugang.gesperrt'),
    /** Lampe im Kopf der Karte, je Stand von `zugaenge`; beim Laden steht statt ihr `laedt`. */
    lampe: {
      fehlt: m('ANBINDUNG_TEXTE.zugang.lampe.fehlt'),
      getrennt: m('ANBINDUNG_TEXTE.zugang.lampe.getrennt'),
      gesperrt: m('ANBINDUNG_TEXTE.zugang.lampe.gesperrt'),
      bereit: m('ANBINDUNG_TEXTE.zugang.lampe.bereit'),
    },
    nameFehlt: m('ANBINDUNG_TEXTE.zugang.nameFehlt'),
    rechtFehlt: m('ANBINDUNG_TEXTE.zugang.rechtFehlt'),
    bereichFehlt: m('ANBINDUNG_TEXTE.zugang.bereichFehlt'),
    fehler: {
      laden: m('ANBINDUNG_TEXTE.zugang.fehler.laden'),
      keineVerbindung: m('ANBINDUNG_TEXTE.zugang.fehler.keineVerbindung'),
      dienst: (status: number) => m('ANBINDUNG_TEXTE.zugang.fehler.dienst', { status }),
      anlegen: m('ANBINDUNG_TEXTE.zugang.fehler.anlegen'),
      umbenennen: m('ANBINDUNG_TEXTE.zugang.fehler.umbenennen'),
      widerrufen: m('ANBINDUNG_TEXTE.zugang.fehler.widerrufen'),
    },
  },
  /** Suche in eigenen Diensten für Dienstkarten. */
  karten: {
    keineVerbindung: m('ANBINDUNG_TEXTE.karten.keineVerbindung'),
    dienstFehler: (status: number) => m('ANBINDUNG_TEXTE.karten.dienstFehler', { status }),
    unlesbar: m('ANBINDUNG_TEXTE.karten.unlesbar'),
  },
} as const;
