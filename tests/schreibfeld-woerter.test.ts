/** Vorschauwörter des Schreibfelds: aus der Antwort des Dienstes, Korrekturen und fertiger Text. */
import { describe, expect, it } from 'vitest';
import {
  abschnittText, anfuegen, anSchreibmarke, ersetzen, rahmenVerteilen, trennen, unsicher, verbinden, vorschauAus, waehlen, zeileAbtrennen, getrenntesWort, type Erkannt, type VorschauWort,
} from '../src/handschrift/schreiben/woerter';
import { zeilenFuer, ZEILENHOEHE } from '../src/handschrift/schreiben/vorgaben';

let n = 0;
const id = () => `n${++n}`;
const r = (x: number) => ({ x, y: 10, breite: 50, hoehe: 40 });

const ANTWORT: Erkannt = {
  text: 'Hallo Welt\nwie geht',
  zeilen: [
    {
      text: 'Hallo Welt', rahmen: { x: 0, y: 10, breite: 200, hoehe: 40 }, striche: ['a', 'b'], woerter_zugeordnet: true,
      woerter: [
        { text: 'Hallo', rahmen: r(0), striche: ['a'], zuverlaessigkeit: 1, lesarten: { system: 'Hallo', bildmodell: 'Hallo' } },
        { text: 'Welt', rahmen: r(100), striche: ['b'], zuverlaessigkeit: 0.5, lesarten: { system: 'Welt', bildmodell: 'Welf' } },
      ],
    },
    {
      text: 'wie geht', rahmen: { x: 0, y: 80, breite: 300, hoehe: 40 }, striche: ['c'], woerter_zugeordnet: false,
      woerter: [
        { text: 'wie', rahmen: { x: 0, y: 80, breite: 300, hoehe: 40 }, striche: ['c'], zuverlaessigkeit: null, lesarten: { system: 'wie' } },
        { text: 'geht', rahmen: { x: 0, y: 80, breite: 300, hoehe: 40 }, striche: ['c'], zuverlaessigkeit: null },
      ],
    },
  ],
};

function texte(w: VorschauWort[]): string[] {
  return w.map((x) => x.text);
}

describe('Vorschau aus der Antwort', () => {
  it('Wörter mit Zeile, Kandidaten ohne Doppelte, unsichere hervorgehoben', () => {
    const w = vorschauAus(ANTWORT, id);
    expect(texte(w)).toEqual(['Hallo', 'Welt', 'wie', 'geht']);
    expect(w.map((x) => x.zeile)).toEqual([0, 0, 1, 1]);
    expect(w[0].kandidaten).toEqual([]);
    expect(w[1].kandidaten).toEqual(['Welf']);
    expect(unsicher(w[1], 0.8)).toBe(true);
    expect(unsicher(w[0], 0.8)).toBe(false);
    expect(unsicher(w[2], 0.8)).toBe(false);
  });

  it('nicht zugeordnete Wörter teilen sich die Zeile, statt übereinander zu liegen', () => {
    const w = vorschauAus(ANTWORT, id);
    expect(w[2].rahmen.x).toBe(0);
    expect(w[3].rahmen.x).toBeGreaterThan(w[2].rahmen.x + 1);
    expect(w[3].rahmen.x + w[3].rahmen.breite).toBeCloseTo(300);
    const verteilt = rahmenVerteilen({ x: 0, y: 0, breite: 100, hoehe: 10 }, ['a', 'bbb']);
    expect(verteilt[0].breite + verteilt[1].breite).toBeCloseTo(100);
  });
});

describe('Korrekturen', () => {
  it('Kandidat wählen tauscht und behält den alten Text als Kandidaten', () => {
    const w = vorschauAus(ANTWORT, id);
    const neu = waehlen(w, w[1].id, 'Welf');
    expect(neu[1].text).toBe('Welf');
    expect(neu[1].kandidaten).toEqual(['Welt']);
    expect(neu[1].zuverlaessigkeit).toBeNull();
  });

  it('trennen und verbinden', () => {
    const w = vorschauAus(ANTWORT, id);
    const getrennt = trennen(w, w[0].id, 0.4, id);
    expect(texte(getrennt)).toEqual(['Ha', 'llo', 'Welt', 'wie', 'geht']);
    expect(getrennt[1].rahmen.x).toBeCloseTo(20);
    const wieder = verbinden(getrennt, getrennt[0].id, getrennt[1].id);
    expect(texte(wieder)).toEqual(['Hallo', 'Welt', 'wie', 'geht']);
    expect(wieder[0].rahmen.breite).toBeCloseTo(50);
    expect(texte(trennen(w, w[2].id, 0.01, id))).toEqual(['Hallo', 'Welt', 'w', 'ie', 'geht']);
    expect(verbinden(w, w[0].id, w[2].id)).toEqual(w);
  });

  it('neu geschrieben ersetzt den Text', () => {
    const w = vorschauAus(ANTWORT, id);
    const neu = vorschauAus({ text: 'Welt', zeilen: [{ ...ANTWORT.zeilen[0], woerter: [{ ...ANTWORT.zeilen[0].woerter[1], text: 'Welt', zuverlaessigkeit: 1 }] }] }, id);
    const ersetzt = ersetzen(w, w[1].id, neu);
    expect(ersetzt[1].text).toBe('Welt');
    expect(ersetzt[1].rahmen).toEqual(w[1].rahmen);
    expect(texte(ersetzen(w, w[1].id, []))).toEqual(['Hallo', 'wie', 'geht']);
  });
});

describe('Text', () => {
  it('Zeilen hintereinander, Trennstrich verbindet, Satzzeichen am Wort', () => {
    const wort = (text: string, zeile: number): VorschauWort => ({ id: id(), text, zeile, rahmen: r(0), zuverlaessigkeit: null, kandidaten: [] });
    expect(abschnittText([wort('Hallo', 0), wort('Welt', 0), wort('wie', 1)])).toBe('Hallo Welt wie');
    expect(abschnittText([wort('Bespre-', 0), wort('chung', 1)])).toBe('Besprechung');
    // Bindestrich bleibt, ohne Leerzeichen (vorher "Nord- Süd", "E- Mail"); Ergänzungsstrich bleibt mit Leerzeichen.
    expect(abschnittText([wort('Nord-', 0), wort('Süd', 1)])).toBe('Nord-Süd');
    expect(abschnittText([wort('Die', 0), wort('E-', 0), wort('Mail', 1), wort('kam', 1)])).toBe('Die E-Mail kam');
    expect(abschnittText([wort('Ein-', 0), wort('und', 1), wort('Ausgang', 1)])).toBe('Ein- und Ausgang');
    expect(abschnittText([wort('x-', 0), wort('beliebig', 1)])).toBe('x-beliebig');
    expect(abschnittText([wort('pH-', 0), wort('wert', 1)])).toBe('pH-wert');
    expect(abschnittText([wort('Hallo', 0), wort(',', 0), wort('du', 0), wort('!', 0), wort('(', 0), wort('ja', 0), wort(')', 0)])).toBe('Hallo, du! (ja)');
  });

  it('Zeilenumbruch: Trennstrich fällt weg, Bindestrich bleibt, Ergänzungsstrich trennt', () => {
    expect(getrenntesWort('Bespre-', 'chung', true)).toBe('Besprechung');
    expect(getrenntesWort('E-', 'Mail', true)).toBe('E-Mail');
    expect(getrenntesWort('3-', 'fach', true)).toBe('3-fach');
    expect(getrenntesWort('Vor-', 'oder', true)).toBeNull();
    expect(getrenntesWort('Vor-', 'bzw.', true)).toBeNull();
    expect(getrenntesWort('Hallo', 'welt', true)).toBeNull();
    expect(getrenntesWort('-', 'welt', true)).toBeNull();
    expect(getrenntesWort('Haus-', '(', true)).toBeNull();
  });

  it('mitten in der Zeile: der Strich bleibt, das Wort ist eins, Ergänzungsstrich trennt wie am Zeilenende', () => {
    expect(getrenntesWort('Deutsch-', 'französische', false)).toBe('Deutsch-französische');
    expect(getrenntesWort('Bespre-', 'chung', false)).toBe('Bespre-chung');
    expect(getrenntesWort('E-', 'Mail', false)).toBe('E-Mail');
    expect(getrenntesWort('pH-', 'wert', false)).toBe('pH-wert');
    expect(getrenntesWort('Ein-', 'und', false)).toBeNull();
    expect(getrenntesWort('Ein-', 'u.', false)).toBeNull();
    expect(getrenntesWort('10,-', 'pro', false)).toBeNull();
    expect(getrenntesWort('Hallo', 'welt', false)).toBeNull();
  });

  it('Zeile abtrennen: ein Wort über das Zeilenende bleibt ganz beim Rest, auch mit Bindestrich', () => {
    const wort = (text: string, zeile: number, kandidaten: string[] = []): VorschauWort => ({ id: id(), text, zeile, rahmen: r(0), zuverlaessigkeit: null, kandidaten });
    const oben = (w: VorschauWort) => w.zeile === 0;
    const getrennt = zeileAbtrennen([wort('Die', 0), wort('E-', 0), wort('Mail', 1, ['Mall'])], oben);
    expect(getrennt.oben.map((w) => w.text)).toEqual(['Die']);
    expect(getrennt.rest.map((w) => [w.text, w.kandidaten])).toEqual([['E-Mail', ['E-Mall']]]);
    const ergaenzt = zeileAbtrennen([wort('Ein-', 0), wort('und', 1), wort('Ausgang', 1)], oben);
    expect(ergaenzt.oben.map((w) => w.text)).toEqual(['Ein-']);
    expect(ergaenzt.rest.map((w) => w.text)).toEqual(['und', 'Ausgang']);
  });

  it('Leerzeichen an der Schreibmarke', () => {
    const nur = (text: string) => ({ text, ersetzt: 0 });
    for (const amZeilenende of [false, true]) {
      expect(anSchreibmarke('Welt', 'Hallo', amZeilenende)).toEqual(nur(' Welt'));
      expect(anSchreibmarke('Welt', '', amZeilenende)).toEqual(nur('Welt'));
      expect(anSchreibmarke('Welt', 'Hallo ', amZeilenende)).toEqual(nur('Welt'));
      expect(anSchreibmarke('.', 'Hallo', amZeilenende)).toEqual(nur('.'));
      expect(anSchreibmarke('ja', '(', amZeilenende)).toEqual(nur('ja'));
      expect(anSchreibmarke('', 'x', amZeilenende)).toEqual(nur(''));
      expect(anSchreibmarke('Welt', 'Bild \ufffc', amZeilenende)).toEqual(nur(' Welt'));
    }
  });

  it('Wort über die Abschnittsgrenze am Zeilenende: Trennstrich fällt weg, Bindestrich bleibt, Ergänzungsstrich trennt', () => {
    expect(anSchreibmarke('feld', 'Das Schreib-', true)).toEqual({ text: 'feld', ersetzt: 1 });
    expect(anSchreibmarke('feld ist da.', 'Das Schreib-', true)).toEqual({ text: 'feld ist da.', ersetzt: 1 });
    expect(anSchreibmarke('chung, morgen', 'Die Bespre-', true)).toEqual({ text: 'chung, morgen', ersetzt: 1 });
    expect(anSchreibmarke('Mail kam', 'Die E-', true)).toEqual({ text: 'Mail kam', ersetzt: 0 });
    expect(anSchreibmarke('Süd', 'Nord-', true)).toEqual({ text: 'Süd', ersetzt: 0 });
    expect(anSchreibmarke('beliebig', 'x-', true)).toEqual({ text: 'beliebig', ersetzt: 0 });
    expect(anSchreibmarke('wert', 'Der pH-', true)).toEqual({ text: 'wert', ersetzt: 0 });
    expect(anSchreibmarke('und Ausgang', 'Ein-', true)).toEqual({ text: ' und Ausgang', ersetzt: 0 });
    // Kein Wort davor, Leerraum davor, nur ein Strich oder kein Wort danach: wie bisher.
    expect(anSchreibmarke('feld', 'Schreib- ', true)).toEqual({ text: 'feld', ersetzt: 0 });
    expect(anSchreibmarke('feld', 'Satz -', true)).toEqual({ text: ' feld', ersetzt: 0 });
    expect(anSchreibmarke('(ja)', 'Schreib-', true)).toEqual({ text: ' (ja)', ersetzt: 0 });
    // Ein Baustein davor (Bild) ist eine Wortgrenze: "x-" steht dahinter für sich.
    expect(anSchreibmarke('beliebig', 'a\ufffcx-', true)).toEqual({ text: 'beliebig', ersetzt: 0 });
  });

  it('Wort über die Abschnittsgrenze mitten in der Zeile oder nach Getipptem: der Strich bleibt, ohne Leerzeichen dahinter', () => {
    expect(anSchreibmarke('französische Freundschaft', 'Die Deutsch-', false)).toEqual({ text: 'französische Freundschaft', ersetzt: 0 });
    expect(anSchreibmarke('feld', 'Das Schreib-', false)).toEqual({ text: 'feld', ersetzt: 0 });
    expect(anSchreibmarke('Mail kam', 'Die E-', false)).toEqual({ text: 'Mail kam', ersetzt: 0 });
    expect(anSchreibmarke('und Ausgang', 'Ein-', false)).toEqual({ text: ' und Ausgang', ersetzt: 0 });
    expect(anSchreibmarke('pro Stück', '10,-', false)).toEqual({ text: ' pro Stück', ersetzt: 0 });
  });

  it('anfügen wie an der Schreibmarke', () => {
    const zeilenweise = (teile: string[]) => teile.reduce((bisher, teil) => anfuegen(bisher, teil, true), '');
    expect(zeilenweise(['Das Schreib-', 'feld ist', 'da.'])).toBe('Das Schreibfeld ist da.');
    expect(zeilenweise(['Die E-', 'Mail', 'und Ein-', 'und Ausgang'])).toBe('Die E-Mail und Ein- und Ausgang');
    expect(anfuegen('Die Deutsch-', 'französische', false)).toBe('Die Deutsch-französische');
  });
});

describe('Maße', () => {
  it('Zeilen wie die Probenseite, iPad mini hoch zwei, quer eine', () => {
    expect(ZEILENHOEHE).toBe(264);
    expect(zeilenFuer(1133, 52)).toBe(2);
    expect(zeilenFuer(744, 52)).toBe(1);
    expect(zeilenFuer(300, 80)).toBe(1);
  });
});
