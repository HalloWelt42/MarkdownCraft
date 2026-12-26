/** Texte der Basis-Bausteine des Editors (Absätze, Überschriften, Listen, Hinweisboxen und Verwandtes). */
import type { HinweisTyp } from '../markdown/dialekt';
import { katalog } from '../sprachen/katalog';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/editor-basis.json (tools/sprachen/herausziehen.mjs). */
const { m, ml } = katalog('editor-basis');

export const TEXTE_EDITOR_BASIS = {
  platzhalter: {
    absatz: m('TEXTE_EDITOR_BASIS.platzhalter.absatz'),
    leereSeite: m('TEXTE_EDITOR_BASIS.platzhalter.leereSeite'),
    aufklapperTitel: m('TEXTE_EDITOR_BASIS.platzhalter.aufklapperTitel'),
  },
  /** Pfeil vor einer Überschrift; mit ihrem Titel, damit Vorleseprogramme sagen, welcher Abschnitt gemeint ist. */
  ueberschrift: {
    einklappen: (titel: string) => m('TEXTE_EDITOR_BASIS.ueberschrift.einklappen', { hatTitel: Boolean(titel), titel }),
    ausklappen: (titel: string) => m('TEXTE_EDITOR_BASIS.ueberschrift.ausklappen', { hatTitel: Boolean(titel), titel }),
  },
  hinweis: {
    typen: {
      note: m('TEXTE_EDITOR_BASIS.hinweis.typen.note'),
      info: m('TEXTE_EDITOR_BASIS.hinweis.typen.info'),
      tip: m('TEXTE_EDITOR_BASIS.hinweis.typen.tip'),
      important: m('TEXTE_EDITOR_BASIS.hinweis.typen.important'),
      success: m('TEXTE_EDITOR_BASIS.hinweis.typen.success'),
      warning: m('TEXTE_EDITOR_BASIS.hinweis.typen.warning'),
      caution: m('TEXTE_EDITOR_BASIS.hinweis.typen.caution'),
      error: m('TEXTE_EDITOR_BASIS.hinweis.typen.error'),
      neutral: m('TEXTE_EDITOR_BASIS.hinweis.typen.neutral'),
    } satisfies Record<HinweisTyp, string>,
    typWaehlen: m('TEXTE_EDITOR_BASIS.hinweis.typWaehlen'),
    titel: m('TEXTE_EDITOR_BASIS.hinweis.titel'),
  },
  aufklapper: {
    oeffnen: m('TEXTE_EDITOR_BASIS.aufklapper.oeffnen'),
    schliessen: m('TEXTE_EDITOR_BASIS.aufklapper.schliessen'),
  },
  aufgabe: (text: string) => m('TEXTE_EDITOR_BASIS.aufgabe', { hatText: Boolean(text), text }),
  rohblock: {
    hinweis: m('TEXTE_EDITOR_BASIS.rohblock.hinweis'),
    bearbeiten: m('TEXTE_EDITOR_BASIS.rohblock.bearbeiten'),
  },
  seitenumbruch: m('TEXTE_EDITOR_BASIS.seitenumbruch'),
  inhaltsverzeichnis: {
    titel: m('TEXTE_EDITOR_BASIS.inhaltsverzeichnis.titel'),
    leer: m('TEXTE_EDITOR_BASIS.inhaltsverzeichnis.leer'),
  },
  unterseiten: {
    titel: m('TEXTE_EDITOR_BASIS.unterseiten.titel'),
    leer: m('TEXTE_EDITOR_BASIS.unterseiten.leer'),
  },
  link: {
    seiteAnlegen: (titel: string) => m('TEXTE_EDITOR_BASIS.link.seiteAnlegen', { titel }),
    zielFehlt: m('TEXTE_EDITOR_BASIS.link.zielFehlt'),
  },
  vorschau: {
    aktualisieren: m('TEXTE_EDITOR_BASIS.vorschau.aktualisieren'),
    ausschalten: m('TEXTE_EDITOR_BASIS.vorschau.ausschalten'),
    /** Karte durch das Bild selbst ersetzen. */
    alsBild: m('TEXTE_EDITOR_BASIS.vorschau.alsBild'),
    wirdGeholt: m('TEXTE_EDITOR_BASIS.vorschau.wirdGeholt'),
    nochNichtGeholt: m('TEXTE_EDITOR_BASIS.vorschau.nochNichtGeholt'),
    keineAbgelegt: m('TEXTE_EDITOR_BASIS.vorschau.keineAbgelegt'),
    holenFehler: m('TEXTE_EDITOR_BASIS.vorschau.holenFehler'),
    seiteFehlt: m('TEXTE_EDITOR_BASIS.vorschau.seiteFehlt'),
    /** Angaben einer Dienstkarte, als Tooltip neben dem Wert. */
    angaben: {
      dauer: m('TEXTE_EDITOR_BASIS.vorschau.angaben.dauer'),
      kanal: m('TEXTE_EDITOR_BASIS.vorschau.angaben.kanal'),
      format: m('TEXTE_EDITOR_BASIS.vorschau.angaben.format'),
      masse: m('TEXTE_EDITOR_BASIS.vorschau.angaben.masse'),
      groesse: m('TEXTE_EDITOR_BASIS.vorschau.angaben.groesse'),
      datum: m('TEXTE_EDITOR_BASIS.vorschau.angaben.datum'),
      ordner: m('TEXTE_EDITOR_BASIS.vorschau.angaben.ordner'),
    },
  },
  ausrichtung: {
    left: m('TEXTE_EDITOR_BASIS.ausrichtung.left'),
    center: m('TEXTE_EDITOR_BASIS.ausrichtung.center'),
    right: m('TEXTE_EDITOR_BASIS.ausrichtung.right'),
    justify: m('TEXTE_EDITOR_BASIS.ausrichtung.justify'),
  },
  slash: {
    absatz: { titel: m('TEXTE_EDITOR_BASIS.slash.absatz.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.absatz.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.absatz.suchwoerter') },
    ueberschrift: (ebene: number) => ({
      titel: m('TEXTE_EDITOR_BASIS.slash.ueberschrift.titel', { ebene }),
      beschreibung: m('TEXTE_EDITOR_BASIS.slash.ueberschrift.beschreibung', { ebene }),
      suchwoerter: [m('TEXTE_EDITOR_BASIS.slash.ueberschrift.suchwoerter.0'), m('TEXTE_EDITOR_BASIS.slash.ueberschrift.suchwoerter.1'), m('TEXTE_EDITOR_BASIS.slash.ueberschrift.suchwoerter.2'), m('TEXTE_EDITOR_BASIS.slash.ueberschrift.suchwoerter.3', { ebene })],
    }),
    zitat: { titel: m('TEXTE_EDITOR_BASIS.slash.zitat.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.zitat.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.zitat.suchwoerter') },
    aufzaehlung: { titel: m('TEXTE_EDITOR_BASIS.slash.aufzaehlung.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.aufzaehlung.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.aufzaehlung.suchwoerter') },
    nummeriert: { titel: m('TEXTE_EDITOR_BASIS.slash.nummeriert.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.nummeriert.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.nummeriert.suchwoerter') },
    aufgaben: { titel: m('TEXTE_EDITOR_BASIS.slash.aufgaben.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.aufgaben.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.aufgaben.suchwoerter') },
    hinweis: { titel: m('TEXTE_EDITOR_BASIS.slash.hinweis.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.hinweis.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.hinweis.suchwoerter') },
    aufklapper: { titel: m('TEXTE_EDITOR_BASIS.slash.aufklapper.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.aufklapper.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.aufklapper.suchwoerter') },
    link: { titel: m('TEXTE_EDITOR_BASIS.slash.link.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.link.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.link.suchwoerter') },
    trennlinie: { titel: m('TEXTE_EDITOR_BASIS.slash.trennlinie.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.trennlinie.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.trennlinie.suchwoerter') },
    seitenumbruch: { titel: m('TEXTE_EDITOR_BASIS.slash.seitenumbruch.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.seitenumbruch.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.seitenumbruch.suchwoerter') },
    inhaltsverzeichnis: { titel: m('TEXTE_EDITOR_BASIS.slash.inhaltsverzeichnis.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.inhaltsverzeichnis.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.inhaltsverzeichnis.suchwoerter') },
    unterseiten: { titel: m('TEXTE_EDITOR_BASIS.slash.unterseiten.titel'), beschreibung: m('TEXTE_EDITOR_BASIS.slash.unterseiten.beschreibung'), suchwoerter: ml('TEXTE_EDITOR_BASIS.slash.unterseiten.suchwoerter') },
  },
} as const;
