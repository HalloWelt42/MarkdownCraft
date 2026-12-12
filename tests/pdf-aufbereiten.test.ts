/**
 * PDF-Export (Stufe 1): Seitenbild, Aufbereitung des Dokumentmodells zum Druckdokument, Grafiken, Raster,
 * Zeichenabdeckung und Satzlauf mit Ersatzwegen (ohne Satzkern; den prüft pdf-satz.test.ts).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dokumentModell } from '../src/editor/modell';
import { SEITENBILD_VORGABE, blattMasse, satzbreitePt, seitenbildPruefen } from '../src/kern/seitenbild';
import { abdeckungPruefen, fehlendeErsetzen, KASTEN, rollentexte, zeichentabelle } from '../src/pdf/abdeckung';
import { druckdokumentAufbereiten, type AufbereitungsUmgebung } from '../src/pdf/aufbereiten';
import { svgFuerSatz } from '../src/pdf/aufbereiten/grafik';
import { formelDatei } from '../src/pdf/aufbereiten/formel';
import { rasterKopf } from '../src/pdf/aufbereiten/raster';
import { satzText } from '../src/pdf/aufbereiten/satztext';
import { berichtGruppen } from '../src/pdf/bericht';
import { auftragsUmfang, erzeugerWaehlen, SatzFehler, type PdfErzeuger, type PdfLauf } from '../src/pdf/erzeuger';
import type { Block, Druckauftrag, Formel, Inline } from '../src/pdf/modell';
import { setzenMitErsatz, type Setzer } from '../src/pdf/satz';
import { DOKUMENTDATEI, HAUPTDATEI } from '../src/pdf/satzpaket';
import { kontext } from './bloecke-hilfe';

const PNG_1x1 = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (z) => z.charCodeAt(0),
);

function umgebung(teile: Partial<AufbereitungsUmgebung> = {}): AufbereitungsUmgebung {
  return {
    anhangLesen: async (v) => (v === 'assets/bild.png' ? PNG_1x1 : null),
    verweis: (href, wiki) => (wiki ? null : /^https?:/.test(href) ? href : null),
    diagramm: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40" width="100%"><text x="5" y="20">Knoten</text></svg>',
    inline: () => [],
    unterseiten: () => [],
    ...teile,
  };
}

async function aufbereiten(markdown: string, teile: Partial<AufbereitungsUmgebung> = {}) {
  const modell = dokumentModell(markdown, kontext);
  try {
    return await druckdokumentAufbereiten(
      { doc: modell.doc, meta: { titel: 'Probe', autoren: [], schlagwoerter: [], beschreibung: null, sprache: 'de' }, seitenbild: SEITENBILD_VORGABE, schriftart: 'sans' },
      umgebung({ inline: (t) => modell.inline(t), ...teile }),
    );
  } finally {
    modell.freigeben();
  }
}

function alleBloecke(bloecke: Block[]): Block[] {
  return bloecke.flatMap((b) => {
    if (b.art === 'liste') return [b, ...b.punkte.flatMap((p) => alleBloecke(p.inhalt))];
    if (b.art === 'zitat' || b.art === 'hinweis' || b.art === 'aufklapper') return [b, ...alleBloecke(b.inhalt)];
    if (b.art === 'tabelle') return [b, ...b.zeilen.flat().flatMap((z) => alleBloecke(z.inhalt))];
    return [b];
  });
}

function inlines(bloecke: Block[]): Inline[] {
  const tief = (teile: Inline[]): Inline[] => teile.flatMap((t) => (t.art === 'link' || t.art === 'fussnote' ? [t, ...tief(t.inhalt)] : [t]));
  return alleBloecke(bloecke).flatMap((b) => (b.art === 'absatz' || b.art === 'ueberschrift' ? tief(b.inhalt) : []));
}

describe('Seitenbild des PDF', () => {
  it('fällt bei unbekannten gespeicherten Werten auf die Vorgabe zurück', () => {
    expect(seitenbildPruefen({ raender: 'kompakt' as never, format: 'a3' as never, ausrichtung: 'schief' as never, schriftgroesse: 99 })).toEqual(SEITENBILD_VORGABE);
    expect(seitenbildPruefen({ ...SEITENBILD_VORGABE, format: 'letter', ausrichtung: 'quer' }).format).toBe('letter');
  });

  it('dreht das Blatt im Querformat und misst den Satzspiegel daran', () => {
    expect(blattMasse({ ...SEITENBILD_VORGABE, format: 'a5', ausrichtung: 'quer' })).toEqual({ breite: 210, hoehe: 148 });
    // A4 hoch mit 42 mm Buchrand: 126 mm
    expect(satzbreitePt(SEITENBILD_VORGABE)).toBeCloseTo((126 * 72) / 25.4, 5);
  });
});

describe('Aufbereitung zum Druckdokument', () => {
  it('setzt Überschriften mit Ankern und Sprünge nur auf vorhandene Ziele', async () => {
    const { auftrag } = await aufbereiten('# Erstes Kapitel\n\nZu [Ziel](#zweites) und [weg](#gibt-es-nicht), extern [x](https://example.org), [[Andere Seite]].\n\n## Zweites\n');
    const [h1, absatz, h2] = auftrag.dokument.bloecke;
    expect(h1).toMatchObject({ art: 'ueberschrift', ebene: 1, anker: 'erstes-kapitel' });
    expect(h2).toMatchObject({ art: 'ueberschrift', ebene: 2, anker: 'zweites' });
    const links = inlines([absatz]).filter((t) => t.art === 'link');
    expect(links).toEqual([
      expect.objectContaining({ anker: 'zweites' }),
      expect.objectContaining({ adresse: 'https://example.org' }),
    ]);
    const text = inlines([absatz]).filter((t) => t.art === 'text').map((t) => (t.art === 'text' ? t.text : '')).join('');
    expect(text).toContain('weg');
    expect(text).toContain('Andere Seite');
    expect(JSON.stringify(auftrag.dokument)).not.toMatch(/127\.0\.0\.1|localhost/);
  });

  it('gibt Aufklappern mit Überschrift als Titel Ebene und Anker in Dokumentreihenfolge', async () => {
    const md = [
      '<details>',
      '  <summary><h2>Plan</h2></summary>',
      '',
      '## Plan',
      '',
      '</details>',
      '',
      '<details>',
      '  <summary>Schlicht</summary>',
      '',
      'Zu [Inhalt](#plan-1) und [Titel](#plan).',
      '',
      '</details>',
      '',
    ].join('\n');
    const { auftrag } = await aufbereiten(md);
    const [mitUeberschrift, schlicht] = auftrag.dokument.bloecke;
    // Wie im Editor: der Titel zählt vor der Überschrift in seinem Inhalt.
    expect(mitUeberschrift).toMatchObject({ art: 'aufklapper', ebene: 2, anker: 'plan' });
    expect(alleBloecke([mitUeberschrift])[1]).toMatchObject({ art: 'ueberschrift', anker: 'plan-1' });
    expect(schlicht).toMatchObject({ art: 'aufklapper', ebene: null, anker: null });
    expect(inlines([schlicht]).filter((t) => t.art === 'link')).toEqual([
      expect.objectContaining({ anker: 'plan-1' }),
      expect.objectContaining({ anker: 'plan' }),
    ]);
  });

  it('macht aus Fußnoten-Rohblöcken Fußnoten an der ersten Marke, weitere Marken verweisen darauf', async () => {
    const { auftrag } = await aufbereiten('Eins[^a] und zwei[^a].\n\n[^a]: Text mit **fett**.\n');
    expect(auftrag.dokument.bloecke).toHaveLength(1);
    const noten = inlines(auftrag.dokument.bloecke).filter((t) => t.art === 'fussnote');
    expect(noten.map((n) => n.art === 'fussnote' && n.erste)).toEqual([true, false]);
    const erste = noten[0];
    expect(erste.art === 'fussnote' && erste.inhalt.some((t) => t.art === 'text' && t.s?.includes('fett'))).toBe(true);
  });

  it('übersetzt Formeln in eigene Dateien mit Alternativtext und meldet den Ersatztext', async () => {
    const { auftrag, bericht } = await aufbereiten('Im Text $a^2$.\n\n$$\n\\frac{1}{x}\n$$\n');
    const formeln = [...alleBloecke(auftrag.dokument.bloecke), ...inlines(auftrag.dokument.bloecke)].filter((b): b is Formel => b.art === 'formel');
    expect(formeln.map((f) => f.block).sort()).toEqual([false, true]);
    const datei = new TextDecoder().decode(auftrag.anhaenge.get(formeln.find((f) => f.block)!.datei));
    expect(datei).toBe('#set math.equation(alt: "Formel: \\\\frac{1}{x}");$ 1/x $');
    expect(berichtGruppen(bericht).find((g) => g.art === 'formel-alt')?.stellen).toHaveLength(2);
  });

  it('setzt Listen, Aufgaben, Hinweisboxen, Code und Tabellen mit Kopfzeile', async () => {
    const md = [
      '- [x] erledigt\n- [ ] offen',
      '> [!warning] Achtung\n> Text',
      '> [!gibtsnicht]\n> Text',
      '```js\nconst a = 1; // Kommentar\n```',
      '| A | B |\n|---|--:|\n| 1 | 2 |',
    ].join('\n\n');
    const { auftrag } = await aufbereiten(md);
    const [aufgaben, warnung, unbekannt, code, tabelle] = auftrag.dokument.bloecke;
    expect(aufgaben).toMatchObject({ art: 'liste', aufgaben: true, punkte: [{ erledigt: true }, { erledigt: false }] });
    expect(warnung).toMatchObject({ art: 'hinweis', typ: 'warning', titel: 'Achtung', ungeteilt: true });
    expect(unbekannt.art === 'hinweis' || unbekannt.art === 'zitat').toBe(true);
    expect(code.art === 'code' && code.laeufe.some((l) => l.farbe === 'syn-schluessel')).toBe(true);
    expect(code.art === 'code' && code.laeufe.some((l) => l.farbe === 'syn-kommentar' && l.kursiv)).toBe(true);
    expect(tabelle).toMatchObject({ art: 'tabelle', kopfzeilen: 1, spalten: [0, 0] });
    expect(tabelle.art === 'tabelle' && tabelle.zeilen[1][1].ausrichtung).toBe('right');
  });

  it('gibt sehr breiten Tabellen Spaltenanteile, damit nichts über den Rand ragt', async () => {
    const kopf = Array.from({ length: 14 }, (_, i) => `Spalte ${i}`);
    const md = `| ${kopf.join(' | ')} |\n|${kopf.map(() => '---').join('|')}|\n| ${kopf.map((k) => `${k} mit langem Inhalt`).join(' | ')} |`;
    const { auftrag } = await aufbereiten(md);
    const tabelle = auftrag.dokument.bloecke[0];
    expect(tabelle.art === 'tabelle' && tabelle.spalten.every((s) => s > 0)).toBe(true);
    expect(tabelle.art === 'tabelle' && tabelle.schrift).toBeLessThan(1);
  });

  it('setzt Tabellen so klein, dass kurze Wörter in jede Spalte passen (Letter, breite Ränder, 13 pt)', async () => {
    const kopf = Array.from({ length: 14 }, (_, i) => `Spalte ${i}`);
    const md = `| ${kopf.join(' | ')} |\n|${kopf.map(() => '---').join('|')}|\n| ${kopf.map(() => 'Wert 1N lang').join(' | ')} |`;
    const modell = dokumentModell(md, kontext);
    const seitenbild = { ...SEITENBILD_VORGABE, format: 'letter' as const, raender: 'breit' as const, schriftgroesse: 13 };
    const { auftrag } = await druckdokumentAufbereiten(
      { doc: modell.doc, meta: { titel: 'Probe', autoren: [], schlagwoerter: [], beschreibung: null, sprache: 'de' }, seitenbild, schriftart: 'serif' },
      umgebung(),
    );
    modell.freigeben();
    const tabelle = auftrag.dokument.bloecke[0];
    // Je Spalte 5 Zeichen zu 0,6 em und 1 em Innenabstand: 14 * 4 em in 413,6 pt bei 13 pt ergibt die Untergrenze 0,6.
    expect(tabelle.art === 'tabelle' && tabelle.schrift).toBe(0.6);
  });

  it('lädt Bilder als Datei, vergibt Ersatztexte und meldet fremde und fehlende Bilder', async () => {
    const { auftrag, bericht } = await aufbereiten('![](assets/bild.png)\n\n![Netz](https://example.org/a.png)\n\n![Fehlt](assets/fehlt.png)\n');
    const [bild, netz, fehlt] = auftrag.dokument.bloecke;
    expect(bild).toMatchObject({ art: 'abbildung', alt: 'bild.png' });
    expect(auftrag.anhaenge.get(bild.art === 'abbildung' ? bild.datei : '')).toEqual(PNG_1x1);
    expect(netz).toMatchObject({ art: 'platzhalter', adresse: 'https://example.org/a.png' });
    expect(fehlt).toMatchObject({ art: 'platzhalter' });
    expect(berichtGruppen(bericht).map((g) => g.art)).toEqual(['bild-fehlt', 'bild-extern', 'alt-ersatz']);
  });

  it('setzt Karten aus eigenen Diensten als Bild mit Titel und Adresse, ohne Bild als Verweis', async () => {
    // Kopf eines 640 px breiten Bildes, wie die Ablage es für Karten führt.
    const breit = PNG_1x1.slice();
    breit.set([0, 0, 2, 128], 16);
    const karten: Record<string, { titel: string; dienst: string; bild: Uint8Array | null }> = {
      'https://tube.attrappe/watch/abc': { titel: 'Vortrag im Garten', dienst: 'Videoarchiv', bild: breit },
      'https://wolke.attrappe/dateien/Bericht.pdf': { titel: 'Bericht.pdf', dienst: 'Cloud', bild: null },
    };
    const markdown = [
      '[Vortrag](https://tube.attrappe/watch/abc) <!-- kt:vorschau -->',
      '[Bericht](https://wolke.attrappe/dateien/Bericht.pdf) <!-- kt:vorschau -->',
      '[Fremde Seite](https://example.org/) <!-- kt:vorschau -->',
      '[Ohne Karte](https://tube.attrappe/watch/abc)',
    ].join('\n\n');
    const { auftrag, bericht } = await aufbereiten(markdown, { dienstkarte: async (adresse) => karten[adresse] ?? null });
    const [video, datei, fremd, link] = auftrag.dokument.bloecke;
    expect(video).toEqual({
      art: 'abbildung', datei: expect.any(String), alt: 'Videoarchiv: Vortrag im Garten', breite: 40, ausrichtung: 'left',
      unterschrift: 'Vortrag im Garten', verweis: 'https://tube.attrappe/watch/abc',
    });
    expect(auftrag.anhaenge.get(video.art === 'abbildung' ? video.datei : '')).toEqual(breit);
    expect(datei).toEqual({ art: 'platzhalter', text: 'Cloud: Bericht.pdf', adresse: 'https://wolke.attrappe/dateien/Bericht.pdf' });
    // Linkvorschau einer fremden Seite und ein Link ohne Schalter bleiben Absätze mit Link.
    expect([fremd.art, link.art]).toEqual(['absatz', 'absatz']);
    expect(berichtGruppen(bericht)).toEqual([]);

    // Ohne die Fähigkeit (andere Hülle) bleibt auch die Dienstadresse ein Link.
    const ohne = await aufbereiten(markdown);
    expect(ohne.auftrag.dokument.bloecke.map((b) => b.art)).toEqual(['absatz', 'absatz', 'absatz', 'absatz']);
  });

  it('übernimmt die gewählte Größe eines Bildes: Prozent aus dem Titel, Pixel aus <img width>', async () => {
    const { auftrag } = await aufbereiten(
      '![a](assets/bild.png "width=50; align=right")\n\n<img src="assets/bild.png" alt="b" width="170">\n\n<img src="assets/bild.png" alt="c" width="2000px">\n\n![d](assets/bild.png)\n',
    );
    const breiten = auftrag.dokument.bloecke.map((b) => (b.art === 'abbildung' ? [b.breite, b.ausrichtung] : b.art));
    // 170 px sind 127,5 pt von 357,2 pt Satzbreite (A4, 126 mm); 2000 px endet an der Satzbreite; ohne Angabe 1 px des Bildes.
    expect(breiten).toEqual([[50, 'right'], [35.7, 'center'], [100, 'center'], [0.2, 'center']]);
  });

  it('setzt Diagramme als Vektor und mit Fehler als Quelltext samt Bericht', async () => {
    const gut = await aufbereiten('```mermaid\nflowchart TD\n  A --> B\n```\n');
    expect(gut.auftrag.dokument.bloecke[0]).toMatchObject({ art: 'abbildung', alt: 'Diagramm: flowchart TD' });
    const schlecht = await aufbereiten('```mermaid\nflowchart TD\n  A -->\n```\n', { diagramm: async () => null });
    expect(schlecht.auftrag.dokument.bloecke[0]).toMatchObject({ art: 'quelltext' });
    expect(schlecht.bericht.eintraege[0]).toEqual({ art: 'diagramm-fehler', stelle: 'flowchart TD' });
  });

  it('zeichnet Diagramme in Satzbreite und meldet zu stark verkleinerte', async () => {
    let breite = 0;
    const schmal = await aufbereiten('```mermaid\ngantt\n  title Plan\n```\n', {
      diagramm: async (_code, breitePx) => {
        breite = breitePx;
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><text>Knoten</text></svg>';
      },
    });
    // A4, Ränder normal (Buchrand), 11 pt: 126 mm Satzbreite, ein Pixel des Zeichners ist 0,75 * 11/12 pt.
    expect(breite).toBeCloseTo(((126 * 72) / 25.4) / (0.75 * (11 / 12)), 1);
    expect(schmal.bericht.eintraege).toEqual([]);
    const breit = await aufbereiten('```mermaid\nflowchart LR\n  accTitle: Ablauf\n```\n', {
      diagramm: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3000 60"><text>Knoten</text></svg>',
    });
    expect(breit.bericht.eintraege).toEqual([{ art: 'diagramm-klein', stelle: 'flowchart LR' }]);
  });

  it('meldet unbekannte Blöcke und setzt sie als Quelltext', async () => {
    const { auftrag, bericht } = await aufbereiten('<section class="x">Fremd</section>\n');
    expect(auftrag.dokument.bloecke[0]).toMatchObject({ art: 'quelltext' });
    expect(bericht.eintraege.map((e) => e.art)).toEqual(['quelltext']);
  });
});

describe('Grafiken und Raster', () => {
  it('macht HTML-Beschriftungen zu SVG-Text und gibt der Grafik feste Maße', () => {
    const svg = svgFuerSatz('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="100%"><foreignObject x="0" y="0" width="200" height="100"><div xmlns="http://www.w3.org/1999/xhtml">Erste<br/>Zweite</div></foreignObject></svg>');
    const text = new TextDecoder().decode(svg?.daten);
    expect(svg).toMatchObject({ breitePx: 200, hoehePx: 100, aufgeloest: 1, schriften: [] });
    expect(text).not.toContain('foreignObject');
    expect(text).toContain('<tspan');
    expect(text).toMatch(/width="200"/);
  });

  it('nimmt bei einer Weiche den SVG-Ersatz und erkennt eigene Schriften', () => {
    const svg = svgFuerSatz('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><style>@font-face{font-family:X;src:url(a.woff2)}</style><switch><foreignObject/><text>Ersatz</text></switch></svg>');
    expect(svg).toMatchObject({ aufgeloest: 0, schriften: [{ familie: 'X', format: 'woff2', daten: null }] });
    expect(new TextDecoder().decode(svg?.daten)).toContain('Ersatz');
  });

  it('entfernt Schatten (der Satz würde sie rastern) und lässt andere Filter stehen', () => {
    const svg = svgFuerSatz(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><style>.a{filter:drop-shadow(1px 2px 2px #999);fill:red}</style>' +
        '<defs><filter id="s"><feDropShadow dx="4"/></filter><filter id="w"><feGaussianBlur stdDeviation="2"/></filter></defs>' +
        '<rect filter="url(#s)" width="5" height="5"/><rect filter="url(#w)" style="filter: drop-shadow(0 0 1px red); opacity: 1" width="5" height="5"/></svg>',
    );
    const text = new TextDecoder().decode(svg?.daten);
    expect(text).not.toContain('feDropShadow');
    expect(text).not.toContain('url(#s)');
    expect(text).not.toContain('drop-shadow');
    expect(text).toContain('feGaussianBlur');
    expect(text).toContain('url(#w)');
    expect(text).toContain('fill:red');
  });

  it('liest Format und Breite aus dem Kopf von Rasterbildern', () => {
    expect(rasterKopf(PNG_1x1)).toEqual({ format: 'png', breite: 1 });
    expect(rasterKopf(new TextEncoder().encode('kein Bild, sondern Text mit mehr als 32 Zeichen'))).toBeNull();
  });

  it('schreibt Zeichenketten in der Schreibweise des Satzes', () => {
    expect(satzText('a"b\\c\nd\u0001')).toBe('"a\\"b\\\\c\\nd\\u{1}"');
    expect(formelDatei('x^2', 'Formel', false)).toBe('#set math.equation(alt: "Formel");$x^2$');
  });
});

describe('Zeichenabdeckung', () => {
  const barlow = zeichentabelle(new Uint8Array(readFileSync('node_modules/@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf')))!;
  const mono = zeichentabelle(new Uint8Array(readFileSync('node_modules/@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf')))!;

  it('liest die Zeichentabelle der mitgelieferten Schriften', () => {
    for (const z of 'aäöüßčłő€≤„“–') expect(barlow(z.codePointAt(0)!)).toBe(true);
    expect(barlow('→'.codePointAt(0)!)).toBe(false);
    expect(mono('→'.codePointAt(0)!)).toBe(true);
  });

  it('trennt Ersatzschrift und fehlende Zeichen und setzt für Fehlendes einen Kasten', () => {
    const ersatz = (c: number) => c === 0x2192 || c === 0x25a1;
    const abdeckung = abdeckungPruefen({ text: ['ä → 🙂­'], code: ['→'] }, { text: barlow, code: mono, ersatz });
    expect(abdeckung).toEqual({ ersatz: ['→'], fehlt: ['🙂'] });
    const dok = { meta: { titel: 'T 🙂' }, bloecke: [{ art: 'absatz', ausrichtung: null, inhalt: [{ art: 'text', text: 'Hallo 🙂️!' }] }] };
    fehlendeErsetzen(dok as never, abdeckung.fehlt);
    expect(JSON.stringify(dok)).toBe(JSON.stringify({ meta: { titel: `T ${KASTEN}` }, bloecke: [{ art: 'absatz', ausrichtung: null, inhalt: [{ art: 'text', text: `Hallo ${KASTEN}!` }] }] }));
  });
});

describe('Satzlauf mit Ersatzwegen', () => {
  const lauf: PdfLauf = { signal: new AbortController().signal, fortschritt: () => undefined };

  async function auftragMitFormeln(): Promise<Druckauftrag> {
    return (await aufbereiten('Gut $a$ und kaputt $\\color{red}{x}$.\n')).auftrag;
  }

  function setzer(antworten: ((dateien: Map<string, string | Uint8Array>, normen: readonly string[]) => { pdf: Uint8Array | null; fehler: { pfad: string; meldung: string }[] })): Setzer & { laeufe: string[][] } {
    const laeufe: string[][] = [];
    return {
      laeufe,
      abdeckung: async () => ({ ersatz: [], fehlt: [] }),
      setzen: async (dateien, normen) => {
        laeufe.push([...normen]);
        expect(dateien.has(HAUPTDATEI) && dateien.has(DOKUMENTDATEI)).toBe(true);
        return antworten(dateien, normen);
      },
    };
  }

  it('setzt eine abgelehnte Formel als Quelltext und meldet sie', async () => {
    const auftrag = await auftragMitFormeln();
    const kaputt = inlines(auftrag.dokument.bloecke).filter((t): t is Formel => t.art === 'formel')[1];
    const s = setzer((dateien) => {
      const dok = JSON.parse(String(dateien.get(DOKUMENTDATEI)));
      const ersetzt = JSON.stringify(dok).includes('"ersatz":true');
      return ersetzt ? { pdf: new Uint8Array([1]), fehler: [] } : { pdf: null, fehler: [{ pfad: kaputt.datei, meldung: 'unknown variable: color' }] };
    });
    const ergebnis = await setzenMitErsatz(auftrag, s, ['ua-1'], lauf);
    expect(ergebnis.bericht.eintraege).toEqual([{ art: 'formel-ersatz', stelle: '\\color{red}{x}' }]);
    expect(s.laeufe).toEqual([['ua-1'], ['ua-1']]);
    // Der Auftrag selbst bleibt unverändert.
    expect(JSON.stringify(auftrag.dokument)).not.toContain('"ersatz":true');
  });

  it('setzt ohne Norm, wenn die barrierefreie Norm scheitert, und meldet das', async () => {
    const s = setzer((_d, normen) => (normen.length ? { pdf: null, fehler: [{ pfad: '', meldung: 'PDF/UA-1 error: missing alt text' }] } : { pdf: new Uint8Array([1]), fehler: [] }));
    const ergebnis = await setzenMitErsatz(await auftragMitFormeln(), s, ['ua-1'], lauf);
    expect(s.laeufe).toEqual([['ua-1'], []]);
    expect(ergebnis.bericht.eintraege).toEqual([{ art: 'norm', stelle: 'PDF/UA-1 error: missing alt text' }]);
  });

  it('wirft einen Satzfehler mit der Meldung, wenn kein Ersatzweg hilft', async () => {
    const s = setzer(() => ({ pdf: null, fehler: [{ pfad: '/main.typ', meldung: 'kaputt' }] }));
    await expect(setzenMitErsatz(await auftragMitFormeln(), s, [], lauf)).rejects.toEqual(new SatzFehler(['/main.typ: kaputt']));
  });

  it('wählt den ersten verfügbaren Erzeuger, dessen Grenze der Auftrag einhält', async () => {
    const auftrag = await auftragMitFormeln();
    const umfang = auftragsUmfang(auftrag);
    const erzeuger = (grenze: number | null, verfuegbar = true) => ({ grenze: () => grenze, verfuegbar: async () => verfuegbar }) as unknown as PdfErzeuger;
    const klein = erzeuger(umfang - 1);
    const fehlt = erzeuger(null, false);
    const gross = erzeuger(umfang);
    expect(await erzeugerWaehlen([klein, fehlt, gross], umfang)).toBe(gross);
    expect(await erzeugerWaehlen([klein], umfang)).toBeNull();
  });

  it('sammelt die Texte nach Rolle für die Prüfung der Zeichen', async () => {
    const { auftrag } = await aufbereiten('Text mit `code` und *mehr*.\n\n```\nblock\n```\n');
    const texte = rollentexte(auftrag.dokument);
    expect(texte.code).toEqual(['code', 'block']);
    expect(texte.text).toEqual(expect.arrayContaining(['Text mit ', 'mehr']));
  });
});
