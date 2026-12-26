/**
 * Blöcke einer Seite für Kommentare an ganzen Blöcken.
 *
 * Zwilling von `dienst/markdowncraft_sync/seiten/bloecke.py`, gemeinsame Probe `dienst/tests/gleich_bloecke.json`. Ein Block
 * ist ein oberster Block der Seite ohne eigenen Fließtext, an dem ein Zitat hängen könnte: Diagramm, SVG, Code, Formel,
 * Tabelle, Hinweisbox und Medien. Art und Auszug ergeben sich aus seinem Markdown, wie es in der Datei steht; der
 * Fingerabdruck ist FNV-1a über dessen UTF-8. Gezählt wird je Art ab 1 in der Reihenfolge der Seite. Der Editor gibt das
 * Markdown je Knoten der obersten Ebene (`blockAlsMarkdown`), der Dienst zerlegt die Datei Zeile für Zeile.
 */

export type BlockArt =
  | 'diagramm' | 'svg' | 'code' | 'formel' | 'tabelle' | 'hinweis'
  | 'bild' | 'ton' | 'video' | 'pdf' | 'zeichnung' | 'handschrift' | 'einbettung';

export const BLOCK_ARTEN: readonly BlockArt[] = [
  'diagramm', 'svg', 'code', 'formel', 'tabelle', 'hinweis', 'bild', 'ton', 'video', 'pdf', 'zeichnung', 'handschrift', 'einbettung',
];

/** Welcher Block: Art, Nummer unter den Blöcken dieser Art (ab 1), Auszug für die Anzeige und Fingerabdruck. */
export interface BlockAngabe {
  art: BlockArt;
  nr: number;
  auszug: string;
  abdruck: string;
}

/** Zeichen eines Auszugs (Codepunkte); längere enden auf " ...". */
export const AUSZUG_HOECHSTENS = 60;

const ZAUN = /^(`{3,}|~{3,})(.*)$/;
const BILD = /^!\[(.*?)\]\((<[^>]*>|[^\s)]+)(?:\s+"[^"]*")?\)$/;
const EINBETTUNG = /^\[(.*?)\]\((<[^>]*>|[^\s)]+)\s+"embed[^"]*"\)$/;
const HINWEIS = /^> ?\[!([A-Za-z]+)\][ \t]*(.*)$/;
const TON = ['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac', '.aac'];
const VIDEO = ['.mp4', '.webm', '.mov', '.m4v', '.ogv'];

/** Zeilenenden vereinheitlicht, Leerraum am Zeilenende und um den Block weg. */
function sauber(markdown: string): string {
  return markdown.replace(/\r\n?/g, '\n').split('\n').map((z) => z.trimEnd()).join('\n').trim();
}

/** FNV-1a (32 Bit) über das bereinigte Markdown in UTF-8, als 8 Hexziffern. */
export function blockAbdruck(markdown: string): string {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(sauber(markdown))) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const ziel = (roh: string): string => (roh.startsWith('<') && roh.endsWith('>') ? roh.slice(1, -1) : roh);

function medienart(z: string): BlockArt {
  const klein = z.split('?')[0].split('#')[0].toLowerCase();
  if (['.excalidraw.svg', '.drawio.svg', '.drawio.png'].some((e) => klein.endsWith(e))) return 'zeichnung';
  if (klein.endsWith('.handschrift.svg')) return 'handschrift';
  if (TON.some((e) => klein.endsWith(e))) return 'ton';
  if (VIDEO.some((e) => klein.endsWith(e))) return 'video';
  if (klein.endsWith('.pdf')) return 'pdf';
  return 'bild';
}

/** Art eines obersten Blocks aus seinem Markdown; null für Fließtext, Listen und Überschriften. */
export function blockArt(markdown: string): BlockArt | null {
  const md = sauber(markdown);
  if (!md) return null;
  const erste = md.split('\n', 1)[0];
  const zaun = ZAUN.exec(erste);
  if (zaun) {
    const sprache = zaun[2].trim() ? zaun[2].trim().split(' ', 1)[0].toLowerCase() : '';
    return sprache === 'mermaid' ? 'diagramm' : sprache === 'svg' ? 'svg' : 'code';
  }
  if (erste.startsWith('$$')) return 'formel';
  if (HINWEIS.test(erste)) return 'hinweis';
  if (erste.startsWith('|') || erste.toLowerCase().startsWith('<table')) return 'tabelle';
  if (md.includes('\n')) return null;
  const b = BILD.exec(md);
  if (b) return medienart(ziel(b[2]));
  if (EINBETTUNG.test(md)) return 'einbettung';
  return null;
}

function kurz(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  const zeichen = Array.from(t);
  return zeichen.length <= AUSZUG_HOECHSTENS ? t : `${zeichen.slice(0, AUSZUG_HOECHSTENS - 4).join('').trimEnd()} ...`;
}

function zaunInhalt(md: string): string[] {
  let zeilen = md.split('\n').slice(1);
  const letzte = zeilen.at(-1);
  if (letzte !== undefined && ZAUN.test(letzte) && !letzte.replace(/^[`~]+|[`~]+$/g, '')) zeilen = zeilen.slice(0, -1);
  return zeilen;
}

/** Kurzer lesbarer Auszug für die Spalte und für Programme. */
export function blockAuszug(art: BlockArt, markdown: string): string {
  const md = sauber(markdown);
  const erste = md.split('\n', 1)[0];
  if (art === 'diagramm' || art === 'code') {
    return kurz(zaunInhalt(md).map((z) => z.trim()).filter((z) => z && !z.startsWith('%%')).join(' '));
  }
  if (art === 'svg') {
    const titel = /<title[^>]*>([\s\S]*?)<\/title>/.exec(md);
    return titel ? kurz(titel[1]) : '';
  }
  if (art === 'formel') {
    let innen = md.slice(2);
    if (innen.trimEnd().endsWith('$$')) innen = innen.trimEnd().slice(0, -2);
    return kurz(innen);
  }
  if (art === 'hinweis') {
    const titel = HINWEIS.exec(erste)?.[2] ?? '';
    if (titel) return kurz(titel);
    return kurz(md.split('\n').slice(1).map((z) => z.replace(/^>+/, '').trim()).filter(Boolean).join(' '));
  }
  if (art === 'tabelle') {
    const zellen = erste.trim().replace(/^\|+|\|+$/g, '').split('|').map((z) => z.trim());
    return kurz(zellen.filter(Boolean).join(', '));
  }
  const b = BILD.exec(md) ?? EINBETTUNG.exec(md);
  if (!b) return '';
  if (b[1].trim()) return kurz(b[1]);
  return kurz(ziel(b[2]).replace(/\/+$/, '').split('/').at(-1) ?? '');
}

/** Blöcke aus dem Markdown der obersten Blöcke einer Seite (null: kein möglicher Block), je Art ab 1 gezählt. */
export function bloeckeNummerieren(texte: readonly (string | null)[]): (BlockAngabe | null)[] {
  const zaehler = new Map<BlockArt, number>();
  return texte.map((md) => {
    const art = md === null ? null : blockArt(md);
    if (art === null || md === null) return null;
    const nr = (zaehler.get(art) ?? 0) + 1;
    zaehler.set(art, nr);
    return { art, nr, auszug: blockAuszug(art, md), abdruck: blockAbdruck(md) };
  });
}

/**
 * Der Block zu einer gespeicherten Angabe unter den Blöcken der Seite: zuerst nach Fingerabdruck (er wurde verschoben,
 * bei mehreren gleichen der mit der nächsten Nummer), sonst nach Art und Nummer (er wurde geändert); -1, wenn keiner
 * passt.
 */
export function blockFinden(gesucht: BlockAngabe, bloecke: readonly (BlockAngabe | null)[]): number {
  let bester = -1;
  let abstand = Infinity;
  bloecke.forEach((b, i) => {
    if (!b || b.art !== gesucht.art || b.abdruck !== gesucht.abdruck) return;
    const a = Math.abs(b.nr - gesucht.nr);
    if (a < abstand) {
      bester = i;
      abstand = a;
    }
  });
  if (bester >= 0) return bester;
  return bloecke.findIndex((b) => !!b && b.art === gesucht.art && b.nr === gesucht.nr);
}
