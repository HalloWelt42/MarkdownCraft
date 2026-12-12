/**
 * Seitensymbol (docs/FORMAT.md): ein Emoji vor dem Titel, je nach Art an seinem Ort in der Datei. Eine
 * Markdown-Seite trägt es als `icon` im Vorspann, eine Handschrift-Notiz als `symbol` im Kopf, ein Heft als `symbol` in
 * `heft.json`. Reine Funktionen ohne Ablage; Setzen ändert nur diese eine Angabe.
 */
import type { RelPfad } from '../ablage/schnittstelle';
import { feldSperre, SYMBOL_SCHLUESSEL, type FeldSperre } from '../markdown/eigenschaften';
import { kopfSymbolLesen, kopfSymbolSetzen } from '../handschrift/format/svg';
import { heftLesen, heftSymbolSetzen } from '../handschrift/heft';
import { dateiName, HEFT_DATEI, istHandschrift, istMarkdown, verbinden } from './pfade';
import { seitenMeta, symbolImVorspannSetzen } from './seitenbaum';
import type { Knoten } from './vertrag';

/**
 * Dateien, deren Symbol nicht im Text einer Seite steht: Handschrift-Notizen und `heft.json`. Dieselbe Regel hat der
 * Sync-Dienst (`seiten/symbol.py`).
 */
export function istSymbolQuelle(name: string): boolean {
  return istHandschrift(name) || dateiName(name).toLowerCase() === HEFT_DATEI;
}

/** Datei, in der das Symbol eines Knotens steht; undefined, wenn er keins tragen kann (wörtlicher Text, Ordner, Stapel). */
export function symbolDatei(k: Knoten): RelPfad | undefined {
  if (k.heft && k.ordner) return verbinden(k.ordner, HEFT_DATEI);
  if (k.art === 'seite' && k.datei && (istMarkdown(k.datei) || istHandschrift(k.datei))) return k.datei;
  return undefined;
}

/**
 * Text der Datei `pfad` mit neuem Symbol (null nimmt es heraus); null, wenn sich die Datei dafür nicht lesen lässt, bei
 * einer Markdown-Seite auch, wenn ihr Vorspann kein gültiges YAML ist.
 */
export function symbolInTextSetzen(pfad: RelPfad, text: string, symbol: string | null): string | null {
  if (dateiName(pfad).toLowerCase() === HEFT_DATEI) return heftSymbolSetzen(text, symbol);
  if (istHandschrift(pfad)) return kopfSymbolSetzen(text, symbol);
  if (istMarkdown(pfad)) return symbolImVorspannSetzen(text, symbol);
  return null;
}

/**
 * Warum sich das Symbol einer Datei nicht setzen lässt: Bei einer Markdown-Seite ist ihr Vorspann kein
 * gültiges YAML, oder `icon` steht dort in einer Form, die nur der Quelltext ändert; sonst hat die Datei nicht die
 * erwartete Form (Notiz ohne Kopf, `heft.json`, das sich nicht lesen lässt). Ein neuer Versuch ändert daran nichts.
 */
export type SymbolSperre = FeldSperre | { grund: 'datei' };

/** Grund, wenn `symbolInTextSetzen` null liefert. */
export function symbolSperre(pfad: RelPfad, text: string): SymbolSperre {
  const markdown = !istSymbolQuelle(pfad) && istMarkdown(pfad);
  return (markdown ? feldSperre(text, [SYMBOL_SCHLUESSEL]) : null) ?? { grund: 'datei' };
}

/**
 * Symbol aus dem Text der Datei `pfad`, Gegenstück zu `symbolInTextSetzen`. Bei einer Handschrift-Notiz genügt der
 * Anfang der Datei mit dem Kopf.
 */
export function symbolAusDatei(pfad: RelPfad, text: string): string | undefined {
  if (dateiName(pfad).toLowerCase() === HEFT_DATEI) {
    const h = heftLesen(text);
    return h.ok ? h.heft.symbol : undefined;
  }
  if (istHandschrift(pfad)) return kopfSymbolLesen(text);
  if (istMarkdown(pfad)) return seitenMeta(text).symbol;
  return undefined;
}
