/**
 * Austauschformat mit Ebenen (OpenRaster, `.ora`): ein ZIP mit `mimetype`, `stack.xml`, den Ebenen und dem Gesamtbild.
 * Viele Malprogramme öffnen es mit Ebenen, Deckkraft und Mischmodus.
 */
import { strToU8, zipSync, type Zippable } from 'fflate';
import { MODUS_SVG } from '../mischmodi';
import { gruppeVon } from '../gruppen';
import type { Bild, Ebene } from '../modell';

const xml = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

export function oraStapel(b: Bild, hintergrund: string): string {
  // Im Stapel steht die oberste Ebene zuerst.
  const zeile = (e: Ebene): string =>
    `    <layer name="${xml(e.name)}" src="data/${xml(e.datei)}" x="0" y="0" opacity="${e.deckkraft.toFixed(3)}" visibility="${e.sichtbar ? 'visible' : 'hidden'}" composite-op="svg:${MODUS_SVG[e.modus]}"/>`;
  const ebenen = [...b.ebenen].reverse().flatMap((e, i, alle) => {
    const g = gruppeVon(b, e);
    return [
      ...(g && alle[i - 1]?.gruppe !== g.id ? [`    <stack name="${xml(g.name)}" visibility="${g.sichtbar ? 'visible' : 'hidden'}" isolation="auto">`] : []),
      zeile(e),
      ...(g && alle[i + 1]?.gruppe !== g.id ? ['    </stack>'] : []),
    ];
  });
  if (b.hintergrundSichtbar) ebenen.push(`    <layer name="${xml(hintergrund)}" src="data/hintergrund.png" x="0" y="0"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.3" w="${b.breite}" h="${b.hoehe}">\n  <stack>\n${ebenen.join('\n')}\n  </stack>\n</image>\n`;
}

/** `dateien` sind die PNG der Ebenen nach Dateiname, dazu `hintergrund.png`; `hintergrund` ist der Name dieser Ebene. */
export function oraSchreiben(b: Bild, dateien: ReadonlyMap<string, Uint8Array>, gesamt: Uint8Array, klein: Uint8Array, hintergrund: string): Uint8Array {
  // `mimetype` steht laut Format zuerst und ungepackt; PNG sind schon gepackt.
  const roh = (d: Uint8Array): [Uint8Array, { level: 0 }] => [d, { level: 0 }];
  const zip: Zippable = { mimetype: roh(strToU8('image/openraster')), 'stack.xml': strToU8(oraStapel(b, hintergrund)) };
  for (const [name, daten] of dateien) zip[`data/${name}`] = roh(daten);
  zip['mergedimage.png'] = roh(gesamt);
  zip['Thumbnails/thumbnail.png'] = roh(klein);
  return zipSync(zip);
}
