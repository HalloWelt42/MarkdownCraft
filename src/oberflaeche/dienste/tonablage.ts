/**
 * Aufgehobener Ton beim Vorlesen: Was die Vertonung zu einem Abschnitt gesprochen hat, bleibt im Gerät, wenn
 * "Aufnahme behalten" an ist (Taste in der Vorleseleiste). Liest MarkdownCraft denselben Abschnitt mit derselben Stimme,
 * demselben Tempo und derselben Sprache noch einmal, spielt die Aufnahme sofort, ohne die Vertonung zu fragen.
 *
 * Gespeichert wird je Abschnitt (wie er an die Vertonung geht), unter einer Prüfsumme aus Stimme, Tempo, Sprache und
 * Text: Ändert sich ein Wort, passt der Schlüssel nicht mehr, und der Abschnitt wird neu gesprochen. Zwei Speicher: der
 * Ton selbst und ein kleiner Kopf je Eintrag (Größe, Prüfsumme nur des Textes), damit die Leiste die Aufnahme eines
 * Textes zählen und löschen kann, in jeder Stimme und jedem Tempo, ohne Ton zu lesen. Nichts verschwindet von selbst.
 */
import { Datenbank } from '../../ablage/idb';

const TON = 'ton';
const KOPF = 'kopf';

/** Ein gesprochener Satz: Lage im Abschnitt (Zeichen) und sein Ton. */
export interface SatzTon {
  von: number;
  bis: number;
  ton: Blob;
}

interface Kopf {
  schluessel: string;
  /** Prüfsumme nur des Textes: dieselbe für jede Stimme und jedes Tempo. */
  text: string;
  bytes: number;
  saetze: number;
  zeit: number;
}

/** Umfang einer Aufnahme auf diesem Gerät. */
export interface TonStand {
  abschnitte: number;
  bytes: number;
}

/** Was einen Abschnitt eindeutig macht. */
export interface TonAuftrag {
  text: string;
  stimme: string;
  tempo: number;
  sprache?: string;
}

const db = new Datenbank('markdowncraft-vorlesen', () => indexedDB, [TON, KOPF], 1);

async function summe(wert: unknown): Promise<string> {
  const roh = new TextEncoder().encode(JSON.stringify(wert));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', roh)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Schlüssel eines Abschnitts: SHA-256 über Stimme, Tempo, Sprache und Text. */
export const tonSchluessel = (a: TonAuftrag) => summe([a.stimme, a.tempo, a.sprache ?? '', a.text]);

/** Ist der Speicher im Gerät da (privates Fenster, alte Browser)? Ohne ihn wird einfach nichts aufgehoben. */
function moeglich(): boolean {
  return typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;
}

/** Die Köpfe der Aufnahmen zu diesen Abschnitten, in jeder Stimme und jedem Tempo. */
async function koepfeFuer(texte: Iterable<string>): Promise<Kopf[]> {
  const gesucht = new Set(await Promise.all([...new Set(texte)].map((t) => summe(t))));
  return (await db.alle<Kopf>(KOPF)).filter((k) => gesucht.has(k.text));
}

export const tonablage = {
  /** Die Sätze eines Abschnitts, wenn er ganz aufgehoben ist; sonst null. */
  async holen(a: TonAuftrag): Promise<SatzTon[] | null> {
    if (!moeglich()) return null;
    try {
      return (await db.lesen<SatzTon[]>(TON, await tonSchluessel(a))) ?? null;
    } catch {
      return null;
    }
  },

  /** Ist der Abschnitt ganz aufgehoben? Liest nur den Kopf, nicht den Ton. */
  async hat(a: TonAuftrag): Promise<boolean> {
    if (!moeglich()) return false;
    try {
      return !!(await db.lesen<Kopf>(KOPF, await tonSchluessel(a)));
    } catch {
      return false;
    }
  },

  /** Hebt einen ganz gesprochenen Abschnitt auf. Scheitert das (Speicher voll), bleibt nur dieser Abschnitt ungespeichert. */
  async ablegen(a: TonAuftrag, saetze: SatzTon[]): Promise<void> {
    if (!moeglich() || !saetze.length) return;
    try {
      const schluessel = await tonSchluessel(a);
      const kopf: Kopf = { schluessel, text: await summe(a.text), bytes: saetze.reduce((n, s) => n + s.ton.size, 0), saetze: saetze.length, zeit: Date.now() };
      await db.schreiben(TON, schluessel, saetze);
      await db.schreiben(KOPF, schluessel, kopf);
    } catch {
      /* ohne Ablage liest MarkdownCraft wie bisher */
    }
  },

  /** Umfang der Aufnahme dieser Abschnitte (alle Stimmen und Tempi). */
  async stand(texte: Iterable<string>): Promise<TonStand> {
    if (!moeglich()) return { abschnitte: 0, bytes: 0 };
    const koepfe = await koepfeFuer(texte);
    return { abschnitte: koepfe.length, bytes: koepfe.reduce((n, k) => n + k.bytes, 0) };
  },

  /** Löscht die Aufnahme dieser Abschnitte (alle Stimmen und Tempi). Der Text selbst bleibt, wie er ist. */
  async entfernen(texte: Iterable<string>): Promise<void> {
    if (!moeglich()) return;
    for (const k of await koepfeFuer(texte)) {
      await db.entfernen(TON, k.schluessel);
      await db.entfernen(KOPF, k.schluessel);
    }
  },
};
