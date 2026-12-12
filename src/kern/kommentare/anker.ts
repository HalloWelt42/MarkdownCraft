/**
 * Verankerung eines Kommentars im Lesetext einer Seite. Gespeichert sind der markierte Text, je bis zu
 * `ANKER_UMGEBUNG` Zeichen davor und danach und die Stelle beim Schreiben. Nach Änderungen findet MarkdownCraft die Stelle so
 * wieder:
 *
 * 1. Nach dem markierten Text: Von allen Fundstellen zählt die mit der meisten passenden Umgebung, bei Gleichstand die
 *    nächste zur alten Stelle. Ein kurzer Ausschnitt (unter `ANKER_SICHER` Zeichen) braucht dazu etwas passende
 *    Umgebung, sonst hinge der Kommentar an irgendeinem gleichen Wort.
 * 2. Nach der Umgebung, falls der markierte Text geändert wurde: MarkdownCraft sucht die Umgebung davor und danach (je
 *    mindestens `ANKER_SICHER` Zeichen oder Anfang bzw. Ende des Textes) und nimmt, was dazwischen steht, wenn es nicht
 *    viel länger geworden ist.
 *
 * Von beiden gewinnt die Stelle mit mehr passender Umgebung, bei Gleichstand die mit unverändertem Text. Gibt es keine,
 * gilt die Stelle als nicht mehr gefunden. Der Kommentar bleibt, nur ohne Stelle.
 */
import { ANKER_UMGEBUNG, type KommentarAnker } from './modell';

/** Mindestlänge eines Ausschnitts, der für sich allein eine Stelle sicher bestimmt. */
export const ANKER_SICHER = 8;

/** Höchstens so viele Fundstellen eines Ausschnitts wertet MarkdownCraft aus. */
const FUNDE_HOECHSTENS = 500;

export interface Bereich {
  von: number;
  bis: number;
}

/** Anker für den Bereich `von` bis `bis` im Lesetext. */
export function ankerAus(text: string, von: number, bis: number): KommentarAnker {
  return {
    zitat: text.slice(von, bis),
    vorher: text.slice(Math.max(0, von - ANKER_UMGEBUNG), von),
    nachher: text.slice(bis, bis + ANKER_UMGEBUNG),
    stelle: von,
  };
}

/** Bereich des Ankers im Lesetext oder null, wenn er sich nicht mehr finden lässt. */
export function ankerFinden(anker: KommentarAnker, text: string): Bereich | null {
  if (!anker.zitat) return null;
  const genau = nachZitat(anker, text);
  const umgebung = nachUmgebung(anker, text);
  if (!umgebung) return genau && { von: genau.von, bis: genau.bis };
  if (genau && genau.wert >= umgebungWert(anker, text, umgebung.von, umgebung.bis)) return { von: genau.von, bis: genau.bis };
  return umgebung;
}

/**
 * Muss der gespeicherte Anker neu geschrieben werden, damit er die Stelle auch künftig findet? Ja, wenn sich der markierte
 * Text geändert hat oder die Umgebung auf beiden Seiten zu mehr als der Hälfte. Kleine Änderungen daneben schreiben die
 * Datei nicht jedes Mal neu.
 */
export function ankerVeraltet(alt: KommentarAnker, neu: KommentarAnker): boolean {
  if (alt.zitat !== neu.zitat) return true;
  const vorherWeg = gemeinsamesEnde(alt.vorher, neu.vorher) * 2 < alt.vorher.length;
  const nachherWeg = gemeinsamerAnfang(alt.nachher, neu.nachher) * 2 < alt.nachher.length;
  return vorherWeg && nachherWeg;
}

// ---------- 1. Nach dem markierten Text ----------

function nachZitat(anker: KommentarAnker, text: string): (Bereich & { wert: number }) | null {
  const { zitat, stelle } = anker;
  const noetig = Math.min(Math.max(0, ANKER_SICHER - zitat.length), umgebungMoeglich(anker));
  let bester: { von: number; wert: number; abstand: number } | null = null;
  for (const von of fundstellen(text, zitat)) {
    const wert = umgebungWert(anker, text, von, von + zitat.length);
    if (wert < noetig) continue;
    const abstand = Math.abs(von - stelle);
    if (!bester || wert > bester.wert || (wert === bester.wert && abstand < bester.abstand)) bester = { von, wert, abstand };
  }
  return bester && { von: bester.von, bis: bester.von + zitat.length, wert: bester.wert };
}

/** Zeichen Umgebung, die überhaupt passen können; der Anfang oder das Ende des Textes zählt wie ein Zeichen. */
function umgebungMoeglich(anker: KommentarAnker): number {
  const anfang = anker.vorher.length < ANKER_UMGEBUNG ? 1 : 0;
  const ende = anker.nachher.length < ANKER_UMGEBUNG ? 1 : 0;
  return anker.vorher.length + anker.nachher.length + anfang + ende;
}

/** Wie viel der gespeicherten Umgebung um den Bereich herum passt. */
function umgebungWert(anker: KommentarAnker, text: string, von: number, bis: number): number {
  const davor = text.slice(Math.max(0, von - ANKER_UMGEBUNG), von);
  const danach = text.slice(bis, bis + ANKER_UMGEBUNG);
  let wert = gemeinsamesEnde(anker.vorher, davor) + gemeinsamerAnfang(anker.nachher, danach);
  if (anker.vorher.length < ANKER_UMGEBUNG && davor === anker.vorher && von === anker.vorher.length) wert += 1;
  if (anker.nachher.length < ANKER_UMGEBUNG && danach === anker.nachher && bis + anker.nachher.length === text.length) wert += 1;
  return wert;
}

// ---------- 2. Nach der Umgebung ----------

function nachUmgebung(anker: KommentarAnker, text: string): Bereich | null {
  const anfaenge = anfangsStellen(anker.vorher, text);
  const enden = endStellen(anker.nachher, text);
  if (!anfaenge.length || !enden.length) return null;
  const laengeHoechstens = Math.max(anker.zitat.length * 2, anker.zitat.length + 4 * ANKER_UMGEBUNG);
  let bester: (Bereich & { abstand: number }) | null = null;
  for (const von of anfaenge) {
    for (const bis of enden) {
      if (bis <= von || bis - von > laengeHoechstens) continue;
      const abstand = Math.abs(von - anker.stelle) + Math.abs(bis - von - anker.zitat.length);
      if (!bester || abstand < bester.abstand) bester = { von, bis, abstand };
    }
  }
  return bester && { von: bester.von, bis: bester.bis };
}

/** Mögliche Anfänge des Bereichs: hinter dem Ende der Umgebung davor. */
function anfangsStellen(vorher: string, text: string): number[] {
  const stellen: number[] = [];
  if (vorher.length < ANKER_UMGEBUNG && text.startsWith(vorher)) stellen.push(vorher.length);
  for (let laenge = vorher.length; laenge >= ANKER_SICHER; laenge -= 4) {
    const stueck = vorher.slice(vorher.length - laenge);
    const funde = fundstellen(text, stueck).map((s) => s + laenge);
    if (funde.length) return [...new Set([...stellen, ...funde])];
  }
  return stellen;
}

/** Mögliche Enden des Bereichs: vor dem Anfang der Umgebung danach. */
function endStellen(nachher: string, text: string): number[] {
  const stellen: number[] = [];
  if (nachher.length < ANKER_UMGEBUNG && text.endsWith(nachher)) stellen.push(text.length - nachher.length);
  for (let laenge = nachher.length; laenge >= ANKER_SICHER; laenge -= 4) {
    const funde = fundstellen(text, nachher.slice(0, laenge));
    if (funde.length) return [...new Set([...stellen, ...funde])];
  }
  return stellen;
}

// ---------- Hilfen ----------

function fundstellen(text: string, stueck: string): number[] {
  const stellen: number[] = [];
  if (!stueck) return stellen;
  for (let i = text.indexOf(stueck); i >= 0 && stellen.length < FUNDE_HOECHSTENS; i = text.indexOf(stueck, i + 1)) stellen.push(i);
  return stellen;
}

function gemeinsamesEnde(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

function gemeinsamerAnfang(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}
