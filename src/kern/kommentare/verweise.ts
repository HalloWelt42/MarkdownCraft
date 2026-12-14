/**
 * Verweise im Text eines Kommentars: Adressen (https und http), Wiki-Links `[[Seite#Anker]]` und
 * Kartenkennungen der Pinnwand wie `TRI-4`. Der Kommentar bleibt reiner Text, die Ansicht macht aus den Teilen Links.
 *
 * Kartenkennungen erkennt MarkdownCraft nur, wenn die Pinnwand angebunden ist (ihre Adresse kommt aus der Anbindung
 * "pinnwand"), und nur als eigenes Wort aus 2 bis 8 Großbuchstaben, Bindestrich und Nummer. Eine Kennung mitten in
 * einem längeren Wort (`ISO-8859-1`) oder einer Adresse zählt nicht.
 */
import { findeWikiLink } from '../../markdown/dialekt';

export type KommentarTeil =
  | { art: 'text'; text: string }
  | { art: 'adresse'; text: string; adresse: string }
  | { art: 'wiki'; text: string; ziel: string }
  | { art: 'karte'; text: string; adresse: string };

/** Zeichen, die am Ende einer Adresse meist zum Satz gehören, nicht zur Adresse. */
const SATZENDE = /[.,;:!?'"]+$/;

const MUSTER = /(\[\[([^\[\]\n]+)\]\])|(https?:\/\/[^\s<>"]+)|(?<![\p{L}\p{N}_-])([A-Z]{2,8})-([1-9]\d{0,5})(?![\p{L}\p{N}_]|-\d)/gu;

/** Schneidet Satzzeichen und überzählige schließende Klammern vom Ende einer Adresse. */
function adresseKuerzen(roh: string): string {
  let a = roh.replace(SATZENDE, '');
  while (a.endsWith(')') && (a.match(/\(/g)?.length ?? 0) < (a.match(/\)/g)?.length ?? 0)) a = a.slice(0, -1).replace(SATZENDE, '');
  return a;
}

/** Adresse einer Karte in der Pinnwand: `<pinnwand>/board/<kürzel klein>/<nummer>`. */
export function kartenAdresse(pinnwand: string, kuerzel: string, nummer: string): string {
  return `${pinnwand.replace(/\/+$/, '')}/board/${kuerzel.toLowerCase()}/${nummer}`;
}

/** Zerlegt einen Kommentartext; ohne `pinnwand` bleiben Kartenkennungen Text. */
export function kommentarTeile(text: string, pinnwand?: string): KommentarTeil[] {
  const teile: KommentarTeil[] = [];
  let rest = 0;
  const textBis = (ende: number) => {
    if (ende > rest) {
      const letzter = teile.at(-1);
      if (letzter?.art === 'text') letzter.text += text.slice(rest, ende);
      else teile.push({ art: 'text', text: text.slice(rest, ende) });
    }
  };
  for (const m of text.matchAll(MUSTER)) {
    const start = m.index;
    let teil: KommentarTeil | null = null;
    let laenge = m[0].length;
    if (m[1]) {
      // Ziel und Text wie im Dokument: `[[Ziel|Text]]`, Maskierung eingeschlossen.
      const w = findeWikiLink(m[0]);
      if (w && w.raw === m[0]) teil = { art: 'wiki', text: w.text, ziel: w.ziel };
    } else if (m[3]) {
      const adresse = adresseKuerzen(m[3]);
      laenge = adresse.length;
      if (/^https?:\/\/[^/]/.test(adresse)) teil = { art: 'adresse', text: adresse, adresse };
    } else if (pinnwand) {
      teil = { art: 'karte', text: m[0], adresse: kartenAdresse(pinnwand, m[4], m[5]) };
    }
    if (!teil) continue;
    textBis(start);
    teile.push(teil);
    rest = start + laenge;
  }
  textBis(text.length);
  return teile;
}
