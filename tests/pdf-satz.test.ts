// @vitest-environment node
/**
 * Satz mit dem echten Satzkern: die Vorlage setzt ein Druckdokument mit allen Blockarten zu einem
 * barrierefreien PDF (PDF/UA-1 mit Struktur), mit den mitgelieferten Schriften und ohne Netz. Dazu die Prüfung,
 * dass die Vorlage jede Art des Modells kennt.
 */
import { readFileSync } from 'node:fs';
import { createTypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { decompress } from 'woff2-encoder';
import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { SEITENBILD_VORGABE } from '../src/kern/seitenbild';
import { pdfGestaltung, satzSeite } from '../src/pdf/gestaltung';
import type { Block, Druckdokument } from '../src/pdf/modell';
import { DOKUMENTDATEI, HAUPTDATEI, satzpaket } from '../src/pdf/satzpaket';
import { handschriftAufbereiten } from '../src/pdf/handschrift';
import { neuesBlatt, strichGestuft, type Blatt } from '../src/handschrift/modell';

const VORLAGE = readFileSync('src/pdf/vorlage/markdowncraft.typ', 'utf-8');

/** Alle Arten des Modells (Block und Inhalt); jede muss die Vorlage setzen. */
const ARTEN = ['text', 'umbruch', 'link', 'fussnote', 'status', 'formel', 'bild', 'absatz', 'ueberschrift', 'liste', 'zitat', 'hinweis',
  'aufklapper', 'spalten', 'code', 'tabelle', 'abbildung', 'verzeichnis', 'trennlinie', 'seitenumbruch', 'vollseite', 'quelltext', 'platzhalter'];

function absatz(text: string): Block {
  return { art: 'absatz', ausrichtung: null, inhalt: [{ art: 'text', text }] };
}

const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><text x="5" y="25" font-family="Barlow">Kästchen</text></svg>');

function dokument(): Druckdokument {
  return {
    fassung: 1,
    meta: { titel: 'Prüfdokument', autoren: [], schlagwoerter: ['prüfung'], beschreibung: null, sprache: 'de' },
    seite: satzSeite(SEITENBILD_VORGABE),
    gestaltung: pdfGestaltung('sans'),
    texte: { seitenzahl: 'Seite {seite} von {gesamt}', inhalt: 'Inhalt', glossar: 'Begriffe', fundstellen: 'Vorkommen auf Seite' },
    glossar: [{ id: 'b1', name: 'Satzspiegel', beschreibung: [{ art: 'text', text: 'Fläche des Textes auf der Seite' }] }],
    bloecke: [
      { art: 'verzeichnis' },
      { art: 'ueberschrift', ebene: 1, anker: 'anfang', inhalt: [{ art: 'text', text: 'Anfang' }] },
      {
        art: 'absatz', ausrichtung: 'justify', inhalt: [
          { art: 'text', text: 'Fett', s: ['fett', 'kursiv'] }, { art: 'text', text: ' code', s: ['code'] }, { art: 'umbruch' },
          // Code in anderer Auszeichnung: fett, kursiv, markiert, hochgestellt, im Link.
          { art: 'text', text: 'fettcode', s: ['fett', 'code'] }, { art: 'text', text: 'kursivcode', s: ['kursiv', 'durch', 'code'] },
          { art: 'text', text: 'markcode', s: ['code'], mark: 'mark-gelb', farbe: 'farbe-rot' }, { art: 'text', text: 'x', s: ['hoch', 'code'] },
          { art: 'link', adresse: 'https://example.org/code', inhalt: [{ art: 'text', text: 'linkcode', s: ['code', 'unter'] }] }, { art: 'umbruch' },
          { art: 'text', text: 'rot', farbe: 'farbe-rot', mark: 'mark-gelb' }, { art: 'status', text: 'FERTIG', farbe: 'gruen' },
          { art: 'link', anker: 'ende', inhalt: [{ art: 'text', text: 'Sprung' }] },
          { art: 'link', anker: 'zahlen', inhalt: [{ art: 'text', text: 'zum Aufklapper' }] },
          { art: 'link', adresse: 'https://example.org', inhalt: [{ art: 'text', text: 'extern' }] },
          { art: 'link', begriff: 'b1', inhalt: [{ art: 'text', text: 'Satzspiegel' }] },
          { art: 'fussnote', id: 'a', erste: true, inhalt: [{ art: 'text', text: 'Fußnote' }] },
          { art: 'fussnote', id: 'a', erste: false, inhalt: [] },
          { art: 'formel', block: false, latex: 'x^2', datei: '/formeln/1.typ', alt: 'Formel: x^2', ersatz: false },
          { art: 'bild', block: false, datei: '/bilder/1.svg', alt: 'Kästchen' },
        ],
      },
      { art: 'formel', block: true, latex: '\\color{x}', datei: '', alt: 'Formel', ersatz: true },
      { art: 'liste', geordnet: false, aufgaben: false, start: 1, punkte: [{ erledigt: false, inhalt: [absatz('eins')] }] },
      { art: 'liste', geordnet: true, aufgaben: false, start: 3, punkte: [{ erledigt: false, inhalt: [absatz('drei')] }] },
      { art: 'liste', geordnet: false, aufgaben: true, start: 1, punkte: [{ erledigt: true, inhalt: [absatz('fertig')] }] },
      { art: 'zitat', inhalt: [absatz('Zitat')] },
      { art: 'hinweis', typ: 'warning', titel: 'Warnung', ungeteilt: true, inhalt: [absatz('Achtung')] },
      { art: 'aufklapper', titel: [{ art: 'text', text: 'Mehr' }], ebene: null, anker: null, ungeteilt: true, inhalt: [absatz('Inhalt')] },
      { art: 'aufklapper', titel: [{ art: 'text', text: 'Zahlen' }], ebene: 2, anker: 'zahlen', ungeteilt: true, inhalt: [absatz('Inhalt')] },
      { art: 'spalten', breiten: [1, 2], spalten: [[absatz('links')], [absatz('rechts')]] },
      { art: 'code', sprache: 'js', laeufe: [{ text: 'const a = 1;', farbe: 'syn-schluessel' }, { text: ' // x\n  b', kursiv: true }] },
      {
        art: 'tabelle', spalten: [0, 0], kopfzeilen: 1, schrift: 1, zeilen: [
          [{ colspan: 1, rowspan: 1, ausrichtung: null, kopf: true, inhalt: [absatz('A')] }, { colspan: 1, rowspan: 1, ausrichtung: 'right', kopf: true, inhalt: [absatz('B')] }],
          [{ colspan: 2, rowspan: 1, ausrichtung: null, kopf: false, flaeche: 'mark-blau', inhalt: [absatz('verbunden')] }],
        ],
      },
      { art: 'abbildung', datei: '/bilder/1.svg', alt: 'Grafik', breite: 40, ausrichtung: 'center', unterschrift: 'Unterschrift' },
      {
        art: 'abbildung', datei: '/bilder/1.svg', alt: 'Videoarchiv: Vortrag', breite: 40, ausrichtung: 'left', unterschrift: 'Vortrag',
        verweis: 'https://tube.example.org/watch/abc',
      },
      { art: 'trennlinie' },
      { art: 'quelltext', text: '<x>' },
      { art: 'platzhalter', text: 'Video: Film', adresse: 'https://example.org/film' },
      { art: 'seitenumbruch' },
      { art: 'ueberschrift', ebene: 2, anker: 'ende', inhalt: [{ art: 'text', text: 'Ende' }] },
      { art: 'absatz', ausrichtung: null, inhalt: [{ art: 'link', anker: 'ende', begriff: 'b1', inhalt: [{ art: 'text', text: 'wieder Satzspiegel' }] }] },
    ],
  };
}

async function schriften(): Promise<Uint8Array[]> {
  const ttf = (pfad: string) => new Uint8Array(readFileSync(`node_modules/${pfad}`));
  return [
    ttf('@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf'),
    ttf('@expo-google-fonts/barlow/400Regular_Italic/Barlow_400Regular_Italic.ttf'),
    ttf('@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf'),
    ttf('@expo-google-fonts/barlow/600SemiBold_Italic/Barlow_600SemiBold_Italic.ttf'),
    ttf('@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf'),
    ttf('@expo-google-fonts/jetbrains-mono/400Regular_Italic/JetBrainsMono_400Regular_Italic.ttf'),
    ttf('@expo-google-fonts/jetbrains-mono/600SemiBold/JetBrainsMono_600SemiBold.ttf'),
    await decompress(new Uint8Array(readFileSync('node_modules/@fontsource/stix-two-math/files/stix-two-math-latin-400-normal.woff2'))),
  ];
}

/** Der echte Satzkern mit den mitgelieferten Schriften, barrierefrei (PDF/UA-1 mit Struktur). */
async function satzkern() {
  const daten = await schriften();
  const kern = createTypstCompiler();
    const lader = Object.assign(async (_: unknown, k: { builder: { add_raw_font(d: Uint8Array): Promise<void> } }) => {
      for (const d of daten) await k.builder.add_raw_font(d);
    }, { _kind: 'fontLoader', _preloadRemoteFontOptions: { assets: false } });
    const normen = async (_: unknown, k: { builder: { set_pdf_opts(o: object): void } }) => k.builder.set_pdf_opts({ pdf_standard: 'ua-1', pdf_tags: true });
  await kern.init({
    getModule: () => readFileSync('node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm'),
    beforeBuild: [lader as never, normen as never],
  });
  return kern;
}

/** Setzt ein Satzpaket und liefert das PDF; Meldungen des Satzes lassen den Test scheitern. */
async function setzen(kern: Awaited<ReturnType<typeof satzkern>>, dokument: Druckdokument, anhaenge: ReadonlyMap<string, Uint8Array>): Promise<Uint8Array> {
  for (const [pfad, inhalt] of satzpaket(dokument, anhaenge)) {
    if (pfad === HAUPTDATEI) kern.addSource(pfad, String(inhalt));
    else kern.mapShadow(pfad, typeof inhalt === 'string' ? new TextEncoder().encode(inhalt) : inhalt);
  }
  const ergebnis = await kern.compile({ mainFilePath: HAUPTDATEI, format: 1, diagnostics: 'full' });
  expect(ergebnis.diagnostics ?? []).toEqual([]);
  return ergebnis.result as Uint8Array;
}

/** Text jeder Seite (pdf.js), Zeilen zusammengefügt. */
async function seitenTexte(pdf: Uint8Array): Promise<string[]> {
  const dok = await getDocument({ data: pdf.slice(), useSystemFonts: false }).promise;
  const seiten: string[] = [];
  for (let i = 1; i <= dok.numPages; i++) {
    const inhalt = await (await dok.getPage(i)).getTextContent();
    seiten.push(inhalt.items.map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : '') : '')).join(''));
  }
  return seiten;
}

describe('Vorlage des PDF', () => {
  it('kennt jede Art des Druckdokuments', () => {
    for (const art of ARTEN) expect(VORLAGE, art).toContain(`art == "${art}"`);
  });

  it('setzt ein Dokument mit allen Arten barrierefrei (PDF/UA-1, Struktur), ohne Vorgaben aus dem Netz', async () => {
    const kern = await satzkern();
    const anhaenge = new Map([
      ['/bilder/1.svg', SVG],
      ['/formeln/1.typ', new TextEncoder().encode('#set math.equation(alt: "Formel: x^2");$x^2$')],
    ]);
    const paket = satzpaket(dokument(), anhaenge);
    expect(paket.get(HAUPTDATEI)).toBe(VORLAGE);
    for (const [pfad, inhalt] of paket) {
      if (pfad === HAUPTDATEI) kern.addSource(pfad, String(inhalt));
      else kern.mapShadow(pfad, typeof inhalt === 'string' ? new TextEncoder().encode(inhalt) : inhalt);
    }
    expect(paket.has(DOKUMENTDATEI)).toBe(true);
    const ergebnis = await kern.compile({ mainFilePath: HAUPTDATEI, format: 1, diagnostics: 'full' });
    expect(ergebnis.diagnostics ?? []).toEqual([]);
    const pdf = ergebnis.result as Uint8Array;
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain('/StructTreeRoot');
    expect(text).toContain('/Outlines');
    expect(text).toMatch(/pdfuaid:part>1</);
    // Code in Fett steht im halbfetten Schnitt der Codeschrift.
    expect(text).toMatch(/\/BaseFont\/\w+\+JetBrainsMono-SemiBold\b/);

    // Glossar am Ende: Begriff mit Beschreibung und den Seiten seiner Fundstellen. Die zweite steht auf der Seite des
    // Glossars, aber davor; Verweise im Glossar selbst zählen nicht. Das Glossar steht im Verzeichnis.
    const seiten = await seitenTexte(pdf);
    const letzte = seiten[seiten.length - 1];
    expect(letzte).toContain('Begriffe');
    expect(letzte).toMatch(/Satzspiegel: Fläche des Textes auf der Seite/);
    expect(letzte).toMatch(/Vorkommen auf Seite 1, 3\n/);
    expect(seiten[0]).toMatch(/Begriffe/);
    // Karte aus einem Dienst: Titel und Adresse unter dem Bild.
    expect(seiten.join('')).toMatch(/Vortrag\s*https:\/\/tube\.example\.org\/watch\/abc/);
  }, 60_000);

  it('setzt Handschrift je Blattseite als eigene Seite in ihrem Verhältnis, ohne Titelseite', async () => {
    const kern = await satzkern();
    const blatt = (hoehe: number): Blatt => ({ ...neuesBlatt(), hoehe, striche: [strichGestuft({
      id: 's', werkzeug: 'fueller', farbe: 'farbe-blau', staerke: 3.5, beginn: 1_765_000_000_000, ohneDruck: false,
      punkte: [{ x: 100, y: 100, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 300, y: 1500, t: 16, druck: 0.5, azimut: 0, hoehe: 1 }],
    })] });
    const heftseite: Blatt = { ...neuesBlatt(), breite: 1200, hoehe: 800, fest: true };
    const { auftrag } = handschriftAufbereiten({
      blaetter: [{ blatt: blatt(2400), titel: 'Skizze' }, { blatt: heftseite, titel: 'Quer' }],
      meta: { titel: 'Stapel', autoren: [], schlagwoerter: [], beschreibung: null, sprache: 'de' },
      seitenbild: SEITENBILD_VORGABE,
      schriftart: 'sans',
      zaehlung: 'je-blatt',
    });
    const pdf = await setzen(kern, auftrag.dokument, auftrag.anhaenge);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text).toMatch(/pdfuaid:part>1</);
    expect(text).toContain('/Alt(Skizze, Seite 1 von 2)');
    expect(text).toContain('/Alt(Quer, Seite 1 von 1)');
    const dok = await getDocument({ data: pdf.slice(), useSystemFonts: false }).promise;
    expect(dok.numPages).toBe(3);
    const mm = async (i: number) => {
      const v = (await dok.getPage(i)).getViewport({ scale: 1 });
      return [Math.round((v.width * 25.4) / 72), Math.round((v.height * 25.4) / 72)];
    };
    expect(await mm(1)).toEqual([198, 297]);
    expect(await mm(2)).toEqual([198, 297]);
    expect(await mm(3)).toEqual([297, 198]);
  }, 60_000);
});
