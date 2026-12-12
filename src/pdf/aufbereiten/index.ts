/**
 * Aufbereitung (Recherche 13, 5.2): Dokumentmodell (JSON des Schemas) -> Druckdokument samt Dateien. Zuerst ein
 * Rundgang für das, was vorher feststehen muss (Anker aller Überschriften, Fußnoten), dann die Blöcke in
 * Dokumentreihenfolge. Plattformneutral: was nur die App kann (Anhänge lesen, Diagramme zeichnen), kommt über die
 * Umgebung.
 */
import type { JSONContent } from '@tiptap/core';
import type { Seitenbild } from '../../kern/seitenbild';
import { blattMasse, RAENDER, satzbreitePt } from '../../kern/seitenbild';
import { AnkerVergabe } from '../../markdown/anker';
import type { Schriftart } from '../../themen/darstellung';
import { TEXTE_PDF } from '../../texte/pdf';
import { leererBericht, type Exportbericht } from '../bericht';
import { pdfGestaltung, satzSeite } from '../gestaltung';
import type { Druckauftrag, GlossarEintrag, Metadaten } from '../modell';
import { attr, textVon, type Arbeit, type AufbereitungsUmgebung } from './arbeit';
import { bloeckeAufbereiten } from './bloecke';
import { inlineAufbereiten } from './inline';
import { fussnotenLesen } from '../../markdown/fussnoten';
import { sprache } from '../../sprachen/sprachen';

export type { AufbereitungsUmgebung, DienstkarteImSatz, VerweisZiel } from './arbeit';

export interface Aufbereitungseingabe {
  /** Dokument als JSON des Schemas. */
  doc: JSONContent;
  meta: Metadaten;
  seitenbild: Seitenbild;
  schriftart: Schriftart;
}

export interface Aufbereitung {
  auftrag: Druckauftrag;
  bericht: Exportbericht;
}

/** Titel als Überschrift: Überschriften und Aufklapper mit Überschrift als Titel (FORMAT.md). */
function istUeberschrift(k: JSONContent): boolean {
  return k.type === 'heading' || (k.type === 'detailsSummary' && Number(k.attrs?.ebene) >= 1);
}

/** Anker der Überschriften in Dokumentreihenfolge und alle Fußnoten-Definitionen. */
function vorab(doc: JSONContent): { anker: (string | null)[]; fussnoten: Map<string, string> } {
  const vergabe = new AnkerVergabe();
  const anker: (string | null)[] = [];
  const fussnoten = new Map<string, string>();
  const besuchen = (k: JSONContent) => {
    if (istUeberschrift(k)) {
      const text = textVon(k);
      anker.push(text.trim() ? vergabe.anker(text) : null);
      return;
    }
    if (k.type === 'rohblock') {
      for (const { id, text } of fussnotenLesen(attr(k, 'quelle', '')) ?? []) if (!fussnoten.has(id)) fussnoten.set(id, text);
      return;
    }
    (k.content ?? []).forEach(besuchen);
  };
  besuchen(doc);
  return { anker, fussnoten };
}

/** Ein Begriff, wie er beim ersten Vorkommen ins Glossar kommt; die Beschreibung ist noch Markdown. */
interface RoherBegriff {
  id: string;
  name: string;
  beschreibung: string;
}

/** Schlüssel gleicher Bytes (Schriften aus mehreren Grafiken kommen oft doppelt). */
function bytesSchluessel(daten: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < daten.length; i++) h = Math.imul(h ^ daten[i], 0x01000193);
  return `${daten.length}:${(h >>> 0).toString(16)}`;
}

/**
 * Glossar: Beschreibungen ins Druckmodell, nach Namen sortiert. Eine Beschreibung kann selbst Begriffe nennen, die
 * dann auch ins Glossar kommen; die Liste wächst also beim Durchgehen, jeder Begriff kommt einmal dran.
 */
async function glossarAufbereiten(begriffe: ReadonlyMap<string, RoherBegriff>, arbeit: Arbeit): Promise<GlossarEintrag[]> {
  const eintraege: GlossarEintrag[] = [];
  while (eintraege.length < begriffe.size) {
    const b = [...begriffe.values()][eintraege.length];
    const beschreibung = b.beschreibung.trim() ? await inlineAufbereiten(arbeit.umgebung.inline(b.beschreibung), arbeit) : [];
    eintraege.push({ id: b.id, name: b.name, beschreibung });
  }
  return eintraege.sort((a, b) => a.name.localeCompare(b.name, sprache()));
}

export async function druckdokumentAufbereiten(eingabe: Aufbereitungseingabe, umgebung: AufbereitungsUmgebung): Promise<Aufbereitung> {
  const { anker, fussnoten } = vorab(eingabe.doc);
  const anhaenge = new Map<string, Uint8Array>();
  const schriften = new Map<string, Uint8Array>();
  const begriffe = new Map<string, RoherBegriff>();
  const bericht = leererBericht();
  let zaehler = 0;
  const arbeit: Arbeit = {
    umgebung,
    bericht,
    anhaenge,
    anker: new Set(anker.filter((a): a is string => a !== null)),
    ankerFolge: [...anker],
    fussnoten,
    fussnotenGesetzt: new Set(),
    satzbreitePt: satzbreitePt(eingabe.seitenbild),
    satzhoehePt: ((blattMasse(eingabe.seitenbild).hoehe - RAENDER[eingabe.seitenbild.raender].oben - RAENDER[eingabe.seitenbild.raender].unten) * 72) / 25.4,
    schriftPt: eingabe.seitenbild.schriftgroesse,
    ablegen(ordner, endung, daten) {
      const pfad = `/${ordner}/${++zaehler}.${endung}`;
      anhaenge.set(pfad, daten);
      return pfad;
    },
    schriftAufnehmen(daten) {
      schriften.set(bytesSchluessel(daten), daten);
    },
    begriffKennung(name, beschreibung) {
      const schluessel = name.toLocaleLowerCase(sprache());
      let begriff = begriffe.get(schluessel);
      if (!begriff) {
        begriff = { id: `b${begriffe.size + 1}`, name, beschreibung };
        begriffe.set(schluessel, begriff);
      }
      return begriff.id;
    },
  };
  const bloecke = await bloeckeAufbereiten(eingabe.doc.content, arbeit);
  const glossar = await glossarAufbereiten(begriffe, arbeit);
  return {
    auftrag: {
      dokument: {
        fassung: 1,
        meta: eingabe.meta,
        seite: satzSeite(eingabe.seitenbild),
        gestaltung: pdfGestaltung(eingabe.schriftart),
        texte: {
          seitenzahl: TEXTE_PDF.satz.seitenzahl,
          inhalt: TEXTE_PDF.satz.inhalt,
          glossar: TEXTE_PDF.satz.glossar,
          fundstellen: TEXTE_PDF.satz.fundstellen,
        },
        bloecke,
        glossar,
      },
      anhaenge,
      schriften: [...schriften.values()],
    },
    bericht,
  };
}
