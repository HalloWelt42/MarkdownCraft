/**
 * PDF-Export der offenen Seite: Dokumentmodell lesen, Druckdokument aufbereiten, Erzeuger wählen
 * (`erzeugerwahl.ts`), setzen. Das Seitenbild kommt aus den Einstellungen. Die Oberfläche (Exportdialog) ruft nur
 * `pdfErstellen`.
 */
import type { JSONContent } from '@tiptap/core';
import { dokumentModell } from '../../editor/modell';
import { dokumente } from '../../kern/dokument.svelte';
import { einstellungen, seitenbildAus } from '../../kern/einstellungen.svelte';
import { seitenFelderLesen } from '../../markdown/eigenschaften';
import { druckdokumentAufbereiten, type Aufbereitung } from '../../pdf/aufbereiten';
import type { Exportbericht } from '../../pdf/bericht';
import { auftragsUmfang, erzeugerWaehlen, type ErzeugerKennung, type Norm, type PdfLauf } from '../../pdf/erzeuger';
import { exportDateiname, exportTitelDerSeite } from '../dienste/exportname';
import { aktuellerText } from '../dienste/text';
import { editorKontext } from '../editorKontext';
import { dienstVorgesehen, erzeugerListe } from './erzeugerwahl';
import { pdfUmgebung } from './umgebung';
import type { HandschriftUmfang } from './reihe';
import { sprache } from '../../sprachen/sprachen';

/** Die Seite ist größer als jeder verfügbare Erzeuger annimmt. */
export class ZuGross extends Error {
  constructor(
    readonly umfang: number,
    readonly grenze: number,
    /** Der Sync-Dienst würde sie setzen, ist aber gerade nicht bereit. */
    readonly dienstMoeglich: boolean,
  ) {
    super('zu groß');
    this.name = 'ZuGross';
  }
}

export interface PdfFertig {
  pdf: Uint8Array;
  /** Name ohne Endung; Bilder der Seiten heißen danach. */
  stamm: string;
  dateiname: string;
  bericht: Exportbericht;
  /** Wo gesetzt wurde und welche Normen das PDF erfüllt. */
  ort: ErzeugerKennung;
  normen: Norm[];
}

/** Wörtlicher Text (.txt) steht im PDF als ein Block in fester Breite. */
function textAlsDokument(text: string): JSONContent {
  return { type: 'doc', content: [{ type: 'codeBlock', attrs: { language: null }, content: text ? [{ type: 'text', text }] : [] }] };
}

/** Druckauftrag der offenen Seite samt Bericht der Aufbereitung und Seitentitel (auch für Messungen). */
export async function pdfAuftrag(): Promise<Aufbereitung & { titel: string }> {
  const dok = dokumente.zustand.aktuell;
  if (!dok) throw new Error('keine Seite');
  const text = aktuellerText();
  const titel = exportTitelDerSeite();
  const schlagwoerter = dok.art === 'markdown' ? seitenFelderLesen(text).schlagwoerter : [];
  const modell = dokumentModell(dok.art === 'markdown' ? text : '', editorKontext);
  try {
    const aufbereitung = await druckdokumentAufbereiten(
      {
        doc: dok.art === 'markdown' ? modell.doc : textAlsDokument(text),
        meta: { titel, autoren: [], schlagwoerter, beschreibung: null, sprache: document.documentElement.lang || sprache() },
        seitenbild: seitenbildAus(einstellungen),
        schriftart: einstellungen.schriftart,
      },
      pdfUmgebung(editorKontext, modell),
    );
    return { ...aufbereitung, titel };
  } finally {
    modell.freigeben();
  }
}

/** Was ins PDF kommt: die offene Textseite oder Handschrift im gewählten Umfang. */
export type PdfQuelle = { art: 'seite' } | { art: 'handschrift'; umfang: HandschriftUmfang };

/** Auftrag und Dateiname (ohne Endung) der Quelle; der Name entsteht beim Start, wie der Titel im PDF. */
async function auftragVon(quelle: PdfQuelle): Promise<Aufbereitung & { stamm: string }> {
  if (quelle.art === 'handschrift') {
    const { handschriftAuftrag } = await import('./handschrift');
    return handschriftAuftrag(quelle.umfang);
  }
  // Die Regel für den Namen gilt für jeden Export (`dienste/exportname.ts`).
  const stamm = exportDateiname();
  return { ...(await pdfAuftrag()), stamm };
}

export async function pdfErstellen(lauf: PdfLauf, quelle: PdfQuelle = { art: 'seite' }): Promise<PdfFertig> {
  lauf.fortschritt('aufbereiten');
  const { auftrag, bericht, stamm } = await auftragVon(quelle);
  const umfang = auftragsUmfang(auftrag);
  const gewaehlt = await erzeugerWaehlen(erzeugerListe(), umfang);
  if (!gewaehlt) throw new ZuGross(umfang, einstellungen.pdfBrowserGrenze, dienstVorgesehen());
  const ergebnis = await gewaehlt.erzeuge(auftrag, lauf);
  // Formeln, die der Satz abgelehnt hat, stehen als Quelltext da und brauchen keinen Alternativtext mehr.
  const ersetzt = new Set(ergebnis.bericht.eintraege.filter((e) => e.art === 'formel-ersatz').map((e) => e.stelle));
  const vorher = bericht.eintraege.filter((e) => !(e.art === 'formel-alt' && ersetzt.has(e.stelle)));
  return {
    pdf: ergebnis.pdf,
    stamm,
    dateiname: `${stamm}.pdf`,
    bericht: { eintraege: [...vorher, ...ergebnis.bericht.eintraege] },
    ort: gewaehlt.kennung,
    normen: ergebnis.normen,
  };
}
