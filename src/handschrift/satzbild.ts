/**
 * Bild einer Handschrift-Notiz für Druck und PDF (Stufe 6): die beschriebene Fläche in den Farben des Schemas
 * Hell ohne Papier, als eigenständiges SVG mit dem Titel als `<title>` (Alternativtext, Recherche 13). Der Satz bekommt
 * so nicht die Datei selbst (ganzes Blatt mit Linien, Rohdaten im Kopf), sondern nur, was zu sehen sein soll.
 */
import { SCHEMATA } from '../themen/schemata';
import { blattLesen } from './format/svg';
import type { Blatt } from './modell';
import { sorteDunkel } from './papier/zeichnung';
import { notizBild, seitenBild, type NotizBild } from './vorschau';
import { malfarben } from './zeichnen/farben';

const HELL = (SCHEMATA.find((s) => s.id === 'hell') ?? SCHEMATA[0]).farben;
const DUNKEL = (SCHEMATA.find((s) => s.id === 'dunkel') ?? SCHEMATA[0]).farben;

/**
 * Bild für den Satz: `svg` mit der beschriebenen Fläche, `leer` für eine Notiz ohne Striche (im Editor ein Hinweis, im
 * Satz nichts), null, wenn die Datei sich nicht als Notiz lesen lässt.
 */
export type SatzBild = { art: 'svg'; svg: string } | { art: 'leer' };

export function satzBild(text: string, titel: string): SatzBild | null {
  const gelesen = blattLesen(text);
  if (!gelesen.ok) return null;
  const bild = notizBild(gelesen.blatt, {
    farben: { art: 'fest', mal: malfarben(HELL), linie: HELL['linie-stark'], flaeche: HELL['flaeche-inhalt'] },
    titel,
  });
  return bild ? { art: 'svg', svg: bild.svg } : { art: 'leer' };
}

/**
 * Eine ganze Seite des Blatts für das PDF: Papier wie gedruckt (seine eigenen Farben, die Flächen der App
 * im Schema Hell), darauf die Schrift. Auf dunklem Papier schreibt die Tinte in den Farben des Schemas Dunkel, wie in
 * der Ansicht, damit sie lesbar bleibt. `titel` ist der Alternativtext der Seite.
 */
export function seitenSatzBild(blatt: Blatt, seite: number, titel: string): NotizBild {
  const tinte = sorteDunkel(blatt.papier.sorte) ? DUNKEL : HELL;
  return seitenBild(blatt, seite, {
    farben: { art: 'fest', mal: malfarben(tinte), linie: HELL['linie-stark'], flaeche: HELL['flaeche-inhalt'] },
    titel,
    kennung: `kt-seite-${seite + 1}`,
  });
}
