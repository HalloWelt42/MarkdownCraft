import { describe, expect, it } from 'vitest';
import type { Eintrag } from '../src/ablage/schnittstelle';
import { baueBaum, knotenName, reihenfolgeUmziehen, seitenMeta, titelImVorspannSetzen, vorspannFinden, type BaumOptionen, type SeitenMeta } from '../src/kern/seitenbaum';
import { falten, seiteAnalysieren, SuchIndex } from '../src/kern/suche';
import type { Knoten } from '../src/kern/vertrag';

function eintraege(pfade: string[]): Eintrag[] {
  return pfade.map((p) => {
    const ordner = p.endsWith('/');
    const pfad = ordner ? p.slice(0, -1) : p;
    return { pfad, name: pfad.split('/').pop() as string, art: ordner ? 'ordner' : 'datei', fassung: ordner ? undefined : { geaendert: 1, groesse: 1 } };
  });
}

function baum(pfade: string[], o: Partial<BaumOptionen> = {}, meta: Record<string, SeitenMeta> = {}): Knoten[] {
  return baueBaum(eintraege(pfade), { alleDateien: false, anhangOrdner: 'assets', reihenfolge: {}, meta: (p) => meta[p], ...o });
}

const kurz = (k: Knoten[]): unknown[] => k.map((x) => (x.kinder.length ? [x.titel, kurz(x.kinder)] : x.titel));

describe('Seitenbaum', () => {
  it('Seite.md plus Ordner Seite/ ist eine Seite mit Unterseiten', () => {
    const b = baum(['Projekt.md', 'Projekt/', 'Projekt/Plan.md', 'Projekt/Ziele.md']);
    expect(kurz(b)).toEqual([['Projekt', ['Plan', 'Ziele']]]);
    expect(b[0]).toMatchObject({ id: 'Projekt.md', art: 'seite', datei: 'Projekt.md', ordner: 'Projekt' });
  });

  it('index.md und README.md sind der Text der Ordnerseite', () => {
    const b = baum(['Docs/', 'Docs/README.md', 'Docs/Start.md', 'Wiki/', 'Wiki/index.md', 'Wiki/readme.md']);
    expect(b.map((k) => [k.titel, k.datei, k.kinder.map((c) => c.titel)])).toEqual([
      ['Docs', 'Docs/README.md', ['Start']],
      ['Wiki', 'Wiki/index.md', ['readme']],
    ]);
  });

  it('Ordner ohne passende Datei erscheint als Seite ohne Text', () => {
    const b = baum(['Leer/', 'Notizen/', 'Notizen/a.md']);
    expect(b.map((k) => [k.art, k.titel, k.id, k.datei, k.ordner])).toEqual([
      ['seite', 'Leer', 'Leer', undefined, 'Leer'],
      ['seite', 'Notizen', 'Notizen', undefined, 'Notizen'],
    ]);
    expect(b[1].kinder.map((k) => k.datei)).toEqual(['Notizen/a.md']);
  });

  it('sortiert natürlich und nach gespeicherter Reihenfolge', () => {
    expect(kurz(baum(['Kapitel 10.md', 'Kapitel 2.md', 'kapitel 1.md']))).toEqual(['kapitel 1', 'Kapitel 2', 'Kapitel 10']);
    const b = baum(['a.md', 'b.md', 'c.md', 'O/', 'O/x.md'], { reihenfolge: { '': ['c.md', 'O'] } });
    expect(kurz(b)).toEqual(['c', ['O', ['x']], 'a', 'b']);
    expect(b.map(knotenName)).toEqual(['c.md', 'O', 'a.md', 'b.md']);
  });

  it('nimmt Titel und Symbol aus dem Vorspann', () => {
    const b = baum(['x.md'], {}, { 'x.md': { titel: 'Schöner Titel', symbol: '🚀', schlagwoerter: [] } });
    expect(b[0]).toMatchObject({ titel: 'Schöner Titel', symbol: '🚀' });
  });

  it('zeigt nur Seiten, außer bei alleDateien; Anhangordner und Verborgenes fehlen', () => {
    const pfade = ['a.md', 'b.txt', 'c.markdown', 'bild.png', 'assets/', 'assets/x.png', '.obsidian/', '.obsidian/a.json'];
    expect(kurz(baum(pfade))).toEqual(['a', 'b', 'c']);
    const alle = baum(pfade, { alleDateien: true });
    expect(alle.map((k) => [k.art, k.titel])).toEqual([
      ['seite', 'a'],
      ['ordner', 'assets'],
      ['seite', 'b'],
      ['datei', 'bild.png'],
      ['seite', 'c'],
    ]);
  });

  it('Anhangordner je Seite nach Regel {seite}.assets', () => {
    const b = baum(['x.md', 'x.assets/', 'x.assets/b.png', 'y.assets/'], { anhangOrdner: '{seite}.assets' });
    expect(kurz(b)).toEqual(['x', 'y.assets']);
  });

  it('Reihenfolge zieht bei Umzügen mit', () => {
    const rf = reihenfolgeUmziehen({ '': ['b.md', 'A.md', 'A'], A: ['x.md', 'y.md'] }, (p) => (p === 'A.md' ? 'Neu.md' : p === 'A' ? 'Neu' : p.startsWith('A/') ? p.replace('A/', 'Neu/') : p === 'b.md' ? 'Neu/b.md' : null));
    expect(rf).toEqual({ '': ['Neu.md', 'Neu'], Neu: ['x.md', 'y.md'] });
  });
});

describe('Vorspann', () => {
  it('liest title, icon und tags in allen üblichen Formen', () => {
    expect(seitenMeta('---\ntitle: "Mein: Titel"\nicon: 📘\ntags: [a, "b c"]\n---\nText')).toEqual({ titel: 'Mein: Titel', symbol: '📘', schlagwoerter: ['a', 'b c'] });
    expect(seitenMeta('---\ntags:\n  - eins\n  - zwei\n---\n').schlagwoerter).toEqual(['eins', 'zwei']);
    expect(seitenMeta('---\ntags: eins, zwei\n---\n').schlagwoerter).toEqual(['eins', 'zwei']);
    expect(seitenMeta('# Kein Vorspann').titel).toBeUndefined();
  });

  it('erkennt den Vorspann wie die Markdown-Brücke: mit BOM und CRLF, nicht nach Leerzeile', () => {
    expect(seitenMeta('\uFEFF---\r\ntitle: Mit BOM\r\n---\r\nText').titel).toBe('Mit BOM');
    expect(seitenMeta('---\n\ntitle: Trennlinie\n---\n').titel).toBeUndefined();
    expect(seitenMeta('---\ntitel: Deutsch\n---\n').titel).toBe('Deutsch');
    expect(vorspannFinden('\uFEFF---\r\na: 1\r\n---\r\nText')).toEqual({ text: '---\r\na: 1\r\n---\r\n', start: 1, laenge: 17 });
  });

  it('setzt den Titel wörtlich und lässt den Rest unberührt', () => {
    const text = '---\r\ntitle: Alt\r\ntags: [a]\r\n---\r\nText';
    expect(titelImVorspannSetzen(text, 'Neu')).toBe('---\r\ntitle: Neu\r\ntags: [a]\r\n---\r\nText');
    expect(titelImVorspannSetzen("---\ntitle: 'Alt'\n---\n", "Peter's")).toBe("---\ntitle: 'Peter''s'\n---\n");
    expect(titelImVorspannSetzen('---\ntitle: Alt\n---\n', 'A: B')).toBe('---\ntitle: "A: B"\n---\n');
    expect(titelImVorspannSetzen('Ohne', 'Neu')).toBe('Ohne');
    expect(titelImVorspannSetzen('\uFEFF---\ntitel : Alt\n---\n', 'Neu')).toBe('\uFEFF---\ntitel : Neu\n---\n');
  });
});

describe('Suche', () => {
  function index() {
    const i = new SuchIndex({ ortVon: (p) => (p.includes('/') ? p.split('/')[0] : '') });
    i.setzen('Tiere/Bären.md', '---\ntags: [wald, tiere]\n---\n# Bären\n\nDer Braunbär lebt im Wald.\n\n## Nahrung\n\nBeeren und **Fische** aus dem Fluss.\n');
    i.setzen('Garten.md', '# Garten\n\nIm Garten wachsen Beeren. Siehe [Bären](Tiere/Bären.md) und [[Bären]].\n');
    i.setzen('Straße.md', '---\ntitle: Große Straße\ntags: Stadt\n---\nVerkehr\n');
    return i;
  }

  it('faltet Umlaute', () => {
    expect(falten('Bären Größe Straße')).toBe('baeren groesse strasse');
    expect(falten('Café')).toBe('cafe');
  });

  it('findet mit Umlaut-Faltung, Präfix und unscharf', () => {
    const i = index();
    expect(i.suchen('baeren')[0].pfad).toBe('Tiere/Bären.md');
    expect(i.suchen('Bär')[0].pfad).toBe('Tiere/Bären.md');
    expect(i.suchen('Strasse')[0].titel).toBe('Große Straße');
    expect(i.suchen('Fishe')[0].pfad).toBe('Tiere/Bären.md');
  });

  it('liefert Ausschnitt, Fundstellen und Anker der nächsten Überschrift', () => {
    const t = index().suchen('Fische')[0];
    expect(t.ort).toBe('Tiere');
    expect(t.anker).toBe('nahrung');
    expect(t.ausschnitt).toContain('Fische');
    const [a, b] = t.fundstellen?.[0] ?? [0, 0];
    expect(t.ausschnitt?.slice(a, b)).toBe('Fische');
  });

  it('sucht nach Titel, aktualisiert und entfernt inkrementell', () => {
    const i = index();
    expect(i.nachTitel('gro').map((t) => t.pfad)).toEqual(['Straße.md']);
    i.setzen('Straße.md', '# Nur noch Text\n');
    expect(i.nachTitel('Große')).toEqual([]);
    i.entfernen('Garten.md');
    expect(i.suchen('Garten')).toEqual([]);
    expect(i.nachTitel('').map((t) => t.titel)).toEqual(['Bären', 'Straße']);
  });

  it('Rückverweise und Schlagwörter', () => {
    const i = index();
    expect(i.rueckverweise('Tiere/Bären.md').map((t) => t.pfad)).toEqual(['Garten.md']);
    expect(i.schlagwoerter()).toEqual([
      { name: 'Stadt', anzahl: 1 },
      { name: 'tiere', anzahl: 1 },
      { name: 'wald', anzahl: 1 },
    ]);
  });

  it('MarkdownCraft ohne Markdown-Zeichen', () => {
    const a = seiteAnalysieren('# Titel\n\n> [!note] Hinweis\n> Text mit [Link](x.md) und ==Mark==\n\n- [ ] Aufgabe\n');
    expect(a.klartext).toBe('Titel\n\nHinweis\nText mit Link und Mark\n\nAufgabe\n');
    // Notizen und Zäune der Behälter sind kein Text, der Titel eines Aufklappers schon.
    const neu = seiteAnalysieren(':::details Mehr **dazu** <!-- kt:offen -->\n\n**FERTIG**<!-- kt:status gruen --> und ==m==<!-- kt:mark blau -->\n\n:::\n\n::::spalten gleich\n');
    expect(neu.klartext).toBe('Mehr dazu\n\nFERTIG und m\n\n\n\n\n');
    expect(a.ueberschriften).toEqual([{ ebene: 1, text: 'Titel', anker: 'titel', pos: 0, quelle: 0 }]);
  });
});
