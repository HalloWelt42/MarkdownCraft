/**
 * SVG-Datei als SVG-Block: Abgelegt oder eingefügt wird eine SVG-Datei bis zur eingestellten Größe ein
 * SVG-Block mit bereinigtem, geordnetem Code, ohne Datei in der Ablage. Verweise in die Grafik selbst (`<use>`)
 * bleiben. Gegenproben: größere Dateien bleiben Bilder (schon ein Byte über der Grenze), Dateien, aus denen die
 * Bereinigung Sichtbares nehmen müsste, ebenso, Dateien ohne lesbare SVG kommen als Anhang (alle mit Meldung),
 * Grenze 0, gewählte Art "Bild", Skizzen, Zeichnungen und Tabellenzellen bleiben beim Bild.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { dateienEinfuegen } from '../src/editor/erweiterungen/medien/ablegen';
import { MedienDienst } from '../src/editor/erweiterungen/medien/dienst';
import { svgFuerBlock, type SvgUebernahme } from '../src/integration/svg/uebernehmen';
import { kontextAttrappe, type Attrappe } from './medien-hilfen';

const KLEIN = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Kommentar aus dem Zeichenprogramm -->
<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><script>alert(1)</script><rect x="1" y="1" width="38" height="18" onclick="x()"/></svg>`;

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

/** Kontext mit Grenze für SVG-Blöcke; null: ohne Angabe. */
function kontext(grenze: number | null = 1024): Attrappe {
  const k = kontextAttrappe();
  if (grenze !== null) k.svgBlockBisBytes = () => grenze;
  return k;
}

function editor(k: Attrappe, markdown = 'Text\n'): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, k, { modus: 'bearbeiten' });
  offen.push(e);
  return e;
}

function svgDatei(inhalt: string, name = 'Grafik.svg', typ = 'image/svg+xml'): File {
  return new File([inhalt], name, { type: typ });
}

async function ablegen(e: MarkdownCraftEditor, k: Attrappe, datei: File, pos = e.tiptap.state.doc.content.size, art?: 'bild'): Promise<void> {
  await dateienEinfuegen(e.tiptap, new MedienDienst(k), [datei], pos, art);
}

/** Quelltext des Blocks; wirft, wenn die Datei kein Block wird. */
function block(text: string): string {
  const u: SvgUebernahme = svgFuerBlock(text);
  if (u.art !== 'block') throw new Error(`kein Block: ${u.art}`);
  return u.quelltext;
}

const art = (text: string) => svgFuerBlock(text).art;

function knotenTypen(e: MarkdownCraftEditor): string[] {
  const typen: string[] = [];
  e.tiptap.state.doc.descendants((n) => {
    typen.push(n.type.name);
  });
  return typen;
}

describe('SVG-Datei als Block', () => {
  it('übernimmt nur, was die Anzeige zeigt, und ordnet den Code', () => {
    expect(block(KLEIN)).toBe(
      '<svg\n  xmlns="http://www.w3.org/2000/svg"\n  width="40"\n  height="20"\n  viewBox="0 0 40 20"\n>\n  <rect x="1" y="1" width="38" height="18"></rect>\n</svg>',
    );
    expect(art('<html><body>keine Grafik</body></html>')).toBe('unlesbar');
    expect(art('')).toBe('unlesbar');
    // Kleine Fehler in der Schreibweise repariert die Bereinigung wie ein Browser.
    expect(block('<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"></svg>')).toContain('<rect width="4" height="4"></rect>');
  });

  it('liest auch Dateien mit DTD und eigenen Entitäten (Ausgabe älterer Zeichenprogramme)', () => {
    const mitDtd = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Zeichenprogramm 16.0.0, SVG Export Plug-In  -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_extend "http://ns.example.com/Extensibility/1.0/">
	<!ENTITY ns_graphs "http://ns.example.com/Graphs/1.0/">
]>
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:x="&ns_extend;" width="40" height="20"><rect width="38" height="18"/></svg>`;
    const code = block(mitDtd);
    expect(code.startsWith('<svg')).toBe(true);
    expect(code).toContain('<rect width="38" height="18"></rect>');
    expect(code).not.toContain(']>');
    expect(code).not.toContain('ENTITY');
  });

  it('behält Verweise in die Grafik selbst: <use> mit href und xlink:href auf ein Element derselben Datei', () => {
    const code = block('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">'
      + '<defs><circle id="punkt" r="2"/></defs><use href="#punkt" x="5"/><use xlink:href="#punkt" x="9"/></svg>');
    expect(code).toContain('<use href="#punkt" x="5"></use>');
    expect(code).toContain('<use xlink:href="#punkt" x="9"></use>');
  });

  it('Skripte, Ereignisse, Kommentare und Daten anderer Programme fallen still weg, die Datei wird ein Block', () => {
    const code = block(`<?xml version="1.0"?>
<!-- erstellt mit einem Zeichenprogramm -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:zp="http://zeichenprogramm.example/ns" zp:version="1.2" onload="x()">
  <zp:ansicht zp:raster="an"><zp:hilfslinie position="4"/></zp:ansicht>
  <metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description/></rdf:RDF></metadata>
  <script>alert(1)</script>
  <a href="javascript:alert(1)"><rect id="head" width="4" height="4" zp:name="Kopf" onclick="y()"/></a>
</svg>`);
    expect(code).toContain('<rect width="4" height="4"></rect>');
    expect(code).not.toMatch(/script|onload|onclick|zp:/);
  });

  it('Gegenprobe: was die Grafik zeigt, darf die Bereinigung nicht nehmen, sonst wird es kein Block', () => {
    const svg = (innen: string) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><rect width="4" height="4"/>${innen}</svg>`;
    const mitVerlust = {
      foreignObject: '<foreignObject width="9" height="9"><div xmlns="http://www.w3.org/1999/xhtml">Text</div></foreignObject>',
      'use nach außen': '<use href="https://example.org/symbole.svg#stern"/>',
      'use mit xlink nach außen': '<use xlink:href="symbole.svg#stern"/>',
      'use mit eingebetteter Datei': '<use href="data:image/svg+xml;base64,PHN2Zy8+#a"/>',
      'Bild mit fremder Quelle': '<image href="foto.png" width="9" height="9"/>',
      'Bild aus dem Netz': '<image xlink:href="https://example.org/foto.png" width="9" height="9"/>',
      'Füllung nach außen': '<circle r="3" fill="url(https://example.org/v.svg#verlauf)"/>',
      'Stil nach außen': '<circle r="3" style="fill: url(muster.svg#m)"/>',
      'Schrift aus dem Netz': '<style>@import url(https://example.org/schrift.css); text { font-family: Fremd; }</style>',
      'Bild im Stil': '<style>rect { fill: url(https://example.org/m.svg#m); }</style>',
      Link: '<a href="https://example.org"><circle r="3"/></a>',
      Animation: '<animate attributeName="x" from="0" to="9" dur="1s"/>',
      'Kennung, auf die verwiesen wird': '<defs><circle id="head" r="2"/></defs><use href="#head"/>',
    };
    for (const [fall, innen] of Object.entries(mitVerlust)) expect(art(svg(innen)), fall).toBe('verlust');
    expect(art(svg('<image href="data:image/png;base64,iVBORw0KGgo=" width="9" height="9"/><circle r="3" fill="url(#v)"/>'))).toBe('block');
  });

  it('Gegenprobe: mit Verlust wird es ein Bild in der Ablage, und eine Meldung sagt warum', async () => {
    const k = kontext();
    const e = editor(k);
    await ablegen(e, k, svgDatei('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject width="9" height="9"><p>Text</p></foreignObject></svg>', 'Mit Text.svg'));
    expect(k.abgelegt.map((d) => d.name)).toEqual(['Mit Text.svg']);
    expect(knotenTypen(e)).not.toContain('svgBlock');
    expect(e.markdown()).toContain('![Mit Text](<assets/Mit Text.svg>)');
    expect(k.meldungen).toEqual([
      { text: 'Mit Text.svg enthält Teile, die eine SVG-Grafik in der Seite weglassen würde, und kommt deshalb als Bild in die Seite.', art: 'info' },
    ]);
  });

  it('wird beim Ablegen ein SVG-Block ohne Datei in der Ablage', async () => {
    const k = kontext();
    const e = editor(k);
    await ablegen(e, k, svgDatei(KLEIN));
    expect(k.abgelegt).toEqual([]);
    expect(k.meldungen).toEqual([]);
    expect(knotenTypen(e)).toContain('svgBlock');
    const md = e.markdown();
    expect(md).toContain('```svg\n<svg\n  xmlns="http://www.w3.org/2000/svg"');
    expect(md).not.toContain('script');
    expect(md).not.toContain('onclick');
  });

  it('erkennt SVG auch nur an der Endung', async () => {
    const k = kontext();
    const e = editor(k);
    await ablegen(e, k, svgDatei(KLEIN, 'logo.SVG', ''));
    expect(knotenTypen(e)).toContain('svgBlock');
  });

  it('genau an der Grenze wird es ein Block, ein Byte darüber ein Bild', async () => {
    const datei = svgDatei(KLEIN);
    const genau = kontext(datei.size);
    const e = editor(genau);
    await ablegen(e, genau, datei);
    expect(knotenTypen(e)).toContain('svgBlock');
    expect(genau.meldungen).toEqual([]);
    const knapp = kontext(datei.size - 1);
    const f = editor(knapp);
    await ablegen(f, knapp, datei);
    expect(knotenTypen(f)).not.toContain('svgBlock');
    expect(knapp.abgelegt.map((d) => d.name)).toEqual(['Grafik.svg']);
  });

  it('Gegenprobe: größer als die Grenze bleibt ein Bild, mit Meldung', async () => {
    const k = kontext(100);
    const e = editor(k);
    await ablegen(e, k, svgDatei(KLEIN));
    expect(k.abgelegt.map((d) => d.name)).toEqual(['Grafik.svg']);
    expect(knotenTypen(e)).not.toContain('svgBlock');
    expect(e.markdown()).toContain('![Grafik](assets/Grafik.svg)');
    expect(k.meldungen).toEqual([{ text: 'Grafik.svg ist größer als 100 B und kommt deshalb als Bild in die Seite.', art: 'info' }]);
  });

  it('Gegenprobe: ohne lesbare SVG kommt die Datei als Anhang, mit Meldung', async () => {
    const k = kontext();
    const e = editor(k);
    await ablegen(e, k, svgDatei('<html><body>keine Grafik</body></html>', 'kaputt.svg'));
    expect(k.abgelegt.map((d) => d.name)).toEqual(['kaputt.svg']);
    expect(e.markdown()).toContain('[kaputt.svg](assets/kaputt.svg "anhang")');
    expect(k.meldungen).toEqual([{ text: 'In kaputt.svg steckt keine lesbare SVG-Grafik. Die Datei kommt deshalb als Anhang in die Seite.', art: 'info' }]);
  });

  it('Gegenprobe: Grenze 0 und fehlende Angabe lassen jede SVG-Datei ein Bild', async () => {
    for (const grenze of [0, null]) {
      const k = kontext(grenze);
      const e = editor(k);
      await ablegen(e, k, svgDatei(KLEIN));
      expect(knotenTypen(e)).not.toContain('svgBlock');
      expect(e.markdown()).toContain('![Grafik](assets/Grafik.svg)');
      expect(k.meldungen).toEqual([]);
    }
  });

  it('Gegenprobe: gewählte Art "Bild", Skizze und Zeichnung bleiben Dateien', async () => {
    const k = kontext();
    const e = editor(k);
    await ablegen(e, k, svgDatei(KLEIN), undefined, 'bild');
    await ablegen(e, k, svgDatei(KLEIN, 'skizze-1.excalidraw.svg'));
    await ablegen(e, k, svgDatei(KLEIN, 'zeichnung-1.drawio.svg'));
    expect(k.abgelegt.map((d) => d.name)).toEqual(['Grafik.svg', 'skizze-1.excalidraw.svg', 'zeichnung-1.drawio.svg']);
    expect(knotenTypen(e)).not.toContain('svgBlock');
  });

  it('Gegenprobe: in einer Tabellenzelle bleibt es ein Bild im Text', async () => {
    const k = kontext();
    const e = editor(k, '| A | B |\n| --- | --- |\n| x | y |\n');
    let zelle = -1;
    e.tiptap.state.doc.descendants((n, pos) => {
      if (zelle < 0 && n.isText && n.text === 'x') zelle = pos + 1;
    });
    await ablegen(e, k, svgDatei(KLEIN), zelle);
    expect(knotenTypen(e)).not.toContain('svgBlock');
    expect(knotenTypen(e)).toContain('bildImText');
  });
});
