/**
 * Texte des PDF-Exports: Exportdialog, Fortschritt, Exportbericht und die Texte, die im PDF selbst
 * stehen (Seitenzahl, Verzeichnis, Ersatztexte). Die Oberfläche sagt immer "PDF", nie den Namen des Satzprogramms.
 */
import type { Ausrichtung, Papierformat, Randart } from '../kern/seitenbild';
import type { BerichtArt } from '../pdf/bericht';
import type { ErzeugerKennung, Norm, Schritt } from '../pdf/erzeuger';
import type { Satzort } from '../pdf/wahl';
import type { SeitenDateityp } from '../export/png';
import { katalog } from '../sprachen/katalog';

/** Wortlaut aus den Katalogen src/sprachen/<sprache>/pdf.json (tools/sprachen/herausziehen.mjs). */
const { m } = katalog('pdf');

export const TEXTE_PDF = {
  dialog: {
    titel: m('TEXTE_PDF.dialog.titel'),
    titelPng: m('TEXTE_PDF.dialog.titelPng'),
    dateityp: m('TEXTE_PDF.dialog.dateityp'),
    dateitypen: { pdf: m('TEXTE_PDF.dialog.dateitypen.pdf'), png: m('TEXTE_PDF.dialog.dateitypen.png') } satisfies Record<SeitenDateityp, string>,
    aufloesung: m('TEXTE_PDF.dialog.aufloesung'),
    dpi: (dpi: number) => m('TEXTE_PDF.dialog.dpi', { dpi }),
    pixel: (breite: number, hoehe: number) => m('TEXTE_PDF.dialog.pixel', { breite, hoehe }),
    format: m('TEXTE_PDF.dialog.format'),
    formate: { a4: m('TEXTE_PDF.dialog.formate.a4'), a5: m('TEXTE_PDF.dialog.formate.a5'), letter: m('TEXTE_PDF.dialog.formate.letter') } satisfies Record<Papierformat, string>,
    ausrichtung: m('TEXTE_PDF.dialog.ausrichtung'),
    ausrichtungen: { hoch: m('TEXTE_PDF.dialog.ausrichtungen.hoch'), quer: m('TEXTE_PDF.dialog.ausrichtungen.quer') } satisfies Record<Ausrichtung, string>,
    raender: m('TEXTE_PDF.dialog.raender'),
    raenderArten: { schmal: m('TEXTE_PDF.dialog.raenderArten.schmal'), normal: m('TEXTE_PDF.dialog.raenderArten.normal'), breit: m('TEXTE_PDF.dialog.raenderArten.breit') } satisfies Record<Randart, string>,
    schrift: m('TEXTE_PDF.dialog.schrift'),
    punkt: (pt: number) => m('TEXTE_PDF.dialog.punkt', { pt }),
    seitenzahlen: m('TEXTE_PDF.dialog.seitenzahlen'),
    /** Handschrift: nur das offene Blatt oder der ganze Stapel oder das ganze Heft. */
    umfang: m('TEXTE_PDF.dialog.umfang'),
    umfaenge: { blatt: m('TEXTE_PDF.dialog.umfaenge.blatt'), seite: m('TEXTE_PDF.dialog.umfaenge.seite'), stapel: m('TEXTE_PDF.dialog.umfaenge.stapel'), heft: m('TEXTE_PDF.dialog.umfaenge.heft') },
    erstellen: m('TEXTE_PDF.dialog.erstellen'),
    erstellenPng: m('TEXTE_PDF.dialog.erstellenPng'),
    neuErstellen: m('TEXTE_PDF.dialog.neuErstellen'),
    abbrechen: m('TEXTE_PDF.dialog.abbrechen'),
    speichernTitel: m('TEXTE_PDF.dialog.speichernTitel'),
    speichernTitelPng: m('TEXTE_PDF.dialog.speichernTitelPng'),
    fertig: (seiten: number, groesse: string) => m('TEXTE_PDF.dialog.fertig', { seiten, groesse }),
    /** PNG fertig: eine Seite ein Bild, mehrere ein ZIP mit je einem Bild. */
    fertigBilder: (seiten: number, groesse: string) => m('TEXTE_PDF.dialog.fertigBilder', { groesse, seiten }),
    /** Wo gesetzt wurde, in der Zeile unter dem Ergebnis. */
    orte: { 'typst-wasm': m('TEXTE_PDF.dialog.orte.typst-wasm'), 'typst-tauri': m('TEXTE_PDF.dialog.orte.typst-tauri'), 'typst-dienst': m('TEXTE_PDF.dialog.orte.typst-dienst') } satisfies Record<ErzeugerKennung, string>,
    normen: { 'ua-1': m('TEXTE_PDF.dialog.normen.ua-1'), 'a-2a': m('TEXTE_PDF.dialog.normen.a-2a') } satisfies Record<Norm, string>,
    ohneNorm: m('TEXTE_PDF.dialog.ohneNorm'),
    veraltet: m('TEXTE_PDF.dialog.veraltet'),
    vorschau: m('TEXTE_PDF.dialog.vorschau'),
    seite: (nummer: number) => m('TEXTE_PDF.dialog.seite', { nummer }),
    leer: m('TEXTE_PDF.dialog.leer'),
    leerPng: m('TEXTE_PDF.dialog.leerPng'),
    zuGross: (umfang: string, grenze: string) =>
      m('TEXTE_PDF.dialog.zuGross', { umfang, grenze }),
    zuGrossDienst: (umfang: string, grenze: string) =>
      m('TEXTE_PDF.dialog.zuGrossDienst', { umfang, grenze }),
  },

  /** Einstellung "PDF erstellen" (Einstellungen, Drucken); angeboten wird nur, was in diesem Browser oder dieser App geht. */
  satzort: {
    titel: m('TEXTE_PDF.satzort.titel'),
    text: m('TEXTE_PDF.satzort.text'),
    werte: {
      automatisch: m('TEXTE_PDF.satzort.werte.automatisch'),
      'typst-wasm': m('TEXTE_PDF.satzort.werte.typst-wasm'),
      'typst-tauri': m('TEXTE_PDF.satzort.werte.typst-tauri'),
      'typst-dienst': m('TEXTE_PDF.satzort.werte.typst-dienst'),
    } satisfies Record<Satzort, string>,
    automatischText: {
      app: m('TEXTE_PDF.satzort.automatischText.app'),
      rechner: m('TEXTE_PDF.satzort.automatischText.rechner'),
      mobil: m('TEXTE_PDF.satzort.automatischText.mobil'),
    },
  },

  schritte: {
    aufbereiten: m('TEXTE_PDF.schritte.aufbereiten'),
    laden: m('TEXTE_PDF.schritte.laden'),
    setzen: m('TEXTE_PDF.schritte.setzen'),
    vorschau: m('TEXTE_PDF.schritte.vorschau'),
  } satisfies Record<Schritt, string>,

  /** Fortschritt beim Zeichnen der Bilder (PNG). */
  bilder: (fertig: number, gesamt: number) => m('TEXTE_PDF.bilder', { fertig, gesamt }),

  bericht: {
    titel: m('TEXTE_PDF.bericht.titel'),
    alles: m('TEXTE_PDF.bericht.alles'),
    alleZeigen: (anzahl: number) => m('TEXTE_PDF.bericht.alleZeigen', { anzahl }),
    wenigerZeigen: m('TEXTE_PDF.bericht.wenigerZeigen'),
    arten: {
      'formel-ersatz': m('TEXTE_PDF.bericht.arten.formel-ersatz'),
      'formel-alt': m('TEXTE_PDF.bericht.arten.formel-alt'),
      'alt-ersatz': m('TEXTE_PDF.bericht.arten.alt-ersatz'),
      'bild-fehlt': m('TEXTE_PDF.bericht.arten.bild-fehlt'),
      'bild-extern': m('TEXTE_PDF.bericht.arten.bild-extern'),
      'bild-gewandelt': m('TEXTE_PDF.bericht.arten.bild-gewandelt'),
      'diagramm-fehler': m('TEXTE_PDF.bericht.arten.diagramm-fehler'),
      'diagramm-klein': m('TEXTE_PDF.bericht.arten.diagramm-klein'),
      'beschriftung-aufgeloest': m('TEXTE_PDF.bericht.arten.beschriftung-aufgeloest'),
      'schrift-ersetzt': m('TEXTE_PDF.bericht.arten.schrift-ersetzt'),
      'zeichen-ersatz': m('TEXTE_PDF.bericht.arten.zeichen-ersatz'),
      'zeichen-fehlt': m('TEXTE_PDF.bericht.arten.zeichen-fehlt'),
      medium: m('TEXTE_PDF.bericht.arten.medium'),
      quelltext: m('TEXTE_PDF.bericht.arten.quelltext'),
      norm: m('TEXTE_PDF.bericht.arten.norm'),
    } satisfies Record<BerichtArt, string>,
  },

  /** Texte im PDF selbst. */
  satz: {
    seitenzahl: m('TEXTE_PDF.satz.seitenzahl'),
    inhalt: m('TEXTE_PDF.satz.inhalt'),
    glossar: m('TEXTE_PDF.satz.glossar'),
    fundstellen: m('TEXTE_PDF.satz.fundstellen'),
    bild: m('TEXTE_PDF.satz.bild'),
    diagramm: m('TEXTE_PDF.satz.diagramm'),
    grafik: m('TEXTE_PDF.satz.grafik'),
    formel: (latex: string) => m('TEXTE_PDF.satz.formel', { latex }),
    formelGesprochen: (sprache: string) => m('TEXTE_PDF.satz.formelGesprochen', { sprache }),
    bildFehlt: (name: string) => m('TEXTE_PDF.satz.bildFehlt', { name }),
    bildExtern: m('TEXTE_PDF.satz.bildExtern'),
    /** Alternativtext einer Blattseite der Handschrift. */
    handschriftSeite: (titel: string, seite: number, gesamt: number) => m('TEXTE_PDF.satz.handschriftSeite', { titel, seite, gesamt }),
    medien: { video: m('TEXTE_PDF.satz.medien.video'), audio: m('TEXTE_PDF.satz.medien.audio'), pdf: m('TEXTE_PDF.satz.medien.pdf'), anhang: m('TEXTE_PDF.satz.medien.anhang'), tonnotiz: m('TEXTE_PDF.satz.medien.tonnotiz'), einbettung: m('TEXTE_PDF.satz.medien.einbettung') },
  },

  meldung: {
    fehler: m('TEXTE_PDF.meldung.fehler'),
    satzFehlt: m('TEXTE_PDF.meldung.satzFehlt'),
    abgebrochen: m('TEXTE_PDF.meldung.abgebrochen'),
    abgebrochenPng: m('TEXTE_PDF.meldung.abgebrochenPng'),
    bilderFehler: m('TEXTE_PDF.meldung.bilderFehler'),
    vorschauFehler: m('TEXTE_PDF.meldung.vorschauFehler'),
  },
};
