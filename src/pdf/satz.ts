/**
 * Satzlauf mit Ersatzwegen, gleich für jeden Ort des Satzes: Ein Setzer (WebAssembly, App, Dienst) bekommt das
 * Satzpaket und liefert PDF oder Fehler. Lehnt der Satz eine Formel ab, wird sie Quelltext und der Satz läuft neu;
 * scheitert die barrierefreie Norm, entsteht das PDF mit Struktur ohne Norm. Jeder Ersatzweg steht im Bericht,
 * nie geht etwas still verloren (Prüfliste Nr. 30).
 */
import type { Abdeckung, Rollentexte } from './abdeckung';
import { fehlendeErsetzen, rollentexte } from './abdeckung';
import { leererBericht, melden } from './bericht';
import { abgebrochen, SatzFehler, type Norm, type PdfErgebnis, type PdfLauf } from './erzeuger';
import type { Block, Druckauftrag, Druckdokument, Formel, Inline } from './modell';
import { satzpaket, type Satzdateien } from './satzpaket';

/** Eine Meldung des Satzes; `pfad` ist die Datei, in der sie entstand (leer, wenn unbekannt). */
export interface Satzmeldung {
  pfad: string;
  meldung: string;
}

export interface Satzlauf {
  pdf: Uint8Array | null;
  fehler: Satzmeldung[];
}

/** Ein Ort, der setzt. */
export interface Setzer {
  setzen(dateien: Satzdateien, normen: readonly Norm[], lauf: PdfLauf): Promise<Satzlauf>;
  /** Prüft die Zeichen gegen die Schriften des Satzes (Prüfliste Nr. 31). */
  abdeckung(texte: Rollentexte, lauf: PdfLauf): Promise<Abdeckung>;
}

/**
 * Höchstens so viele Läufe: der erste, je einer nach jeder abgelehnten Formel (der Satz meldet nur die erste) und
 * je einer ohne eine gescheiterte Norm.
 */
function laeufeMax(formeln: number, normen: number): number {
  return formeln + normen + 1;
}

function formelnSammeln(dok: Druckdokument): Map<string, Formel> {
  const formeln = new Map<string, Formel>();
  const inline = (teile: Inline[]) => {
    for (const t of teile) {
      if (t.art === 'formel') formeln.set(t.datei, t);
      else if (t.art === 'link' || t.art === 'fussnote') inline(t.inhalt);
    }
  };
  const bloecke = (liste: Block[]) => {
    for (const b of liste) {
      if (b.art === 'formel') formeln.set(b.datei, b);
      else if (b.art === 'absatz' || b.art === 'ueberschrift') inline(b.inhalt);
      else if (b.art === 'aufklapper') {
        inline(b.titel);
        bloecke(b.inhalt);
      } else if (b.art === 'liste') b.punkte.forEach((p) => bloecke(p.inhalt));
      else if (b.art === 'zitat' || b.art === 'hinweis') bloecke(b.inhalt);
      else if (b.art === 'spalten') b.spalten.forEach(bloecke);
      else if (b.art === 'tabelle') b.zeilen.forEach((z) => z.forEach((zelle) => bloecke(zelle.inhalt)));
    }
  };
  bloecke(dok.bloecke);
  dok.glossar.forEach((g) => inline(g.beschreibung));
  formeln.delete('');
  return formeln;
}

/** Normnamen, wie der Satz sie in seinen Meldungen schreibt. */
const NORM_IN_MELDUNG: Record<Norm, RegExp> = { 'ua-1': /PDF\/UA-1/i, 'a-2a': /PDF\/A-2a?/i };

/** Normen, an denen eine Meldung scheitert; leer, wenn sie keine Norm betrifft. */
export function normenDerMeldung(meldung: string, aktiv: readonly Norm[]): Norm[] {
  if (!/PDF\/(UA|A)-/i.test(meldung)) return [];
  const genannt = aktiv.filter((n) => NORM_IN_MELDUNG[n].test(meldung));
  return genannt.length ? genannt : [...aktiv];
}

/**
 * Setzt den Auftrag mit allen Ersatzwegen; wirft `SatzFehler`, wenn kein PDF entsteht. Scheitert eine Norm, entsteht
 * das PDF ohne sie (mit Struktur), die anderen Normen bleiben.
 */
export async function setzenMitErsatz(auftrag: Druckauftrag, setzer: Setzer, normen: readonly Norm[], lauf: PdfLauf): Promise<PdfErgebnis> {
  const bericht = leererBericht();
  const dokument: Druckdokument = structuredClone(auftrag.dokument);
  const formeln = formelnSammeln(dokument);
  let aktiveNormen = [...normen];

  const abdeckung = await setzer.abdeckung(rollentexte(dokument), lauf);
  abdeckung.ersatz.forEach((z) => melden(bericht, 'zeichen-ersatz', `${z} (U+${(z.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')})`));
  abdeckung.fehlt.forEach((z) => melden(bericht, 'zeichen-fehlt', `${z} (U+${(z.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')})`));
  fehlendeErsetzen(dokument, abdeckung.fehlt);

  for (let runde = 0; runde < laeufeMax(formeln.size, normen.length); runde++) {
    if (lauf.signal.aborted) throw abgebrochen();
    const ergebnis = await setzer.setzen(satzpaket(dokument, auftrag.anhaenge), aktiveNormen, lauf);
    if (ergebnis.pdf) return { pdf: ergebnis.pdf, normen: aktiveNormen, bericht };
    const abgelehnt = ergebnis.fehler.map((f) => formeln.get(f.pfad)).filter((f): f is Formel => !!f && !f.ersatz);
    if (abgelehnt.length) {
      for (const formel of new Set(abgelehnt)) {
        formel.ersatz = true;
        melden(bericht, 'formel-ersatz', formel.latex);
      }
      continue;
    }
    const normFehler = ergebnis.fehler.map((f) => ({ f, normen: normenDerMeldung(f.meldung, aktiveNormen) })).find((n) => n.normen.length);
    if (normFehler) {
      melden(bericht, 'norm', normFehler.f.meldung);
      aktiveNormen = aktiveNormen.filter((n) => !normFehler.normen.includes(n));
      continue;
    }
    throw new SatzFehler(ergebnis.fehler.map((f) => (f.pfad ? `${f.pfad}: ${f.meldung}` : f.meldung)));
  }
  throw new SatzFehler([]);
}
