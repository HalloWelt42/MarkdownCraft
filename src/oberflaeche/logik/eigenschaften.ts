/**
 * Logik der Karte "Eigenschaften" ohne Oberfläche: welche Felder die Karte zeigt, wie Werte aussehen und wie
 * aus Eingaben Werte werden. Lesen und Schreiben des Vorspanns steht in `markdown/eigenschaften.ts`.
 */
import { T } from '../../texte/huelle';
import {
  datumGueltig, eigenschaftenLesen, linkGueltig, schluesselPruefen, SEITENFELDER, zahlAusEingabe,
  type EigenschaftWert, type Eigenschaften, type FeldSperre, type SchluesselFehler, type Wert, type WertArt,
} from '../../markdown/eigenschaften';
import type { SymbolSperre } from '../../kern/seitensymbol';
import { sprache } from '../../sprachen/sprachen';

/** Arten in der Reihenfolge der Wahl beim Hinzufügen. */
export const ARTEN: readonly WertArt[] = ['text', 'zahl', 'janein', 'datum', 'liste', 'link'];

/** Symbol (Font Awesome) je Art, Rohwerte mit dem Zeichen für Quelltext. */
export const ART_SYMBOL: Readonly<Record<EigenschaftWert['art'], string>> = {
  text: 'fa-solid fa-align-left',
  zahl: 'fa-solid fa-1',
  janein: 'fa-regular fa-square-check',
  datum: 'fa-regular fa-calendar',
  liste: 'fa-solid fa-list-ul',
  link: 'fa-solid fa-link',
  roh: 'fa-solid fa-code',
};

export function istSeitenfeld(name: string): boolean {
  return (SEITENFELDER as readonly string[]).includes(name);
}

/**
 * Eigenschaften für die Karte: alle Felder außer Titel, Symbol und Schlagwörter, die ihre eigene Bedienung haben.
 * `alle` nennt jeden Schlüssel des Vorspanns (ein neues Feld darf keinen davon haben).
 */
export function kartenEigenschaften(text: string): Eigenschaften & { alle: string[] } {
  const lesung = eigenschaftenLesen(text);
  if (!lesung.gueltig) return { ...lesung, alle: [] };
  return { gueltig: true, liste: lesung.liste.filter((e) => !istSeitenfeld(e.schluessel)), alle: lesung.liste.map((e) => e.schluessel) };
}

/** Heutiges Datum als `JJJJ-MM-TT` in der Zeit des Geräts (Vorschlag für ein neues Datum). */
export function datumHeute(jetzt = new Date()): string {
  const zwei = (n: number) => String(n).padStart(2, '0');
  return `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
}

/** Datum `JJJJ-MM-TT` wie überall in der App (04.12.2026). */
export function datumAnzeigen(iso: string): string {
  const [jahr, monat, tag] = iso.split('-').map(Number);
  return new Date(jahr, monat - 1, tag).toLocaleDateString(sprache(), { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Link ohne `https://` bzw. `mailto:` und ohne Schrägstrich am Ende, so liest er sich ruhiger. */
export function linkAnzeigen(adresse: string): string {
  return adresse.replace(/^(?:https?:\/\/|mailto:)/i, '').replace(/\/$/, '') || adresse;
}

/** Eine eingegebene Adresse als Link: wie sie ist, ein Name wie "beispiel.de/seite" mit `https://` davor; sonst null. */
export function linkAusEingabe(eingabe: string): string | null {
  const adresse = eingabe.trim();
  if (linkGueltig(adresse)) return adresse;
  return /^[\p{L}\d-]+(?:\.[\p{L}\d-]+)+(?:[/?#]\S*)?$/u.test(adresse) ? `https://${adresse}` : null;
}

/**
 * Eine Eingabe als eine Zeile: Zeilenumbrüche (auch U+0085, U+2028 und U+2029) und andere Steuerzeichen, etwa aus der
 * Ablage, werden zu einem Leerzeichen. Ein Wert der Karte steht im Vorspann immer auf einer Zeile.
 */
export function einzeilig(eingabe: string): string {
  return eingabe.replace(/[ \t]*[\u0000-\u001f\u007f-\u009f\u2028\u2029]+[ \t]*/g, ' ').trim();
}

/** Einträge einer Liste aus einer Eingabe mit Kommas. */
export function listeAusEingabe(eingabe: string): string[] {
  return einzeilig(eingabe).split(',').map((e) => e.trim()).filter(Boolean);
}

/** Was an einer Eingabe nicht stimmt. */
export type EingabeFehler = SchluesselFehler | 'seitenfeld' | 'ohneWert' | 'zahl' | 'datum' | 'link';

/** Eingabe für einen Wert, wie sie in den Feldern der Karte steht. */
export interface WertEingabe {
  art: WertArt;
  /** Text, Zahl, Datum (`JJJJ-MM-TT`), Link oder Einträge mit Kommas. */
  text: string;
  /** Ja/Nein. */
  an: boolean;
}

/** Wert aus einer Eingabe, sonst was daran nicht stimmt. */
export function wertAusEingabe(eingabe: WertEingabe): Wert | { fehler: EingabeFehler } {
  if ((eingabe.art === 'zahl' || eingabe.art === 'link') && einzeilig(eingabe.text) === '') return { fehler: 'ohneWert' };
  switch (eingabe.art) {
    case 'zahl': {
      const zahl = zahlAusEingabe(eingabe.text);
      return zahl === null ? { fehler: 'zahl' } : { art: 'zahl', text: zahl };
    }
    case 'datum':
      return datumGueltig(eingabe.text) ? { art: 'datum', text: eingabe.text } : { fehler: 'datum' };
    case 'link': {
      const link = linkAusEingabe(einzeilig(eingabe.text));
      return link === null ? { fehler: 'link' } : { art: 'link', text: link };
    }
    case 'janein':
      return { art: 'janein', an: eingabe.an };
    case 'liste':
      return { art: 'liste', eintraege: listeAusEingabe(eingabe.text) };
    default:
      return { art: 'text', text: einzeilig(eingabe.text) };
  }
}

/** Das Formular "Eigenschaft hinzufügen", solange es offen ist: Name und Eingabe für den Wert. */
export interface NeuStand extends WertEingabe {
  name: string;
}

export function neuerStand(): NeuStand {
  return { name: '', art: 'text', text: '', an: false };
}

/**
 * Hat das Formular etwas, das verloren ginge? Ein Name oder ein getippter Wert; die gewählte Art, das Datum
 * von heute und Ja/Nein allein sind noch nichts.
 */
export function neuAngefangen(stand: NeuStand): boolean {
  return stand.name.trim() !== '' || (stand.art !== 'datum' && stand.art !== 'janein' && stand.text.trim() !== '');
}

/** Liest ein gemerktes Formular; Unbrauchbares gilt als nichts. */
export function neuStandLesen(text: string): NeuStand | null {
  let roh: unknown;
  try {
    roh = JSON.parse(text);
  } catch {
    return null;
  }
  if (!roh || typeof roh !== 'object') return null;
  const { name, art, text: wert, an } = roh as Record<string, unknown>;
  if (typeof name !== 'string' || typeof wert !== 'string' || !ARTEN.includes(art as WertArt)) return null;
  return { name, art: art as WertArt, text: wert, an: an === true };
}

/** Was gegen den Namen einer neuen Eigenschaft spricht, sonst null. */
export function nameFehler(name: string, vorhanden: readonly string[]): EingabeFehler | null {
  if (istSeitenfeld(name.trim())) return 'seitenfeld';
  return schluesselPruefen(name.trim(), vorhanden);
}

/** Meldung zu einem Vorspann, der kein gültiges YAML ist: was fehlt und in welcher Zeile. */
export function yamlFehlerText(lesung: Extract<Eigenschaften, { gueltig: false }>): string {
  const texte = T.eigenschaften.fehler;
  const fehler = lesung.fehler;
  return fehler === 'doppelt' ? texte.doppelt(lesung.zeile, lesung.schluessel ?? '') : texte[fehler](lesung.zeile);
}

/**
 * Meldung, wenn sich das Symbol nicht setzen lässt: der Grund und wo es geht. Ein neuer Versuch ändert
 * daran nichts, deshalb bietet sie keinen an.
 */
export function symbolSperreText(sperre: SymbolSperre): string {
  const texte = T.fehler.vorspann;
  if (sperre.grund === 'yaml') return `${texte.symbolYaml} ${yamlFehlerText(sperre.lesung)} ${texte.imQuelltext}`;
  if (sperre.grund === 'quelltext') return texte.symbolQuelltext(T.eigenschaften.roh[sperre.roh]);
  return texte.symbolDatei;
}

/** Meldung nach dem Umbenennen, wenn der alte Titel im Vorspann stehen bleibt. */
export function titelSperreText(sperre: FeldSperre, titel: string): string {
  const texte = T.fehler.vorspann;
  if (sperre.grund === 'yaml') return `${texte.titelYaml(titel)} ${yamlFehlerText(sperre.lesung)} ${texte.imQuelltext}`;
  return texte.titelQuelltext(titel, T.eigenschaften.roh[sperre.roh]);
}

/** Meldung zu einer Eingabe, die so nicht geht. */
export function eingabeFehlerText(fehler: EingabeFehler, eingabe: string): string {
  const texte = T.eigenschaften.eingabe;
  if (fehler === 'zahl') return texte.zahl(eingabe.trim());
  if (fehler === 'link') return texte.link(eingabe.trim());
  return texte[fehler];
}
