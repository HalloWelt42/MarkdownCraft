/**
 * Das Malbuch aus Seiten der Hilfe, unter der Landeseite `malbuch`. Es ist ein eigener Bereich mit eigener
 * Adresse, Gliederung und Suche; die Hilfe selbst führt es nicht auf. Bis `malbuchInhalt()` da ist, trägt
 * jedes Kapitel nur Titel und Überschriften (`ausstehend`); danach baut dieselbe Logik wie für jede Hilfe-Seite den Text.
 */
import { MALBUCH, MALBUCH_KAPITEL, malbuchInhalt, type MalbuchInhalt, type MalbuchKapitel } from '../../inhalte/malbuch/index';
import { AnkerVergabe } from '../../markdown/anker';
import { MALBUCH_BILDER, type BildListe } from './bilder';
import { hilfeSeiteBauen, type HilfeSeite } from './logik';

/** Pixel je CSS-Pixel bei der Aufnahme (tools/malbuch/lib/buehne.mjs). */
const DICHTE = 2;

function alsSeite(k: MalbuchKapitel, platz: number, inhalt: MalbuchInhalt | null): HilfeSeite {
  const datei = `${MALBUCH}-${k.datei}`;
  const lage = { datei, titel: k.titel, icon: k.icon, reihenfolge: platz, kapitel: MALBUCH, teil: k.teil };
  const text = inhalt?.texte[k.datei];
  if (text) return { ...hilfeSeiteBauen({ datei, text }), ...lage };
  const vergabe = new AnkerVergabe();
  const abschnitte = k.abschnitte.map(([ebene, titel]) => ({ titel, ebene, anker: vergabe.anker(titel), text: '', deckt: [] }));
  return { ...lage, inhalt: '', abschnitte, beispiele: [], ausstehend: true };
}

/** Die Kapitel in der Reihenfolge des Buchs, mit Text, sobald `inhalt` da ist. */
export const malbuchSeiten = (inhalt: MalbuchInhalt | null): HilfeSeite[] => MALBUCH_KAPITEL.map((k, i) => alsSeite(k, i, inhalt));

/** Inhaltsverzeichnis für die Landeseite: je Teil die Kapitel mit ihrem Untertitel. */
export function malbuchVerzeichnis(kapitel: readonly MalbuchKapitel[] = MALBUCH_KAPITEL): string {
  const teile = new Map<string, string[]>();
  for (const k of kapitel) {
    const zeile = `- [${k.titel}](/~hilfe/${MALBUCH}-${k.datei}) - ${k.untertitel}`;
    teile.set(k.teil, [...(teile.get(k.teil) ?? []), zeile]);
  }
  return [...teile].map(([teil, zeilen]) => `## ${teil}\n\n${zeilen.join('\n')}\n`).join('\n');
}

export const istMalbuch = (datei: string): boolean => datei.startsWith(`${MALBUCH}-`);
/** Gehört die Seite zum Bereich Malbuch, als Kapitel oder als seine erste Seite? */
export const imMalbuch = (datei: string): boolean => datei === MALBUCH || istMalbuch(datei);
export const malbuchBildOrdner = (): string => `${import.meta.env.BASE_URL}${MALBUCH_BILDER}`;

/** Bilder der Kapitel; es gibt je Bild nur eine helle Aufnahme, sie gilt in jedem Farbschema. */
export async function malbuchBilder(): Promise<BildListe> {
  const { bilder } = await malbuchInhalt();
  return new Map(Object.entries(bilder).map(([kennung, [breite, hoehe]]) => {
    const datei = { datei: `${kennung}.webp`, breite, hoehe };
    return [kennung, { kennung, dichte: DICHTE, hell: datei, dunkel: datei }];
  }));
}
