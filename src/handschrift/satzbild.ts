/**
 * Bild einer Handschrift-Notiz für Druck und PDF (Stufe 6): die beschriebene Fläche in den Farben des Schemas
 * Hell ohne Papier, als eigenständiges SVG mit dem Titel als `<title>` (Alternativtext, Recherche 13). Der Satz bekommt
 * so nicht die Datei selbst (ganzes Blatt mit Linien, Rohdaten im Kopf), sondern nur, was zu sehen sein soll.
 */
import { SCHEMATA } from '../themen/schemata';
import { blattLesen } from './format/svg';
import { notizBild } from './vorschau';
import { malfarben } from './zeichnen/farben';

const HELL = (SCHEMATA.find((s) => s.id === 'hell') ?? SCHEMATA[0]).farben;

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
