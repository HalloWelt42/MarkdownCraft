/**
 * Vorlage: eine fertige Teilfigur für jedes Bild des Bereichs. Ein ZIP mit `vorlage.json`, einer kleinen
 * Ansicht und den Dateien, die sie braucht. Konstruiertes bleibt in Formen, Gemaltes ist ein Bild.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { istBeilage, objekteLesen, objekteSchreiben, type Objekt } from '../konstruktion/modell';
import { schriftdateienLesen, type Schriftdatei } from '../modell';

export const VORLAGEN_ORDNER = '.klartext/malerei/vorlagen';
export const VORLAGE_ENDUNG = '.vorlage';
/** Seite der kleinen Ansicht in Pixeln. */
export const VORLAGE_ANSICHT = 160;
const ANGABEN = 'vorlage.json';
const ANSICHT = 'klein.png';
const BILD = 'bild.png';

export interface Vorlage {
  name: string;
  objekte: Objekt[];
  schriften: Schriftdatei[];
  /** Eingesetzte Bilder und Schriften nach Dateinamen. */
  beigaben: Map<string, Uint8Array>;
  /** Gemaltes als PNG; dann gibt es keine Objekte. */
  bild?: Uint8Array;
  klein: Uint8Array;
  /** Entfernt, aber noch da: Unter `.klartext` gibt es keinen Papierkorb, und gelöscht wird nie endgültig. */
  entfernt?: boolean;
}

export function vorlagePacken(v: Vorlage): Uint8Array {
  // PNG und Schriften sind schon gepackt.
  const roh = (d: Uint8Array): [Uint8Array, { level: 0 }] => [d, { level: 0 }];
  const zip: Zippable = { [ANGABEN]: strToU8(JSON.stringify({ fassung: 1, name: v.name, objekte: objekteSchreiben(v.objekte), schriften: v.schriften, ...(v.entfernt ? { entfernt: true } : {}) })), [ANSICHT]: roh(v.klein) };
  if (v.bild) zip[BILD] = roh(v.bild);
  for (const [name, daten] of v.beigaben) zip[name] = roh(daten);
  return zipSync(zip);
}

/** Null, wenn die Datei keine Vorlage ist oder nichts Brauchbares enthält. */
export function vorlageLesen(daten: Uint8Array): Vorlage | null {
  try {
    const zip = unzipSync(daten);
    const o = JSON.parse(strFromU8(zip[ANGABEN])) as Record<string, unknown>;
    const objekte = objekteLesen(o.objekte);
    const bild = zip[BILD];
    if (!objekte.length && !bild) return null;
    return {
      name: typeof o.name === 'string' ? o.name.slice(0, 60) : '',
      objekte, schriften: schriftdateienLesen(o.schriften),
      beigaben: new Map(Object.entries(zip).filter(([n]) => istBeilage(n))),
      ...(bild ? { bild } : {}),
      ...(o.entfernt === true ? { entfernt: true } : {}),
      klein: zip[ANSICHT] ?? new Uint8Array(),
    };
  } catch {
    return null;
  }
}
