/**
 * Druckauftrag aus Handschrift: je Seite eines Blatts eine eigene PDF-Seite, in Blattfolge und Seitenfolge
 * (loses Blatt, alle Blätter eines Stapels, alle Seiten eines Hefts). Jede PDF-Seite hat das Verhältnis ihrer
 * Blattseite und ist so groß, wie das gewählte Papierformat es erlaubt (hochkant oder quer, wie die Seite steht). Kein
 * Titel, kein Rand, keine Seitenzahl: Das Papier des Blatts füllt die Seite. Reine Logik ohne Oberfläche.
 */
import type { Blatt } from '../handschrift/modell';
import { seitenSatzBild } from '../handschrift/satzbild';
import { seitenHoehe, seitenZahl } from '../handschrift/seiten';
import { PAPIER, type Papierformat, type Seitenbild } from '../kern/seitenbild';
import type { Schriftart } from '../themen/darstellung';
import { TEXTE_PDF } from '../texte/pdf';
import { leererBericht } from './bericht';
import { pdfGestaltung, satzSeite } from './gestaltung';
import type { Metadaten, Vollseite } from './modell';
import type { Aufbereitung } from './aufbereiten';

/** Ein Blatt im Auftrag mit dem Titel, den der Alternativtext seiner Seiten nennt. */
export interface BlattImSatz {
  blatt: Blatt;
  titel: string;
}

export interface HandschriftEingabe {
  blaetter: readonly BlattImSatz[];
  meta: Metadaten;
  /** Format und Schrift aus den Einstellungen des Exports; Ränder, Schriftgröße und Seitenzahlen wirken hier nicht. */
  seitenbild: Seitenbild;
  schriftart: Schriftart;
  /**
   * Wie der Alternativtext die Seiten zählt: je Blatt ("Blatt, Seite 2 von 3") oder durchgehend über alle Blätter, wie
   * im Heft, dessen Seiten je eine Datei sind ("Heft, Seite 5 von 12").
   */
  zaehlung: 'je-blatt' | 'durchgehend';
}

/** Hundertstel Millimeter genügen; so bleibt das Dokument für denselben Stand gleich. */
function mm(wert: number): number {
  return Math.round(wert * 100) / 100;
}

/**
 * Maße einer PDF-Seite (Millimeter) für eine Blattseite von `breite` x `hoehe` Blattpixeln: ihr Verhältnis, so groß,
 * wie das Format hochkant (oder bei einer queren Seite quer) es erlaubt.
 */
export function seitenMasse(breite: number, hoehe: number, format: Papierformat): { breite: number; hoehe: number } {
  const p = PAPIER[format];
  const quer = breite > hoehe;
  const rahmenB = quer ? p.hoehe : p.breite;
  const rahmenH = quer ? p.breite : p.hoehe;
  const faktor = Math.min(rahmenB / breite, rahmenH / hoehe);
  return { breite: mm(breite * faktor), hoehe: mm(hoehe * faktor) };
}

/** Anzahl der PDF-Seiten: alle Seiten aller Blätter. */
export function seitenImSatz(blaetter: readonly Pick<BlattImSatz, 'blatt'>[]): number {
  return blaetter.reduce((summe, b) => summe + seitenZahl(b.blatt), 0);
}

export function handschriftAufbereiten(eingabe: HandschriftEingabe): Aufbereitung {
  if (!eingabe.blaetter.length) throw new Error('keine Blätter');
  const anhaenge = new Map<string, Uint8Array>();
  const bloecke: Vollseite[] = [];
  const kodierer = new TextEncoder();
  const alle = seitenImSatz(eingabe.blaetter);
  for (const { blatt, titel } of eingabe.blaetter) {
    const gesamt = seitenZahl(blatt);
    const masse = seitenMasse(blatt.breite, seitenHoehe(blatt), eingabe.seitenbild.format);
    for (let i = 0; i < gesamt; i++) {
      const alt = eingabe.zaehlung === 'durchgehend'
        ? TEXTE_PDF.satz.handschriftSeite(titel, bloecke.length + 1, alle)
        : TEXTE_PDF.satz.handschriftSeite(titel, i + 1, gesamt);
      const datei = `/handschrift/${bloecke.length + 1}.svg`;
      anhaenge.set(datei, kodierer.encode(seitenSatzBild(blatt, i, alt).svg));
      bloecke.push({ art: 'vollseite', datei, alt, ...masse });
    }
  }
  return {
    auftrag: {
      dokument: {
        fassung: 1,
        meta: eingabe.meta,
        seite: { ...satzSeite(eingabe.seitenbild), seitenzahlen: false },
        gestaltung: pdfGestaltung(eingabe.schriftart),
        texte: {
          seitenzahl: TEXTE_PDF.satz.seitenzahl,
          inhalt: TEXTE_PDF.satz.inhalt,
          glossar: TEXTE_PDF.satz.glossar,
          fundstellen: TEXTE_PDF.satz.fundstellen,
        },
        bloecke,
        ohneTitel: true,
        glossar: [],
      },
      anhaenge,
      schriften: [],
    },
    bericht: leererBericht(),
  };
}
