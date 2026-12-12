/**
 * PDF-Export Stufe 2 und 3: Glossar mit Rückverweis, Alternativtexte für Formeln, Diagramme und Grafiken,
 * Schriften aus Grafiken, Ersatzweg je Norm, Satzpaket für App und Sync-Dienst, Wahl des Satzorts je Plattform.
 * Ohne Satzkern; den echten Satz prüfen pdf-satz.test.ts, `cargo test` und `pytest`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dokumentModell } from '../src/editor/modell';
import { SEITENBILD_VORGABE } from '../src/kern/seitenbild';
import { druckdokumentAufbereiten, type AufbereitungsUmgebung } from '../src/pdf/aufbereiten';
import { eingebetteteSchriften } from '../src/pdf/aufbereiten/grafik';
import { diagrammTitel, familieUmbenennen } from '../src/pdf/aufbereiten/medien';
import { auftragsUmfang, type Norm, type PdfLauf } from '../src/pdf/erzeuger';
import { PaketSetzer } from '../src/pdf/erzeuger/paket-setzer';
import { TypstDienstErzeuger } from '../src/pdf/erzeuger/typst-dienst';
import { TypstTauriErzeuger } from '../src/pdf/erzeuger/typst-tauri';
import type { Block, Formel, Inline, Verweis } from '../src/pdf/modell';
import { PAKET_KENNUNG, paketBauen, satzFehlerAus, satzlaufLesen } from '../src/pdf/paketformat';
import { normenDerMeldung, setzenMitErsatz, type Setzer } from '../src/pdf/satz';
import { schriftFamilien } from '../src/pdf/schriftinfo';
import { moeglicheOrte, reihenfolge } from '../src/pdf/wahl';
import { kontext } from './bloecke-hilfe';

const BARLOW = new Uint8Array(readFileSync('node_modules/@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf'));
const lauf: PdfLauf = { signal: new AbortController().signal, fortschritt: () => undefined };

function umgebung(teile: Partial<AufbereitungsUmgebung> = {}): AufbereitungsUmgebung {
  return {
    anhangLesen: async () => null,
    verweis: (href, wiki) => (wiki ? null : /^https?:/.test(href) ? href : null),
    diagramm: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><text x="5" y="20">Knoten</text></svg>',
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

function verweise(bloecke: Block[]): Verweis[] {
  const tief = (teile: Inline[]): Verweis[] => teile.flatMap((t) => (t.art === 'link' ? [t, ...tief(t.inhalt)] : []));
  return bloecke.flatMap((b) => (b.art === 'absatz' || b.art === 'ueberschrift' ? tief(b.inhalt) : []));
}

function formeln(bloecke: Block[]): Formel[] {
  return bloecke.flatMap((b) => (b.art === 'formel' ? [b] : b.art === 'absatz' ? b.inhalt.filter((t): t is Formel => t.art === 'formel') : []));
}

const BEGRIFFE: Record<string, { name: string; beschreibung: string }> = {
  satzspiegel: { name: 'Satzspiegel', beschreibung: 'Fläche des Textes, siehe [[Rand]].' },
  rand: { name: 'Rand', beschreibung: '' },
};
const begriff = (href: string) => BEGRIFFE[href.toLowerCase()] ?? null;

describe('Glossar mit Rückverweis', () => {
  it('sammelt Begriffe aus Wiki-Links, auch aus Beschreibungen, nach Namen sortiert, jeden einmal', async () => {
    const { auftrag } = await aufbereiten('Der [[Satzspiegel]] und noch einmal [[satzspiegel]], dazu [[Andere Seite]].\n', { begriff });
    const glossar = auftrag.dokument.glossar;
    expect(glossar.map((g) => g.name)).toEqual(['Rand', 'Satzspiegel']);
    const satzspiegel = glossar.find((g) => g.name === 'Satzspiegel')!;
    expect(JSON.stringify(satzspiegel.beschreibung)).toContain('Fläche des Textes');
    // Beide Fundstellen verweisen auf denselben Eintrag; "Andere Seite" ist kein Begriff und bleibt Text.
    const links = verweise(auftrag.dokument.bloecke);
    expect(links).toHaveLength(2);
    expect(new Set(links.map((l) => l.begriff))).toEqual(new Set([satzspiegel.id]));
    // Verweis in der Beschreibung zeigt auf den Eintrag "Rand".
    const rand = glossar.find((g) => g.name === 'Rand')!;
    expect(satzspiegel.beschreibung.some((t) => t.art === 'link' && t.begriff === rand.id)).toBe(true);
  });

  it('Gegenprobe: ohne Begriffe (oder ohne die Fähigkeit) gibt es kein Glossar', async () => {
    expect((await aufbereiten('Der [[Satzspiegel]].\n')).auftrag.dokument.glossar).toEqual([]);
    expect((await aufbereiten('Der [[Satzspiegel]].\n', { begriff: () => null })).auftrag.dokument.glossar).toEqual([]);
  });

  it('springt bei einem Begriff mit Ziel in der Seite dorthin und bleibt Fundstelle', async () => {
    const { auftrag } = await aufbereiten('# Ziel\n\n[[Satzspiegel]]\n', { begriff, verweis: (_h, wiki) => (wiki ? '#ziel' : null) });
    const [link] = verweise(auftrag.dokument.bloecke);
    expect(link).toMatchObject({ anker: 'ziel', begriff: auftrag.dokument.glossar.find((g) => g.name === 'Satzspiegel')!.id });
  });
});

describe('Alternativtexte', () => {
  it('nimmt für Formeln den deutschen Sprachtext und meldet nichts', async () => {
    const { auftrag, bericht } = await aufbereiten('Es gilt $a^2$.\n', { formelSprache: async () => 'a hoch 2' });
    const [formel] = formeln(auftrag.dokument.bloecke);
    expect(formel.alt).toBe('Formel: a hoch 2');
    expect(new TextDecoder().decode(auftrag.anhaenge.get(formel.datei))).toContain('alt: "Formel: a hoch 2"');
    expect(bericht.eintraege.filter((e) => e.art === 'formel-alt')).toEqual([]);
  });

  it('Gegenprobe: ohne Sprachtext dient der Quelltext, mit Eintrag im Bericht', async () => {
    for (const formelSprache of [undefined, async () => null, async () => Promise.reject(new Error('kaputt'))]) {
      const { auftrag, bericht } = await aufbereiten('Es gilt $a^2$.\n', { formelSprache });
      expect(formeln(auftrag.dokument.bloecke)[0].alt).toBe('Formel: a^2');
      expect(bericht.eintraege).toContainEqual({ art: 'formel-alt', stelle: 'a^2' });
    }
  });

  it('liest den Titel eines Diagramms in der Reihenfolge Beschreibung, Titel, sichtbarer Titel', () => {
    expect(diagrammTitel('flowchart LR\n  accTitle: Kurz\n  accDescr: Lange Beschreibung\n  A-->B')).toBe('Lange Beschreibung');
    expect(diagrammTitel('flowchart LR\n  accDescr {\n    Zwei\n    Zeilen\n  }\n')).toBe('Zwei Zeilen');
    expect(diagrammTitel('sequenceDiagram\n  accTitle: Anmeldung\n')).toBe('Anmeldung');
    expect(diagrammTitel('---\ntitle: "Mit Kopf"\n---\nflowchart TD\n')).toBe('Mit Kopf');
    expect(diagrammTitel('pie title Haustiere\n  "Hund" : 3')).toBeNull();
    expect(diagrammTitel('gantt\n  title Plan 2027\n')).toBe('Plan 2027');
    expect(diagrammTitel('flowchart TD\n  A-->B')).toBeNull();
  });

  it('gibt Diagrammen den Titel als Alternativtext; ohne Titel Ersatztext mit Bericht', async () => {
    const mit = await aufbereiten('```mermaid\nflowchart TD\n  accTitle: Bestellung\n  A-->B\n```\n');
    expect(mit.auftrag.dokument.bloecke[0]).toMatchObject({ art: 'abbildung', alt: 'Diagramm: Bestellung' });
    expect(mit.bericht.eintraege.filter((e) => e.art === 'alt-ersatz')).toEqual([]);
    const ohne = await aufbereiten('```mermaid\nflowchart TD\n  A-->B\n```\n');
    expect(ohne.auftrag.dokument.bloecke[0]).toMatchObject({ art: 'abbildung', alt: 'Diagramm: flowchart TD' });
    expect(ohne.bericht.eintraege).toContainEqual({ art: 'alt-ersatz', stelle: 'flowchart TD' });
  });

  it('gibt SVG-Grafiken ihren Titel; ohne Titel Ersatztext mit Bericht', async () => {
    const mit = await aufbereiten('```svg\n<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><title>Logo</title></svg>\n```\n');
    expect(mit.auftrag.dokument.bloecke[0]).toMatchObject({ alt: 'Grafik: Logo' });
    expect(mit.bericht.eintraege).toEqual([]);
    const ohne = await aufbereiten('```svg\n<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect/></svg>\n```\n');
    expect(ohne.auftrag.dokument.bloecke[0]).toMatchObject({ alt: 'Grafik' });
    expect(ohne.bericht.eintraege).toContainEqual({ art: 'alt-ersatz', stelle: 'Grafik' });
  });
});

function base64(daten: Uint8Array): string {
  let text = '';
  for (const b of daten) text += String.fromCharCode(b);
  return btoa(text);
}

function skizze(familie: string, mime: string, daten: Uint8Array): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><style>@font-face { font-family: ${familie}; src: url(data:${mime};base64,${base64(daten)}); }</style>` +
    `<text x="5" y="25" font-family="${familie}, Xiaolai, Segoe UI Emoji">Hallo</text></svg>`;
}

describe('Schriften aus Grafiken', () => {
  it('liest Familie und Daten aus @font-face, auch Schriften im Netz (ohne Daten)', () => {
    const [eingebettet, netz] = eingebetteteSchriften(
      `@font-face { font-family: "Excalifont"; src: url(data:font/woff2;base64,d09GMg==); } @font-face{font-family:Fern;src:url(https://x/y.woff2)}`,
    );
    expect(eingebettet).toEqual({ familie: 'Excalifont', format: 'woff2', daten: new Uint8Array([0x77, 0x4f, 0x46, 0x32]) });
    expect(netz).toEqual({ familie: 'Fern', format: 'woff2', daten: null });
  });

  it('liest die Familiennamen einer Schrift aus ihrer Namenstabelle', () => {
    expect(schriftFamilien(BARLOW)).toContain('Barlow');
    expect(schriftFamilien(new Uint8Array(16))).toEqual([]);
  });

  it('nimmt eingebettete Schriften in den Auftrag, gleiche einmal, und meldet nichts', async () => {
    const svg = skizze('Barlow', 'font/ttf', BARLOW);
    const { auftrag, bericht } = await aufbereiten(`\`\`\`svg\n${svg}\n\`\`\`\n\n\`\`\`svg\n${svg}\n\`\`\`\n`);
    expect(auftrag.schriften).toHaveLength(1);
    expect(auftrag.schriften[0]).toEqual(BARLOW);
    expect(bericht.eintraege.filter((e) => e.art === 'schrift-ersetzt')).toEqual([]);
    expect(auftragsUmfang(auftrag)).toBeGreaterThan(BARLOW.length);
  });

  it('wandelt WOFF2 über die Umgebung; Gegenprobe ohne Wandler: Bericht, keine Schrift', async () => {
    const svg = skizze('Barlow', 'font/woff2', new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2]));
    const mit = await aufbereiten(`\`\`\`svg\n${svg}\n\`\`\`\n`, { schriftWandeln: async () => BARLOW });
    expect(mit.auftrag.schriften).toEqual([BARLOW]);
    expect(mit.bericht.eintraege.filter((e) => e.art === 'schrift-ersetzt')).toEqual([]);
    const ohne = await aufbereiten(`\`\`\`svg\n${svg}\n\`\`\`\n`);
    expect(ohne.auftrag.schriften).toEqual([]);
    expect(ohne.bericht.eintraege).toContainEqual({ art: 'schrift-ersetzt', stelle: 'Grafik' });
  });

  it('nennt eine Schrift in der Grafik um, wenn ihr eigener Name anders lautet', async () => {
    const { auftrag } = await aufbereiten(`\`\`\`svg\n${skizze('Handschrift1', 'font/ttf', BARLOW)}\n\`\`\`\n`);
    const datei = (auftrag.dokument.bloecke[0] as { datei: string }).datei;
    const text = new TextDecoder().decode(auftrag.anhaenge.get(datei));
    expect(text).toMatch(/font-family="'Barlow', Xiaolai, Segoe UI Emoji"/);
    expect(familieUmbenennen('<text style="font-family: X, Y">', 'X', 'Z')).toBe(`<text style="font-family: 'Z', Y">`);
    expect(familieUmbenennen('<text font-family="XY">', 'X', 'Z')).toBe('<text font-family="XY">');
  });
});

describe('Ersatzweg je Norm', () => {
  it('erkennt, an welcher Norm eine Meldung scheitert', () => {
    const beide: Norm[] = ['ua-1', 'a-2a'];
    expect(normenDerMeldung('PDF/UA-1 error: missing alt text', beide)).toEqual(['ua-1']);
    expect(normenDerMeldung('PDF/A-2a error: missing alt text', beide)).toEqual(['a-2a']);
    expect(normenDerMeldung('PDF/A-2 error: transparency', beide)).toEqual(['a-2a']);
    expect(normenDerMeldung('PDF/A-3b error: unklar', beide)).toEqual(beide);
    expect(normenDerMeldung('PDF/X-4 error', beide)).toEqual([]);
    expect(normenDerMeldung('unknown variable', beide)).toEqual([]);
  });

  it('lässt nur die gescheiterte Norm weg und nennt die erreichten', async () => {
    const laeufe: string[][] = [];
    const setzer: Setzer = {
      abdeckung: async () => ({ ersatz: [], fehlt: [] }),
      setzen: async (_d, normen) => {
        laeufe.push([...normen]);
        return normen.includes('a-2a') ? { pdf: null, fehler: [{ pfad: '', meldung: 'PDF/A-2a error: x' }] } : { pdf: new Uint8Array([1]), fehler: [] };
      },
    };
    const { auftrag } = await aufbereiten('Text\n');
    const ergebnis = await setzenMitErsatz(auftrag, setzer, ['ua-1', 'a-2a'], lauf);
    expect(laeufe).toEqual([['ua-1', 'a-2a'], ['ua-1']]);
    expect(ergebnis.normen).toEqual(['ua-1']);
    expect(ergebnis.bericht.eintraege).toEqual([{ art: 'norm', stelle: 'PDF/A-2a error: x' }]);
  });
});

/** Liest ein Paket so, wie App und Dienst es lesen. */
function paketLesen(paket: Uint8Array) {
  const kennung = new TextDecoder().decode(paket.subarray(0, 4));
  const laenge = new DataView(paket.buffer, paket.byteOffset).getUint32(4, true);
  const kopf = JSON.parse(new TextDecoder().decode(paket.subarray(8, 8 + laenge)));
  let zeiger = 8 + laenge;
  const nehmen = (n: number) => paket.slice(zeiger, (zeiger += n));
  const dateien = kopf.dateien.map((d: { pfad: string; laenge: number }) => [d.pfad, new TextDecoder().decode(nehmen(d.laenge))]);
  const schriften = kopf.schriften.map((n: number) => nehmen(n));
  return { kennung, kopf, dateien, schriften, rest: paket.length - zeiger };
}

describe('Satzpaket für App und Sync-Dienst', () => {
  it('packt Dateien, Schriften und Normen in ein Stück, das sich genau so wieder lesen lässt', () => {
    const paket = paketBauen(new Map<string, string | Uint8Array>([['/main.typ', 'Hallo Ä'], ['/a.json', new TextEncoder().encode('{}')]]), [new Uint8Array([9, 8])], ['ua-1', 'a-2a']);
    const gelesen = paketLesen(paket);
    expect(gelesen.kennung).toBe(PAKET_KENNUNG);
    expect(gelesen.kopf).toMatchObject({ fassung: 1, normen: ['ua-1', 'a-2a'] });
    expect(gelesen.dateien).toEqual([['/main.typ', 'Hallo Ä'], ['/a.json', '{}']]);
    expect(gelesen.schriften).toEqual([new Uint8Array([9, 8])]);
    expect(gelesen.rest).toBe(0);
  });

  it('liest die Antworten von App und Dienst', () => {
    expect(satzlaufLesen(new Uint8Array([1, 37, 80]))).toEqual({ pdf: new Uint8Array([37, 80]), fehler: [] });
    const fehler = new Uint8Array([0, ...new TextEncoder().encode('[{"pfad":"/f.typ","meldung":"kaputt"}]')]);
    expect(satzlaufLesen(fehler)).toEqual({ pdf: null, fehler: [{ pfad: '/f.typ', meldung: 'kaputt' }] });
    expect(satzlaufLesen(new Uint8Array([0, 123])).fehler[0].meldung).toBe('unlesbare Antwort');
    expect(satzFehlerAus({ fehler: [{ pfad: '', meldung: 'x' }] })).toEqual([{ pfad: '', meldung: 'x' }]);
  });

  it('schickt jede Schrift einmal mit und prüft die Zeichen vor dem Versand', async () => {
    const pakete: Uint8Array[] = [];
    const setzer = new PaketSetzer(async (paket) => (pakete.push(paket), { pdf: new Uint8Array([1]), fehler: [] }), { text: [BARLOW], code: [BARLOW], ersatz: [BARLOW] }, [BARLOW]);
    expect(await setzer.abdeckung({ text: ['Ärger č 漢'], code: [] })).toEqual({ ersatz: [], fehlt: ['漢'] });
    await setzer.setzen(new Map([['/main.typ', 'x']]), ['ua-1'], lauf);
    expect(paketLesen(pakete[0]).schriften).toHaveLength(1);
  });

  it('App und Dienst bieten beide Normen; Gegenprobe: außerhalb der App, Dienst nicht bereit', async () => {
    expect(new TypstTauriErzeuger(async () => new Uint8Array()).normen).toEqual(['ua-1', 'a-2a']);
    expect(await new TypstTauriErzeuger(null).verfuegbar()).toBe(false);
    expect(await new TypstTauriErzeuger(async () => new Uint8Array()).verfuegbar()).toBe(true);
    const dienst = (bereit: boolean) => new TypstDienstErzeuger({ bereit: async () => bereit, setzen: async () => ({ pdf: null, fehler: [] }) });
    expect(await dienst(true).verfuegbar()).toBe(true);
    expect(await dienst(false).verfuegbar()).toBe(false);
    expect(dienst(true).grenze()).toBeNull();
  });
});

describe('Wo das PDF gesetzt wird', () => {
  it('folgt der Regel der Plattform', () => {
    expect(reihenfolge('app', 'automatisch')).toEqual(['typst-tauri', 'typst-wasm', 'typst-dienst']);
    expect(reihenfolge('rechner', 'automatisch')).toEqual(['typst-wasm', 'typst-dienst']);
    expect(reihenfolge('mobil', 'automatisch')).toEqual(['typst-dienst', 'typst-wasm']);
  });

  it('stellt die gewählte Umsetzung nach vorn, die anderen bleiben Ersatz', () => {
    expect(reihenfolge('rechner', 'typst-dienst')).toEqual(['typst-dienst', 'typst-wasm']);
    expect(reihenfolge('app', 'typst-wasm')).toEqual(['typst-wasm', 'typst-tauri', 'typst-dienst']);
  });

  it('Gegenprobe: eine Wahl, die es auf der Plattform nicht gibt, zählt nicht', () => {
    expect(reihenfolge('rechner', 'typst-tauri')).toEqual(['typst-wasm', 'typst-dienst']);
    expect(moeglicheOrte('mobil')).not.toContain('typst-tauri');
  });
});
