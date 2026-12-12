/**
 * Gestaltung des PDF aus den Werten der App (src/themen): Farben des hellen Schemas, Schriften der Einstellung
 * "Schrift". Eine Wahrheit für Bildschirm und Papier; die Vorlage kennt nur Namen.
 */
import type { Seitenbild } from '../kern/seitenbild';
import { PAPIER, RAENDER } from '../kern/seitenbild';
import type { Schriftart } from '../themen/darstellung';
import { schemaNach } from '../themen/schemata';
import type { Gestaltung, SatzSeite } from './modell';
import { CODESCHRIFT, MATHE, TEXTSCHRIFT } from './schriften';

/** Zeilenabstand: rund 140 % der Schriftgröße von Grundlinie zu Grundlinie (Prüfliste Nr. 2). */
const DURCHSCHUSS_EM = 0.72;
const ABSATZABSTAND_EM = 0.85;

export function pdfGestaltung(schriftart: Schriftart): Gestaltung {
  return {
    farben: { ...schemaNach('hell').farben },
    schriften: { text: TEXTSCHRIFT[schriftart].familie, code: CODESCHRIFT.familie, mathe: MATHE.familie, ersatz: MATHE.familie },
    durchschuss: DURCHSCHUSS_EM,
    absatzabstand: ABSATZABSTAND_EM,
  };
}

export function satzSeite(bild: Seitenbild): SatzSeite {
  return {
    papier: PAPIER[bild.format].satzname,
    quer: bild.ausrichtung === 'quer',
    raender: { ...RAENDER[bild.raender] },
    schriftgroesse: bild.schriftgroesse,
    seitenzahlen: bild.seitenzahlen,
    blocksatz: true,
  };
}
