/// <reference lib="webworker" />
/**
 * Satz-Worker (typst-wasm): setzt das Satzpaket mit dem Satzkern als WebAssembly, abseits der Oberfläche. Er wird
 * erst beim Export gestartet und danach beendet (sein Speicher kann nur wachsen, Recherche 13, 5.7). Schriften und
 * Satzkern kommen von der eigenen Auslieferung; die Vorgaben des Kerns, die aus dem Netz laden würden, sind aus.
 */
import { createTypstCompiler, type TypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import type { BeforeBuildFn } from '@myriaddreamin/typst.ts/options.init';
import satzkern from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import { abdeckungPruefen, zeichentabelle, type Zeichentabelle } from '../abdeckung';
import type { Norm } from '../erzeuger';
import type { Satzmeldung } from '../satz';
import { HAUPTDATEI } from '../satzpaket';
import type { AnWorker, SchriftAdressen, VomWorker } from './typst-wasm-protokoll';

const umgebung = self as unknown as DedicatedWorkerGlobalScope;

/** Ausgabeformat PDF des Kerns (`CompileFormatEnum.pdf`). */
const FORMAT_PDF = 1;

function senden(nachricht: VomWorker, uebertragen: Transferable[] = []): void {
  umgebung.postMessage(nachricht, uebertragen);
}

const geladen = new Map<string, Promise<Uint8Array>>();

function schriftLaden(adresse: string): Promise<Uint8Array> {
  let daten = geladen.get(adresse);
  if (!daten) {
    daten = fetch(adresse).then(async (antwort) => {
      if (!antwort.ok) throw new Error(`${antwort.status} ${adresse}`);
      return new Uint8Array(await antwort.arrayBuffer());
    });
    geladen.set(adresse, daten);
  }
  return daten;
}

function alleAdressen(s: SchriftAdressen): string[] {
  return [...new Set([...s.text, ...s.code, ...s.ersatz])];
}

/**
 * Lädt die eigenen Schriften in den Satz. Gekennzeichnet wie der Schriftlader des Kerns, damit er keine
 * Vorgabeschriften aus dem Netz nachlädt; ohne dessen Umweg über `new Function` (Inhaltsrichtlinie der App).
 */
function schriftLader(schriften: Uint8Array[]): BeforeBuildFn {
  const lader = async (_stufe: unknown, kontext: { builder: { add_raw_font(daten: Uint8Array): Promise<void> } }) => {
    for (const daten of schriften) await kontext.builder.add_raw_font(daten);
  };
  return Object.assign(lader, { _kind: 'fontLoader', _preloadRemoteFontOptions: { assets: false } }) as unknown as BeforeBuildFn;
}

function normenEinstellen(normen: Norm[]): BeforeBuildFn {
  const einstellen = async (_stufe: unknown, kontext: { builder: { set_pdf_opts(optionen: object): void } }) => {
    // Struktur (Tags) immer; der Kern nimmt im Browser höchstens eine Norm.
    kontext.builder.set_pdf_opts(normen.length ? { pdf_standard: normen[0], pdf_tags: true } : { pdf_tags: true });
  };
  return einstellen as unknown as BeforeBuildFn;
}

/**
 * Je Normenwahl ein Satzkern; Schriften und WebAssembly-Modul teilen sie sich. Der Worker lebt nur für einen Export,
 * die Schriften aus Grafiken sind darin dieselben.
 */
const kerne = new Map<string, Promise<TypstCompiler>>();

async function kernFuer(normen: Norm[], schriften: SchriftAdressen, zusatz: Uint8Array[]): Promise<TypstCompiler> {
  const schluessel = normen.join(',');
  let kern = kerne.get(schluessel);
  if (!kern) {
    kern = (async () => {
      const daten = [...(await Promise.all(alleAdressen(schriften).map(schriftLaden))), ...zusatz];
      const neu = createTypstCompiler();
      await neu.init({ getModule: () => satzkern, beforeBuild: [schriftLader(daten), normenEinstellen(normen)] });
      return neu;
    })();
    kerne.set(schluessel, kern);
    kern.catch(() => kerne.delete(schluessel));
  }
  return kern;
}

async function tabelleVon(adresse: string | undefined): Promise<Zeichentabelle> {
  const tabelle = adresse ? zeichentabelle(await schriftLaden(adresse)) : null;
  return tabelle ?? (() => false);
}

/** Meldung aus einer Ausnahme des Kerns (`[SourceDiagnostic { ..., message: "...", ... }]`) oder der Text selbst. */
function meldungAus(fehler: unknown): string {
  const text = fehler instanceof Error ? fehler.message : String(fehler);
  const treffer = [...text.matchAll(/message: "((?:[^"\\]|\\.)*)"/g)].map((t) => t[1].replace(/\\"/g, '"'));
  return treffer.length ? treffer.join('; ') : text;
}

interface Diagnose {
  path?: string;
  severity?: string;
  message?: string;
}

async function setzen(auftrag: Extract<AnWorker, { art: 'setzen' }>): Promise<void> {
  const { nummer } = auftrag;
  let kern: TypstCompiler;
  try {
    senden({ art: 'schritt', nummer, schritt: 'laden' });
    kern = await kernFuer(auftrag.normen, auftrag.schriften, auftrag.zusatz);
  } catch (fehler) {
    senden({ art: 'ladefehler', nummer, meldung: meldungAus(fehler) });
    return;
  }
  senden({ art: 'schritt', nummer, schritt: 'setzen' });
  try {
    kern.resetShadow();
    for (const [pfad, inhalt] of auftrag.dateien) {
      if (pfad === HAUPTDATEI && typeof inhalt === 'string') kern.addSource(pfad, inhalt);
      else kern.mapShadow(pfad, typeof inhalt === 'string' ? new TextEncoder().encode(inhalt) : inhalt);
    }
    const ergebnis = await kern.compile({ mainFilePath: HAUPTDATEI, format: FORMAT_PDF, diagnostics: 'full' });
    await kern.evictCache(10);
    const fehler: Satzmeldung[] = ((ergebnis.diagnostics ?? []) as Diagnose[])
      .filter((d) => d.severity?.toLowerCase() === 'error')
      .map((d) => ({ pfad: d.path ?? '', meldung: d.message ?? '' }));
    const pdf = (ergebnis.result as Uint8Array | undefined) ?? null;
    senden({ art: 'gesetzt', nummer, pdf, fehler }, pdf ? [pdf.buffer] : []);
  } catch (fehler) {
    senden({ art: 'gesetzt', nummer, pdf: null, fehler: [{ pfad: '', meldung: meldungAus(fehler) }] });
  }
}

async function abdeckung(auftrag: Extract<AnWorker, { art: 'abdeckung' }>): Promise<void> {
  const { nummer, schriften } = auftrag;
  try {
    const [text, code, ersatz] = await Promise.all([tabelleVon(schriften.text[0]), tabelleVon(schriften.code[0]), tabelleVon(schriften.ersatz[0])]);
    senden({ art: 'abdeckung', nummer, abdeckung: abdeckungPruefen(auftrag.texte, { text, code, ersatz }) });
  } catch (fehler) {
    senden({ art: 'ladefehler', nummer, meldung: meldungAus(fehler) });
  }
}

umgebung.onmessage = (ereignis: MessageEvent<AnWorker>) => {
  const auftrag = ereignis.data;
  void (auftrag.art === 'setzen' ? setzen(auftrag) : abdeckung(auftrag));
};
