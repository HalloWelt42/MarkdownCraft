/**
 * Formeln als Sprachtext (Alternativtext im PDF): KaTeX schreibt die Formel als MathML, die
 * Sprachregeln (speech-rule-engine, Apache-2.0) lesen sie in der Sprache der Oberfläche. Beides wird erst beim ersten
 * Bedarf geladen (PDF-Export), die Sprachdateien kommen von der eigenen Auslieferung, nie aus dem Netz.
 *
 * Die Sprachregeln brauchen ein Fenster mit DOM (im Worker suchen sie Node-Module); darum läuft das im Hauptthread.
 */
import basisUrl from 'speech-rule-engine/lib/mathmaps/base.json?url';
import deutschUrl from 'speech-rule-engine/lib/mathmaps/de.json?url';
import englischUrl from 'speech-rule-engine/lib/mathmaps/en.json?url';
import { katexLaden } from './katex';
import { sprechweisenAnwenden } from './sprechweisen';
import { sprache } from '../../sprachen/sprachen';

/**
 * Sprachdateien der eigenen Auslieferung: Deutsch, dazu die Grundregeln und Englisch, auf das die Regeln für
 * Unbekanntes zurückfallen. Andere Sprachen lädt der Export nie.
 */
const SPRACHDATEIEN: Record<string, string> = { base: basisUrl, de: deutschUrl, en: englischUrl };

/** Regelwerk der Sprachausgabe: ClearSpeak liest knapper und natürlicher als MathSpeak. */
export const SPRACH_EINSTELLUNG = { locale: sprache(), domain: 'clearspeak', style: 'default', modality: 'speech' } as const;

type Sprachregeln = typeof import('speech-rule-engine/mjs/common/system.js');
type Lader = (sprache: string) => Promise<string>;

let bereit: Promise<Sprachregeln> | null = null;

async function eigeneDatei(sprache: string): Promise<string> {
  const adresse = SPRACHDATEIEN[sprache];
  if (!adresse) throw new Error(`Sprache ${sprache} wird nicht geladen`);
  const antwort = await fetch(adresse);
  if (!antwort.ok) throw new Error(`${antwort.status} ${adresse}`);
  return antwort.text();
}

/**
 * Lädt die Sprachregeln einmal; `lader` ersetzt im Test das Laden der Sprachdateien. Die Sprachregeln richten sich
 * schon beim Import ein und laden dabei Grundregeln von ihrer Vorgabeadresse (einem fremden Server). Ihr
 * vorgesehener Weg dagegen ist die globale Einstellung `SREfeature`, die jede Einrichtung übernimmt; sie steht darum
 * vor dem Import und bringt den eigenen Lader mit.
 */
export function sprachregelnLaden(lader: Lader = eigeneDatei): Promise<Sprachregeln> {
  bereit ??= (async () => {
    (globalThis as { SREfeature?: object }).SREfeature = { ...SPRACH_EINSTELLUNG, custom: lader };
    const regeln = await import('speech-rule-engine/mjs/common/system.js');
    await regeln.setupEngine({ ...SPRACH_EINSTELLUNG });
    await regeln.engineReady();
    return regeln;
  })();
  bereit.catch(() => {
    bereit = null;
  });
  return bereit;
}

/** MathML einer Formel, wie KaTeX sie schreibt; null, wenn KaTeX die Formel nicht lesen kann. */
export async function formelMathml(latex: string): Promise<string | null> {
  const katex = await katexLaden();
  try {
    const html = katex.renderToString(latex, { output: 'mathml', throwOnError: true, strict: false, displayMode: true });
    return /<math[\s\S]*<\/math>/.exec(html)?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * MathML von KaTeX so, wie die Sprachregeln es lesen: KaTeX schreibt aufrechte Zeichen als
 * `<mi mathvariant="normal">` (∞, Ω, ∅), die Sprachregeln sagen dann "normales unendlich"; aufrecht ist für die
 * Sprache ohne Bedeutung. Den Vektorpfeil schreibt KaTeX als kombinierendes Zeichen (U+20D7), das die Sprachregeln
 * nicht kennen; als Pfeil (U+2192) lesen sie "Pfeil nach rechts". Binomialkoeffizient und Überstrich bekommen die
 * eigenen Sprechweisen in der Sprache der Oberfläche (`sprechweisen.ts`).
 */
export function mathmlFuerSprache(mathml: string): string {
  const bereinigt = mathml.replace(/(<mi\b[^>]*?)\s+mathvariant="normal"/g, '$1').replace(/\u20d7/g, '\u2192');
  return sprechweisenAnwenden(bereinigt);
}

/** Sprachtext einer Formel; null, wenn KaTeX oder die Sprachregeln sie nicht lesen. */
export async function formelSprechen(latex: string, lader?: Lader): Promise<string | null> {
  if (!latex.trim()) return null;
  const mathml = await formelMathml(latex);
  if (!mathml) return null;
  const regeln = await sprachregelnLaden(lader);
  try {
    const text = regeln.toSpeech(mathmlFuerSprache(mathml)).replace(/\s+/g, ' ').trim();
    return text || null;
  } catch {
    return null;
  }
}
