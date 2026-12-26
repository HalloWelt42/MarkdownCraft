/**
 * Texte der Baugruppe Medien: Bilder, Video, Audio, PDF, Anhänge, Einbettungen, Skizze, Zeichnung,
 * Status, Emoji, Datum und Spalten. Einzige Stelle für diese Wörter; kurz, übliche Begriffe.
 */
import { katalog } from '../sprachen/katalog';
import { zahl, datum } from '../sprachen/format';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/editor-medien.json (tools/sprachen/herausziehen.mjs). */
const { m, ml } = katalog('editor-medien');

export const STATUS_FARB_TITEL = {
  grau: m('STATUS_FARB_TITEL.grau'),
  blau: m('STATUS_FARB_TITEL.blau'),
  gruen: m('STATUS_FARB_TITEL.gruen'),
  gelb: m('STATUS_FARB_TITEL.gelb'),
  rot: m('STATUS_FARB_TITEL.rot'),
  lila: m('STATUS_FARB_TITEL.lila'),
} as const;

export const TEXTE_MEDIEN = {
  slash: {
    bild: { titel: m('TEXTE_MEDIEN.slash.bild.titel'), beschreibung: m('TEXTE_MEDIEN.slash.bild.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.bild.suchwoerter') },
    video: { titel: m('TEXTE_MEDIEN.slash.video.titel'), beschreibung: m('TEXTE_MEDIEN.slash.video.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.video.suchwoerter') },
    audio: { titel: m('TEXTE_MEDIEN.slash.audio.titel'), beschreibung: m('TEXTE_MEDIEN.slash.audio.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.audio.suchwoerter') },
    pdf: { titel: m('TEXTE_MEDIEN.slash.pdf.titel'), beschreibung: m('TEXTE_MEDIEN.slash.pdf.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.pdf.suchwoerter') },
    anhang: { titel: m('TEXTE_MEDIEN.slash.anhang.titel'), beschreibung: m('TEXTE_MEDIEN.slash.anhang.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.anhang.suchwoerter') },
    einbetten: { titel: m('TEXTE_MEDIEN.slash.einbetten.titel'), beschreibung: m('TEXTE_MEDIEN.slash.einbetten.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.einbetten.suchwoerter') },
    /** Karten aus eigenen Diensten; der Titel ist der Name des Dienstes. */
    videoarchiv: { titel: m('TEXTE_MEDIEN.slash.videoarchiv.titel'), beschreibung: m('TEXTE_MEDIEN.slash.videoarchiv.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.videoarchiv.suchwoerter') },
    'cloud-dateien': { titel: m('TEXTE_MEDIEN.slash.cloud-dateien.titel'), beschreibung: m('TEXTE_MEDIEN.slash.cloud-dateien.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.cloud-dateien.suchwoerter') },
    bildarchiv: { titel: m('TEXTE_MEDIEN.slash.bildarchiv.titel'), beschreibung: m('TEXTE_MEDIEN.slash.bildarchiv.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.bildarchiv.suchwoerter') },
    textstelle: { titel: m('TEXTE_MEDIEN.slash.textstelle.titel'), beschreibung: m('TEXTE_MEDIEN.slash.textstelle.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.textstelle.suchwoerter') },
    skizze: { titel: m('TEXTE_MEDIEN.slash.skizze.titel'), beschreibung: m('TEXTE_MEDIEN.slash.skizze.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.skizze.suchwoerter') },
    zeichnung: { titel: m('TEXTE_MEDIEN.slash.zeichnung.titel'), beschreibung: m('TEXTE_MEDIEN.slash.zeichnung.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.zeichnung.suchwoerter') },
    handschrift: { titel: m('TEXTE_MEDIEN.slash.handschrift.titel'), beschreibung: m('TEXTE_MEDIEN.slash.handschrift.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.handschrift.suchwoerter') },
    handschriftEinbinden: { titel: m('TEXTE_MEDIEN.slash.handschriftEinbinden.titel'), beschreibung: m('TEXTE_MEDIEN.slash.handschriftEinbinden.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.handschriftEinbinden.suchwoerter') },
    status: { titel: m('TEXTE_MEDIEN.slash.status.titel'), beschreibung: m('TEXTE_MEDIEN.slash.status.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.status.suchwoerter') },
    emoji: { titel: m('TEXTE_MEDIEN.slash.emoji.titel'), beschreibung: m('TEXTE_MEDIEN.slash.emoji.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.emoji.suchwoerter') },
    datum: { titel: m('TEXTE_MEDIEN.slash.datum.titel'), beschreibung: m('TEXTE_MEDIEN.slash.datum.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.datum.suchwoerter') },
    spalten2: { titel: m('TEXTE_MEDIEN.slash.spalten2.titel'), beschreibung: m('TEXTE_MEDIEN.slash.spalten2.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.spalten2.suchwoerter') },
    spalten3: { titel: m('TEXTE_MEDIEN.slash.spalten3.titel'), beschreibung: m('TEXTE_MEDIEN.slash.spalten3.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.spalten3.suchwoerter') },
    spalten4: { titel: m('TEXTE_MEDIEN.slash.spalten4.titel'), beschreibung: m('TEXTE_MEDIEN.slash.spalten4.beschreibung'), suchwoerter: ml('TEXTE_MEDIEN.slash.spalten4.suchwoerter') },
  },
  leiste: {
    links: m('TEXTE_MEDIEN.leiste.links'),
    mitte: m('TEXTE_MEDIEN.leiste.mitte'),
    rechts: m('TEXTE_MEDIEN.leiste.rechts'),
    unterschrift: m('TEXTE_MEDIEN.leiste.unterschrift'),
    altText: m('TEXTE_MEDIEN.leiste.altText'),
    ersetzen: m('TEXTE_MEDIEN.leiste.ersetzen'),
    herunterladen: m('TEXTE_MEDIEN.leiste.herunterladen'),
    /** Bild aus dem Netz in den Ordner für Anhänge holen. */
    beiSeiteSpeichern: m('TEXTE_MEDIEN.leiste.beiSeiteSpeichern'),
    oeffnen: m('TEXTE_MEDIEN.leiste.oeffnen'),
    loeschen: m('TEXTE_MEDIEN.leiste.loeschen'),
    bearbeiten: m('TEXTE_MEDIEN.leiste.bearbeiten'),
    vollbild: m('TEXTE_MEDIEN.leiste.vollbild'),
    alsAnhang: m('TEXTE_MEDIEN.leiste.alsAnhang'),
    alsPdf: m('TEXTE_MEDIEN.leiste.alsPdf'),
    alsLink: m('TEXTE_MEDIEN.leiste.alsLink'),
    adresse: m('TEXTE_MEDIEN.leiste.adresse'),
    groesse: m('TEXTE_MEDIEN.leiste.groesse'),
    groesseZiehen: m('TEXTE_MEDIEN.leiste.groesseZiehen'),
    /** Stufe der Größenwahl in Prozent der Spalte. */
    prozent: (wert: number) => `${wert} %`,
    originalgroesse: m('TEXTE_MEDIEN.leiste.originalgroesse'),
    /** Bild im Text ohne Breitenangabe: so hoch wie die Schrift. */
    textgroesse: m('TEXTE_MEDIEN.leiste.textgroesse'),
    hoehe: m('TEXTE_MEDIEN.leiste.hoehe'),
  },
  eingabe: {
    unterschrift: m('TEXTE_MEDIEN.eingabe.unterschrift'),
    altText: m('TEXTE_MEDIEN.eingabe.altText'),
    uebernehmen: m('TEXTE_MEDIEN.eingabe.uebernehmen'),
    abbrechen: m('TEXTE_MEDIEN.eingabe.abbrechen'),
  },
  bild: {
    fehlt: m('TEXTE_MEDIEN.bild.fehlt'),
  },
  /** Handschrift-Block (Stufe 6). */
  handschrift: {
    schreiben: m('TEXTE_MEDIEN.handschrift.schreiben'),
    ansehen: m('TEXTE_MEDIEN.handschrift.ansehen'),
    leer: m('TEXTE_MEDIEN.handschrift.leer'),
    leerLesen: m('TEXTE_MEDIEN.handschrift.leerLesen'),
    fehlt: m('TEXTE_MEDIEN.handschrift.fehlt'),
    unlesbar: m('TEXTE_MEDIEN.handschrift.unlesbar'),
  },
  medium: {
    fehlt: m('TEXTE_MEDIEN.medium.fehlt'),
  },
  /** Überschrift des Abschnitts im Kontextmenü je Knoten. */
  kontext: {
    bild: m('TEXTE_MEDIEN.kontext.bild'),
    handschrift: m('TEXTE_MEDIEN.kontext.handschrift'),
    einfuegen: m('TEXTE_MEDIEN.kontext.einfuegen'),
    bildImText: m('TEXTE_MEDIEN.kontext.bildImText'),
    video: m('TEXTE_MEDIEN.kontext.video'),
    audio: m('TEXTE_MEDIEN.kontext.audio'),
    pdf: m('TEXTE_MEDIEN.kontext.pdf'),
    anhang: m('TEXTE_MEDIEN.kontext.anhang'),
    einbettung: m('TEXTE_MEDIEN.kontext.einbettung'),
    tonnotiz: m('TEXTE_MEDIEN.kontext.tonnotiz'),
    status: m('TEXTE_MEDIEN.kontext.status'),
    spalten: m('TEXTE_MEDIEN.kontext.spalten'),
    spalte: m('TEXTE_MEDIEN.kontext.spalte'),
  },
  einbettung: {
    platzhalter: m('TEXTE_MEDIEN.einbettung.platzhalter'),
    knopf: m('TEXTE_MEDIEN.einbettung.knopf'),
    ohneNetz: m('TEXTE_MEDIEN.einbettung.ohneNetz'),
    linkOeffnen: m('TEXTE_MEDIEN.einbettung.linkOeffnen'),
    ungueltig: m('TEXTE_MEDIEN.einbettung.ungueltig'),
    angebot: m('TEXTE_MEDIEN.einbettung.angebot'),
    /** Angebot an einer eingefügten Adresse eines eigenen Dienstes. */
    alsKarte: m('TEXTE_MEDIEN.einbettung.alsKarte'),
    alsKarteTitel: (dienst: string) => m('TEXTE_MEDIEN.einbettung.alsKarteTitel', { dienst }),
    /** Dieselbe Stelle, wenn der Dienst das Bild in voller Größe liefert. */
    bildTitel: (dienst: string) => m('TEXTE_MEDIEN.einbettung.bildTitel', { dienst }),
    bildWirdGeholt: m('TEXTE_MEDIEN.einbettung.bildWirdGeholt'),
    karteWirdGeholt: m('TEXTE_MEDIEN.einbettung.karteWirdGeholt'),
    karteFehler: m('TEXTE_MEDIEN.einbettung.karteFehler'),
    arten: {
      video: m('TEXTE_MEDIEN.einbettung.arten.video'),
      audio: m('TEXTE_MEDIEN.einbettung.arten.audio'),
      design: m('TEXTE_MEDIEN.einbettung.arten.design'),
      whiteboard: m('TEXTE_MEDIEN.einbettung.arten.whiteboard'),
      tabelle: m('TEXTE_MEDIEN.einbettung.arten.tabelle'),
      dokument: m('TEXTE_MEDIEN.einbettung.arten.dokument'),
      praesentation: m('TEXTE_MEDIEN.einbettung.arten.praesentation'),
      formular: m('TEXTE_MEDIEN.einbettung.arten.formular'),
      karte: m('TEXTE_MEDIEN.einbettung.arten.karte'),
      code: m('TEXTE_MEDIEN.einbettung.arten.code'),
      seite: m('TEXTE_MEDIEN.einbettung.arten.seite'),
    },
    karte: {
      oeffnen: m('TEXTE_MEDIEN.einbettung.karte.oeffnen'),
      aktualisieren: m('TEXTE_MEDIEN.einbettung.karte.aktualisieren'),
      wirdGeholt: m('TEXTE_MEDIEN.einbettung.karte.wirdGeholt'),
      vermerk: m('TEXTE_MEDIEN.einbettung.karte.vermerk'),
      ohneDienst: m('TEXTE_MEDIEN.einbettung.karte.ohneDienst'),
      nichtAbgelegt: m('TEXTE_MEDIEN.einbettung.karte.nichtAbgelegt'),
      bildFehlt: m('TEXTE_MEDIEN.einbettung.karte.bildFehlt'),
      fehler: m('TEXTE_MEDIEN.einbettung.karte.fehler'),
      /** Wo es nie ein Kartenbild gibt (Basic): nur der Weg zur Karte, ohne zu sagen, was fehlt. */
      nurLink: m('TEXTE_MEDIEN.einbettung.karte.nurLink'),
    },
  },
  /**
   * Wortstamm im Namen neuer Skizzen und Zeichnungen, etwa skizze-1a2b3c4d.excalidraw.svg: ein Wort, klein,
   * nur a bis z. Er folgt der Sprache beim Anlegen; vorhandene Dateien behalten ihren Namen und werden an der Endung erkannt.
   */
  dateiname: {
    skizze: m('TEXTE_MEDIEN.dateiname.skizze'),
    zeichnung: m('TEXTE_MEDIEN.dateiname.zeichnung'),
  },
  dialog: {
    skizze: m('TEXTE_MEDIEN.dialog.skizze'),
    zeichnung: m('TEXTE_MEDIEN.dialog.zeichnung'),
    speichern: m('TEXTE_MEDIEN.dialog.speichern'),
    schliessen: m('TEXTE_MEDIEN.dialog.schliessen'),
    verwerfenFrage: m('TEXTE_MEDIEN.dialog.verwerfenFrage'),
    verwerfen: m('TEXTE_MEDIEN.dialog.verwerfen'),
    weiter: m('TEXTE_MEDIEN.dialog.weiter'),
    laedt: m('TEXTE_MEDIEN.dialog.laedt'),
    speichert: m('TEXTE_MEDIEN.dialog.speichert'),
  },
  status: {
    titel: m('TEXTE_MEDIEN.status.titel'),
    platzhalter: m('TEXTE_MEDIEN.status.platzhalter'),
    farbe: m('TEXTE_MEDIEN.status.farbe'),
  },
  emoji: {
    keineTreffer: m('TEXTE_MEDIEN.emoji.keineTreffer'),
    zuletzt: m('TEXTE_MEDIEN.emoji.zuletzt'),
    gesichter: m('TEXTE_MEDIEN.emoji.gesichter'),
  },
  spalten: {
    anzahl: m('TEXTE_MEDIEN.spalten.anzahl'),
    gleich: m('TEXTE_MEDIEN.spalten.gleich'),
    linksSchmal: m('TEXTE_MEDIEN.spalten.linksSchmal'),
    rechtsSchmal: m('TEXTE_MEDIEN.spalten.rechtsSchmal'),
    mitteBreit: m('TEXTE_MEDIEN.spalten.mitteBreit'),
    loeschen: m('TEXTE_MEDIEN.spalten.loeschen'),
  },
  meldung: {
    ablegenFehler: m('TEXTE_MEDIEN.meldung.ablegenFehler'),
    speichernFehler: m('TEXTE_MEDIEN.meldung.speichernFehler'),
    skizzeLadenFehler: m('TEXTE_MEDIEN.meldung.skizzeLadenFehler'),
    zeichnungLadenFehler: m('TEXTE_MEDIEN.meldung.zeichnungLadenFehler'),
    zeichnungKeineVerbindung: m('TEXTE_MEDIEN.meldung.zeichnungKeineVerbindung'),
    herunterladenFehler: m('TEXTE_MEDIEN.meldung.herunterladenFehler'),
    /** Bilder aus dem Netz; der Pfad steht so da, wie er im Markdown steht, nur lesbar. */
    netzbildGespeichert: (pfad: string) => m('TEXTE_MEDIEN.meldung.netzbildGespeichert', { pfad }),
    netzbildSchonDa: (pfad: string) => m('TEXTE_MEDIEN.meldung.netzbildSchonDa', { pfad }),
    netzbildLaeuft: m('TEXTE_MEDIEN.meldung.netzbildLaeuft'),
    netzbildFehler: m('TEXTE_MEDIEN.meldung.netzbildFehler'),
    svgZuGross: (name: string, grenze: string) => m('TEXTE_MEDIEN.meldung.svgZuGross', { name, grenze }),
    svgNichtLesbar: (name: string) => m('TEXTE_MEDIEN.meldung.svgNichtLesbar', { name }),
    svgMitVerlust: (name: string) => m('TEXTE_MEDIEN.meldung.svgMitVerlust', { name }),
  },
} as const;

/** Datum im deutschen Format, etwa "02.12.2026". */
export function datumText(wann: Date): string {
  return datum(wann, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Dateigröße lesbar: höchstens drei Ziffern vor dem Komma, ab 1000 die nächste Einheit, unter 100 zwei
 * Nachkommastellen, darüber eine ("0,98 MB", "31,10 MB", "447,0 MB"; nie "1021 KB"). Bytes ganz.
 */
export function groesseText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const einheiten = ['B', 'KB', 'MB', 'GB', 'TB'];
  let wert = bytes;
  let stufe = 0;
  const stellen = (w: number) => (w < 100 ? 2 : 1);
  // Erst gerundet entscheidet sich, ob es vierstellig würde (999,96 KB wäre "1000,0 KB").
  while (stufe < einheiten.length - 1 && (stufe === 0 ? wert >= 1000 : Number(wert.toFixed(stellen(wert))) >= 1000)) {
    wert /= 1024;
    stufe += 1;
  }
  if (stufe === 0) return `${Math.round(wert)} B`;
  const n = stellen(wert);
  return `${zahl(wert, { minimumFractionDigits: n, maximumFractionDigits: n, useGrouping: false })} ${einheiten[stufe]}`;
}

/**
 * Suchwörter der Anbieter zum Einbetten im Slash-Menü, je Anbieter (integration/einbettung/anbieter.ts); Namen und
 * Kürzel der Anbieter stehen dort, hier die Wörter der Sprache. Kleingeschrieben, wie man sucht, nicht wörtlich übersetzt.
 */
export const EINBETTUNG_SUCHWOERTER = {
  loom: ml('EINBETTUNG_SUCHWOERTER.loom'),
  spotify: ml('EINBETTUNG_SUCHWOERTER.spotify'),
  soundcloud: ml('EINBETTUNG_SUCHWOERTER.soundcloud'),
  figma: ml('EINBETTUNG_SUCHWOERTER.figma'),
  canva: ml('EINBETTUNG_SUCHWOERTER.canva'),
  framer: ml('EINBETTUNG_SUCHWOERTER.framer'),
  miro: ml('EINBETTUNG_SUCHWOERTER.miro'),
  excalidraw: ml('EINBETTUNG_SUCHWOERTER.excalidraw'),
  googleTabellen: ml('EINBETTUNG_SUCHWOERTER.googleTabellen'),
  airtable: ml('EINBETTUNG_SUCHWOERTER.airtable'),
  googleDokumente: ml('EINBETTUNG_SUCHWOERTER.googleDokumente'),
  googleAblage: ml('EINBETTUNG_SUCHWOERTER.googleAblage'),
  onedrive: ml('EINBETTUNG_SUCHWOERTER.onedrive'),
  googlePraesentation: ml('EINBETTUNG_SUCHWOERTER.googlePraesentation'),
  pitch: ml('EINBETTUNG_SUCHWOERTER.pitch'),
  googleFormulare: ml('EINBETTUNG_SUCHWOERTER.googleFormulare'),
  typeform: ml('EINBETTUNG_SUCHWOERTER.typeform'),
  tally: ml('EINBETTUNG_SUCHWOERTER.tally'),
  openstreetmap: ml('EINBETTUNG_SUCHWOERTER.openstreetmap'),
  codepen: ml('EINBETTUNG_SUCHWOERTER.codepen'),
  codesandbox: ml('EINBETTUNG_SUCHWOERTER.codesandbox'),
  stackblitz: ml('EINBETTUNG_SUCHWOERTER.stackblitz'),
  jsfiddle: ml('EINBETTUNG_SUCHWOERTER.jsfiddle'),
  seite: ml('EINBETTUNG_SUCHWOERTER.seite'),
};
