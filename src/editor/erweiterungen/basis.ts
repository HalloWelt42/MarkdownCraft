/**
 * Basis-Paket: Text, Auszeichnungen, Überschriften samt Klappen, Ausrichtung, Listen, Zitat, Hinweisboxen, Aufklapper,
 * Links samt Darstellung und Vorschau, Verzeichnisse, Seitenumbruch, der Rohblock für alles Unbekannte, das
 * Ziehen und Ablegen im Editor, der Absatz im Fokus, der Vorspann als Attribut des Dokuments und die Halte für Tab an
 * allen Bedienelementen im Editor.
 */
import type { EditorKontext, ErweiterungsPaket } from '../vertrag';
import { AufklapperTeile } from './basis/aufklapper';
import { Hinweisbox, ZitatMitHinweisbox } from './basis/hinweisbox';
import { ausrichtungsTeile } from './basis/ausrichtung';
import { MarkdownCraftLink, linkDarstellung, linkKlick, WikiLinkLeser } from './basis/links';
import { linkVorschauErweiterung } from './basis/linkvorschau';
import { Platzhalter } from './basis/platzhalter';
import { FokusAbsatz } from './basis/fokusabsatz';
import { UngenutzteTasten } from './basis/ungenutzte-tasten';
import { Rohblock, RohLeser, Rohtext } from './basis/rohblock';
import { basisSlash } from './basis/slash';
import {
  CodeImText, Grundbausteine, Hochgestellt, Markierung, MarkierungHtmlLeser, SchutzLeser, SpannenLeser, Textfarbe, Tiefgestellt, Unterstrichen,
  Zeilenumbruch,
} from './basis/text';
import { Klappen } from './basis/klappen';
import { TabHalt } from './basis/tabhalt';
import { ModusFolgen } from './basis/modus';
import { Kommentare } from './basis/kommentare';
import { Aufgabe, Aufgabenliste, Listenpunkt, Listentrenner, NummerierteListe } from './basis/listen';
import { Ueberschriften } from './basis/ueberschriften';
import { TEXTE_EDITOR_BASIS as T } from '../../texte/editor-basis';
import { Inhaltsverzeichnis, Seitenumbruch, unterseitenListe } from './basis/verzeichnisse';
import { Ablegen } from '../ziehen';
import { Vorspann } from './basis/vorspann';
import { Mitlesen } from './basis/mitlesen';
import './basis/links.css';
import './basis/linkvorschau.css';

export function basisPaket(kontext: EditorKontext): ErweiterungsPaket {
  return {
    erweiterungen: [
      Grundbausteine,
      Vorspann,
      Ablegen,
      Zeilenumbruch,
      Unterstrichen,
      ...ausrichtungsTeile(),
      ZitatMitHinweisbox,
      Hinweisbox,
      MarkdownCraftLink,
      WikiLinkLeser,
      linkKlick(kontext),
      linkDarstellung(kontext),
      linkVorschauErweiterung(kontext),
      Hochgestellt,
      Tiefgestellt,
      Markierung,
      MarkierungHtmlLeser,
      Textfarbe,
      CodeImText,
      SpannenLeser,
      SchutzLeser,
      Listenpunkt,
      NummerierteListe,
      Aufgabenliste,
      Aufgabe.configure({ nested: true, a11y: { checkboxLabel: (knoten) => T.aufgabe(knoten.textContent) } }),
      Listentrenner,
      ...AufklapperTeile,
      Inhaltsverzeichnis,
      unterseitenListe(kontext),
      Seitenumbruch,
      Rohblock,
      Rohtext,
      ...RohLeser,
      Ueberschriften,
      Klappen.configure({ speicher: () => kontext.klappzustand?.() ?? null }),
      // Erst erfahren die Ansichten den Modus (Priorität), dann gelten die Halte für Tab.
      ModusFolgen,
      TabHalt,
      Kommentare.configure({ kontext }),
      Platzhalter,
      FokusAbsatz,
      Mitlesen,
      UngenutzteTasten,
    ],
    slash: basisSlash(),
  };
}
