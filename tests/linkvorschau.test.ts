/**
 * Linkvorschau und Kartenbild: Schreibweise `<!-- kt:vorschau -->` byte-genau, Schalter samt Rückgängig,
 * nur Können zeigen, Karte nur aus der lokalen Ablage (Titel und Beschreibung als Text), Ablage der Hülle,
 * Aufruf des Sync-Dienstes und das Kartenbild statt des Rahmens. Keine echten Abrufe.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { linkVorschauSetzen, linkVorschauStand, VORSCHAU_MARKE } from '../src/editor/erweiterungen/basis/linkvorschau';
import {
  kartenSeite,
  vorschauLesen,
  vorschauSchluessel,
  type KartenVorschau,
  type SeitenVorschau,
  type VorschauAblage,
  type Vorschau,
  type VorschauArt,
  type VorschauVon,
} from '../src/kern/vorschau';
import { vorschauAblage } from '../src/oberflaeche/dienste/vorschauen';
import { AnbindungenDienst } from '../src/kern/anbindungen.svelte';
import type { Arbeitsbereich } from '../src/ablage/schnittstelle';
import { editorBauen, kontextAttrappe, warten } from './medien-hilfen';

// ---------- Hilfen ----------

const SEITE: SeitenVorschau = {
  art: 'seite',
  adresse: 'https://beispiel.de/bericht',
  endadresse: 'https://beispiel.de/bericht',
  titel: 'Bericht <img src=x onerror="alert(1)">',
  beschreibung: 'Was im <b>Bericht</b> steht',
  seitenname: 'Beispiel',
  wirt: 'beispiel.de',
  bild: 'blob:lokal/vorschau.webp',
  geholt: new Date('2026-12-02T10:00:00Z'),
};

const KARTE: KartenVorschau = {
  art: 'karte',
  adresse: 'https://www.openstreetmap.org/?mlat=52.52&mlon=13.405#map=15/52.52/13.405',
  zoom: 15,
  mitte: { breite: 52.52, laenge: 13.405 },
  markierung: { breite: 52.52, laenge: 13.405 },
  bild: 'blob:lokal/karte.webp',
  bildBreite: 640,
  bildHoehe: 320,
  vermerk: '© OpenStreetMap-Mitwirkende',
  geholt: new Date('2026-12-02T10:00:00Z'),
};

interface AblageAttrappe extends VorschauAblage {
  abgelegt: Map<string, Vorschau>;
  geholt: { art: VorschauArt; adresse: string }[];
  kann: boolean;
}

function ablageAttrappe(abgelegt: Vorschau[] = [], kann = true): AblageAttrappe {
  const a: AblageAttrappe = {
    abgelegt: new Map(abgelegt.map((v) => [`${v.art}:${v.adresse}`, v])),
    geholt: [],
    kann,
    async lesen<A extends VorschauArt>(art: A, adresse: string) {
      return (a.abgelegt.get(`${art}:${adresse}`) as VorschauVon<A> | undefined) ?? null;
    },
    kannHolen: () => a.kann,
    async holen<A extends VorschauArt>(art: A, adresse: string) {
      a.geholt.push({ art, adresse });
      const v = (art === 'seite' ? { ...SEITE, adresse, titel: 'Frisch geholt' } : { ...KARTE, adresse }) as VorschauVon<A>;
      a.abgelegt.set(`${art}:${adresse}`, v);
      return v;
    },
  };
  return a;
}

function testKontext(weiter: Partial<EditorKontext> = {}): EditorKontext {
  return {
    seitenPfad: () => 'Seite.md',
    anhangSpeichern: async () => 'assets/datei',
    anhangSchreiben: async () => {},
    anhangLesen: async () => null,
    anzeigeUrl: async (v) => v,
    seitenSuchen: () => [],
    linkAufSeite: (pfad, anker) => (anker ? `${pfad}#${anker}` : pfad),
    linkOeffnen: vi.fn(),
    seiteAnlegen: async () => null,
    unterseiten: () => [],
    melden: vi.fn(),
    dunkel: () => false,
    zeichnungQuelle: () => '',
    linkAufloesen: (ziel) => (ziel === 'Handbuch' ? { art: 'extern', adresse: 'https://beispiel.de/handbuch' } : { art: 'seite', pfad: `${ziel}.md` }),
    seitenVorschau: async (ziel) => ({ titel: ziel, ort: 'Projekte', text: 'Die ersten Zeilen der Seite.' }),
    ...weiter,
  };
}

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.replaceChildren();
});

function editor(markdown: string, kontext = testKontext()): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, kontext);
  offen.push(e);
  return e;
}

/** Schreibt neu (ohne Rückgriff auf Originaltexte). */
function neuGeschrieben(e: MarkdownCraftEditor, kontext = testKontext()): string {
  const kopie = editor('', kontext);
  kopie.tiptap.commands.setContent(e.tiptap.getJSON());
  return kopie.markdown();
}

function absatzPos(e: MarkdownCraftEditor, nummer: number): number {
  let gefunden = -1;
  let zaehler = 0;
  e.tiptap.state.doc.forEach((knoten, pos) => {
    if (knoten.type.name === 'paragraph' && zaehler++ === nummer) gefunden = pos + 1;
  });
  return gefunden;
}

// ---------- Schreibweise ----------

describe('Schreibweise <!-- kt:vorschau -->', () => {
  const TEXT = [
    'Vorher',
    '',
    '[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->',
    '',
    '[[Projekte/Alpha]] <!-- kt:vorschau -->',
    '',
    'https://beispiel.de/nackt <!-- kt:vorschau -->',
    '',
    '[**Fett** verlinkt](https://beispiel.de/f "Titel bleibt") <!-- kt:vorschau -->',
    '',
  ].join('\n');

  it('liest die Marke als Schalter des Absatzes und schreibt unverändert byte-genau zurück', () => {
    const e = editor(TEXT);
    const absaetze = (e.tiptap.getJSON().content ?? []).map((k) => [k.type, k.attrs?.vorschau]);
    expect(absaetze).toEqual([
      ['paragraph', false],
      ['paragraph', true],
      ['paragraph', true],
      ['paragraph', true],
      ['paragraph', true],
    ]);
    expect(e.markdown()).toBe(TEXT);
    expect(e.geaendert()).toBe(false);
  });

  it('schreibt neu dieselbe Form (Rundreise und Idempotenz)', () => {
    const e = editor(TEXT);
    const neu = neuGeschrieben(e);
    expect(neu).toBe(TEXT);
    expect(neuGeschrieben(editor(neu))).toBe(neu);
  });

  it('nimmt Leerraum in der Marke an und schreibt geändert genau ein Leerzeichen', () => {
    const text = '[a](https://a.de)   <!--  kt:vorschau  -->\n\nb\n';
    const e = editor(text);
    expect(e.markdown()).toBe(text);
    expect(e.tiptap.getJSON().content?.[0].attrs?.vorschau).toBe(true);
    expect(neuGeschrieben(e)).toBe('[a](https://a.de) <!-- kt:vorschau -->\n\nb\n');
  });

  it('ohne Link allein bleibt der Kommentar, wie er ist', () => {
    const text = [
      '[a](https://a.de) und mehr <!-- kt:vorschau -->',
      '',
      '[a](https://a.de) [b](https://b.de) <!-- kt:vorschau -->',
      '',
      '- [a](https://a.de) <!-- kt:vorschau -->',
      '',
      '<!-- kt:vorschau -->',
      '',
    ].join('\n');
    const e = editor(text);
    expect((e.tiptap.getJSON().content ?? []).some((k) => k.attrs?.vorschau === true)).toBe(false);
    expect(e.markdown()).toBe(text);
    expect(neuGeschrieben(e)).toBe(text);
  });

  it('weiterer Text im Absatz lässt die Marke beim Schreiben weg', () => {
    const e = editor('[Bericht](https://beispiel.de/bericht) <!-- kt:vorschau -->\n');
    e.tiptap.commands.setTextSelection(absatzPos(e, 0) + 'Bericht'.length);
    e.tiptap.commands.unsetMark('link');
    e.tiptap.commands.insertContent(' dazu');
    expect(e.markdown()).toBe('[Bericht](https://beispiel.de/bericht) dazu\n');
  });
});

// ---------- Schalter ----------

describe('Schalter "Als Vorschau zeigen"', () => {
  it('schaltet an und aus, Mod+Z nimmt es zurück', () => {
    const kontext = testKontext({ vorschauen: ablageAttrappe() });
    const e = editor('Text\n\n[Bericht](https://beispiel.de/bericht)\n', kontext);
    const pos = absatzPos(e, 1);
    expect(linkVorschauStand(e.tiptap, pos)).toMatchObject({ an: false, moeglich: true });
    expect(linkVorschauSetzen(e.tiptap, true, pos)).toBe(true);
    expect(e.markdown()).toBe(`Text\n\n[Bericht](https://beispiel.de/bericht) ${VORSCHAU_MARKE}\n`);
    e.tiptap.commands.undo();
    expect(e.markdown()).toBe('Text\n\n[Bericht](https://beispiel.de/bericht)\n');
    e.tiptap.commands.redo();
    expect(e.markdown()).toContain(VORSCHAU_MARKE);
    // Auch das Kürzel selbst (Mod ist auf dem Mac Cmd, sonst Strg)
    const mac = /Mac|iPhone|iPad/.test(navigator.platform);
    e.tiptap.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: mac, ctrlKey: !mac, bubbles: true }));
    expect(e.markdown()).toBe('Text\n\n[Bericht](https://beispiel.de/bericht)\n');
    linkVorschauSetzen(e.tiptap, true, pos);
    expect(linkVorschauSetzen(e.tiptap, false, pos)).toBe(true);
    expect(e.markdown()).toBe('Text\n\n[Bericht](https://beispiel.de/bericht)\n');
  });

  it('Enter am Ende teilt den Absatz, der neue Absatz bekommt keinen Schalter', () => {
    const e = editor(`[[Alpha]] ${VORSCHAU_MARKE}\n`);
    e.tiptap.commands.setTextSelection(e.tiptap.state.doc.content.size - 1);
    e.tiptap.commands.splitBlock();
    e.tiptap.commands.insertContent({ type: 'text', text: 'Beta', marks: [{ type: 'link', attrs: { href: 'Beta', schreibweise: 'wiki' } }] });
    expect(e.markdown()).toBe(`[[Alpha]] ${VORSCHAU_MARKE}\n\n[[Beta]]\n`);
  });

  it('über den Vertrag des Editors an der Schreibmarke', () => {
    const e = editor('[[Alpha]]\n');
    e.tiptap.commands.setTextSelection(2);
    expect(e.linkVorschau?.()).toEqual({ an: false, moeglich: true });
    expect(e.linkVorschauSchalten?.()).toBe(true);
    expect(e.markdown()).toBe(`[[Alpha]] ${VORSCHAU_MARKE}\n`);
    expect(e.linkVorschau?.()).toEqual({ an: true, moeglich: true });
  });

  it('nur Können zeigen: Adressen nur, wenn der Sync-Dienst holen kann', () => {
    const ohne = editor('[Bericht](https://beispiel.de/bericht)\n', testKontext());
    expect(linkVorschauStand(ohne.tiptap, 2)).toMatchObject({ moeglich: false });
    expect(linkVorschauSetzen(ohne.tiptap, true, 2)).toBe(false);
    const ablage = ablageAttrappe([], false);
    const aus = editor('[Bericht](https://beispiel.de/bericht)\n', testKontext({ vorschauen: ablage }));
    expect(linkVorschauStand(aus.tiptap, 2)?.moeglich).toBe(false);
    ablage.kann = true;
    expect(linkVorschauStand(aus.tiptap, 2)?.moeglich).toBe(true);
    // Seiten im Bereich brauchen keinen Dienst, nur die Seitenvorschau
    const seite = editor('[[Alpha]]\n', testKontext());
    expect(linkVorschauStand(seite.tiptap, 2)?.moeglich).toBe(true);
    const ohneSeiten = editor('[[Alpha]]\n', testKontext({ seitenVorschau: undefined }));
    expect(linkVorschauStand(ohneSeiten.tiptap, 2)?.moeglich).toBe(false);
    // Ausschalten geht immer
    const an = editor(`[Bericht](https://beispiel.de/bericht) ${VORSCHAU_MARKE}\n`, testKontext());
    expect(linkVorschauStand(an.tiptap, 2)).toMatchObject({ an: true, moeglich: true });
  });

  it('kein Schalter ohne Link allein, in Listen, für andere Schemata und im Lesemodus', () => {
    const k = testKontext({ vorschauen: ablageAttrappe() });
    expect(linkVorschauStand(editor('[a](https://a.de) und Text\n', k).tiptap, 2)).toBeNull();
    expect(linkVorschauStand(editor('Nur Text\n', k).tiptap, 2)).toBeNull();
    expect(linkVorschauStand(editor('- [a](https://a.de)\n', k).tiptap, 3)).toBeNull();
    expect(linkVorschauStand(editor('[Post](mailto:a@b.example)\n', k).tiptap, 2)?.moeglich).toBe(false);
    const lesen = editor('[a](https://a.de)\n', k);
    lesen.setzeModus('lesen');
    expect(linkVorschauStand(lesen.tiptap, 2)).toBeNull();
  });
});

describe('Schalter im Linkmenü', () => {
  const ueber = (el: Element) => el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  const schalter = () => document.querySelector<HTMLButtonElement>('button[aria-label="Als Vorschau zeigen"], button[aria-label="Vorschau ausschalten"][aria-pressed]');

  afterEach(() => vi.useRealTimers());

  it('Leiste über einer Adresse: Schalter nur, wenn der Dienst holen kann', async () => {
    vi.useFakeTimers();
    const ablage = ablageAttrappe([], false);
    const e = editor('[Bericht](https://beispiel.de/bericht)\n', testKontext({ vorschauen: ablage }));
    ueber(e.tiptap.view.dom.querySelector('a')!);
    await vi.advanceTimersByTimeAsync(400);
    expect(document.querySelector('[role="toolbar"][aria-label="Link"]')).not.toBeNull();
    expect(schalter()).toBeNull();
    ablage.kann = true;
    e.tiptap.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    ueber(e.tiptap.view.dom.querySelector('a')!);
    await vi.advanceTimersByTimeAsync(400);
    schalter()!.click();
    expect(e.markdown()).toBe(`[Bericht](https://beispiel.de/bericht) ${VORSCHAU_MARKE}\n`);
    await vi.advanceTimersByTimeAsync(0);
    expect(ablage.geholt).toHaveLength(1);
  });

  it('Seitenkarte eines Wiki-Links: Schalter ohne Dienst, gedrückt, wenn an', async () => {
    vi.useFakeTimers();
    const e = editor(`[[Alpha]] ${VORSCHAU_MARKE}\n`);
    ueber(e.tiptap.view.dom.querySelector('a')!);
    await vi.advanceTimersByTimeAsync(500);
    const knopf = schalter()!;
    expect(knopf.getAttribute('aria-pressed')).toBe('true');
    knopf.click();
    expect(e.markdown()).toBe('[[Alpha]]\n');
  });
});

// ---------- Karte unter dem Link ----------

describe('Karte der Linkvorschau', () => {
  it('zeigt Titel und Beschreibung nur als Text und das Bild aus der Ablage', async () => {
    const e = editor(`[Bericht](https://beispiel.de/bericht) ${VORSCHAU_MARKE}\n`, testKontext({ vorschauen: ablageAttrappe([SEITE]) }));
    await warten();
    const karte = e.tiptap.view.dom.querySelector('.kt-linkvorschau')!;
    expect(karte.getAttribute('data-zustand')).toBe('fertig');
    expect(karte.querySelector('.kt-linkvorschau-titel')!.textContent).toBe(SEITE.titel);
    expect(karte.querySelector('.kt-linkvorschau-beschreibung')!.textContent).toBe(SEITE.beschreibung);
    expect(karte.querySelector('.kt-linkvorschau-fuss-text')!.textContent).toBe('beispiel.de · Beispiel');
    // Kein Markup aus der fremden Seite: genau ein Bild, und das kommt aus der Ablage
    const bilder = karte.querySelectorAll('img');
    expect(bilder).toHaveLength(1);
    expect(bilder[0].getAttribute('src')).toBe('blob:lokal/vorschau.webp');
    expect(karte.querySelector('b')).toBeNull();
    expect(karte.getAttribute('contenteditable')).toBe('false');
  });

  it('frisch eingeschaltet holt sie einmal; Aktualisieren holt neu', async () => {
    const ablage = ablageAttrappe();
    const e = editor('[Bericht](https://beispiel.de/bericht)\n', testKontext({ vorschauen: ablage }));
    linkVorschauSetzen(e.tiptap, true, 2);
    await warten();
    expect(ablage.geholt).toEqual([{ art: 'seite', adresse: 'https://beispiel.de/bericht' }]);
    const karte = e.tiptap.view.dom.querySelector('.kt-linkvorschau')!;
    expect(karte.querySelector('.kt-linkvorschau-titel')!.textContent).toBe('Frisch geholt');
    const aktualisieren = karte.querySelector<HTMLButtonElement>('button[aria-label="Aktualisieren"]')!;
    expect(aktualisieren.hidden).toBe(false);
    aktualisieren.click();
    await warten();
    expect(ablage.geholt).toHaveLength(2);
  });

  it('beim Öffnen einer Seite holt sie nie von selbst; ohne Dienst keine Taste Aktualisieren', async () => {
    const ablage = ablageAttrappe([], false);
    const e = editor(`[Bericht](https://beispiel.de/bericht) ${VORSCHAU_MARKE}\n`, testKontext({ vorschauen: ablage }));
    await warten();
    expect(ablage.geholt).toEqual([]);
    const karte = e.tiptap.view.dom.querySelector('.kt-linkvorschau')!;
    expect(karte.getAttribute('data-zustand')).toBe('leer');
    expect(karte.querySelector<HTMLButtonElement>('button[aria-label="Aktualisieren"]')!.hidden).toBe(true);
  });

  it('Seiten im Bereich zeigen die Seitenvorschau, Klick öffnet den Link', async () => {
    const kontext = testKontext();
    const e = editor(`[[Projekte/Alpha]] ${VORSCHAU_MARKE}\n`, kontext);
    await warten();
    const karte = e.tiptap.view.dom.querySelector('.kt-linkvorschau')!;
    expect(karte.querySelector('.kt-linkvorschau-titel')!.textContent).toBe('Projekte/Alpha');
    expect(karte.querySelector('.kt-linkvorschau-beschreibung')!.textContent).toBe('Die ersten Zeilen der Seite.');
    karte.querySelector<HTMLElement>('.kt-linkvorschau-flaeche')!.click();
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('Projekte/Alpha.md');
  });

  it('ein Begriff mit Adresse zeigt die Vorschau der Adresse', async () => {
    const e = editor(`[[Handbuch]] ${VORSCHAU_MARKE}\n`, testKontext({ vorschauen: ablageAttrappe([{ ...SEITE, adresse: 'https://beispiel.de/handbuch' }]) }));
    await warten();
    expect(e.tiptap.view.dom.querySelector('.kt-linkvorschau')!.getAttribute('data-art')).toBe('adresse');
  });

  it('die Taste an der Karte schaltet aus, Rückgängig bringt die Karte zurück', async () => {
    const e = editor(`[Bericht](https://beispiel.de/bericht) ${VORSCHAU_MARKE}\n`, testKontext({ vorschauen: ablageAttrappe([SEITE]) }));
    await warten();
    e.tiptap.view.dom.querySelector<HTMLButtonElement>('button[aria-label="Vorschau ausschalten"]')!.click();
    expect(e.markdown()).toBe('[Bericht](https://beispiel.de/bericht)\n');
    expect(e.tiptap.view.dom.querySelector('.kt-linkvorschau')).toBeNull();
    e.tiptap.commands.undo();
    expect(e.tiptap.view.dom.querySelector('.kt-linkvorschau')).not.toBeNull();
  });

  it('klappt mit ihrem Abschnitt zu, auch in einem Aufklapper', async () => {
    const aufklapper = `<details open>\n  <summary>Titel</summary>\n\n### Abschnitt\n\n[[Projekte/Alpha]] ${VORSCHAU_MARKE}\n\n</details>\n`;
    const e = editor(`## Oben\n\n[[Projekte/Alpha]] ${VORSCHAU_MARKE}\n\n${aufklapper}`);
    await warten();
    e.alleKlappen!(true);
    const karten = [...e.tiptap.view.dom.querySelectorAll('.kt-linkvorschau')];
    expect(karten).toHaveLength(2);
    // Die Karte steht direkt hinter ihrem Absatz; die Regel in inhalt.css verbirgt sie mit ihm.
    for (const karte of karten) expect(karte.previousElementSibling?.classList.contains('kt-eingeklappt')).toBe(true);
    expect(readFileSync('src/editor/inhalt.css', 'utf-8')).toMatch(/\.kt-eingeklappt \+ \.kt-linkvorschau/);
  });
});

// ---------- Ablage und Dienst ----------

describe('Ablage im Bereich', () => {
  it('Schlüssel wie im Sync-Dienst (gleiche Prüfwerte in dienst/tests/test_vorschau.py)', async () => {
    expect(await vorschauSchluessel('seite', 'https://beispiel.test/artikel')).toBe('662011d350588aa633c505f4f0ef74a3');
    expect(await vorschauSchluessel('seite', ' https://beispiel.test/artikel ')).toBe('662011d350588aa633c505f4f0ef74a3');
    expect(await vorschauSchluessel('karte', 'https://www.openstreetmap.org/#map=15/52.52/13.405')).toBe('6ef3f4dc4d22fff1a1b5abb6e598b77f');
  });

  it('liest nur passende Dateien und nimmt nur schlichte Bildnamen', () => {
    expect(vorschauLesen('seite', { art: 'karte', adresse: 'x' })).toBeNull();
    expect(vorschauLesen('seite', null)).toBeNull();
    expect(vorschauLesen('seite', { art: 'seite', adresse: 'x', bild: '../../geheim.webp' })?.bildDatei).toBeNull();
    expect(vorschauLesen('seite', { art: 'seite', adresse: 'x', bild: '662011d350588aa633c505f4f0ef74a3.webp' })?.bildDatei).toBe(
      '.klartext/vorschau/662011d350588aa633c505f4f0ef74a3.webp',
    );
    expect(vorschauLesen('karte', { art: 'karte', adresse: 'x', zoom: 3 })).toBeNull();
  });

  function bereich(art: Arbeitsbereich['art'], dateien: Record<string, string | Uint8Array>): Arbeitsbereich & { gelesen: string[] } {
    const gelesen: string[] = [];
    const fassung = { geaendert: 1, groesse: 1 };
    return {
      id: 'cloud:bereich-1',
      name: 'Notizen',
      art,
      gelesen,
      leseText: async (pfad: string) => {
        gelesen.push(pfad);
        const d = dateien[pfad];
        return typeof d === 'string' ? { ok: true as const, wert: { text: d, fassung } } : { ok: false as const, fehler: { art: 'nicht_gefunden' as const } };
      },
      leseBinaer: async (pfad: string) => {
        gelesen.push(pfad);
        const d = dateien[pfad];
        return d instanceof Uint8Array ? { ok: true as const, wert: { daten: d, fassung } } : { ok: false as const, fehler: { art: 'nicht_gefunden' as const } };
      },
    } as unknown as Arbeitsbereich & { gelesen: string[] };
  }

  it('die Ablage der Hülle liest JSON und Bild über den Bereich und holt nur für zentrale Bereiche', async () => {
    const adresse = 'https://beispiel.test/artikel';
    const s = (await vorschauSchluessel('seite', adresse))!;
    const json = (geholt: string) => JSON.stringify({ fassung: 1, art: 'seite', adresse, endadresse: adresse, titel: 'T', beschreibung: 'B', seitenname: '', wirt: 'beispiel.test', bild: `${s}.webp`, geholt });
    const dateien: Record<string, string | Uint8Array> = {
      [`.klartext/vorschau/${s}.json`]: json('2026-12-02T10:00:00Z'),
      [`.klartext/vorschau/${s}.webp`]: new Uint8Array([1, 2, 3]),
    };
    const b = bereich('zentral', dateien);
    const dienst = { kannVorschau: vi.fn(() => true), vorschauHolen: vi.fn(async () => JSON.parse(json('2026-12-02T11:00:00Z'))) };
    let nummer = 0;
    const freigegeben: string[] = [];
    const ablage = vorschauAblage({ bereich: () => b, dienst, holenGibtEs: true, bildAdresse: () => `blob:bild-${++nummer}`, bildFreigeben: (a) => freigegeben.push(a) });
    const gelesen = await ablage.lesen('seite', adresse);
    expect(gelesen).toMatchObject({ titel: 'T', beschreibung: 'B', bild: 'blob:bild-1' });
    // Dasselbe Bild nicht doppelt
    expect((await ablage.lesen('seite', adresse))?.bild).toBe('blob:bild-1');
    expect(b.gelesen.filter((p) => p.endsWith('.webp'))).toHaveLength(1);
    // Neu geholt: neues Bild, das alte wird freigegeben
    expect(ablage.kannHolen('seite')).toBe(true);
    const neu = await ablage.holen('seite', ` ${adresse} `);
    expect(dienst.vorschauHolen).toHaveBeenCalledWith('seite', 'cloud:bereich-1', adresse, undefined);
    expect(neu.bild).toBe('blob:bild-2');
    await warten();
    expect(freigegeben).toEqual(['blob:bild-1']);
    // Eine Dienstkarte nennt ihre Anbindung, damit nur sie holt
    await ablage.holen('seite', adresse, 'videoarchiv');
    expect(dienst.vorschauHolen).toHaveBeenLastCalledWith('seite', 'cloud:bereich-1', adresse, 'videoarchiv');
    // Andere Adresse unter demselben Schlüssel gehört nicht zum Link
    expect(await ablage.lesen('seite', 'https://anders.test/')).toBeNull();
  });

  it('lokale Bereiche lesen, holen aber nie', async () => {
    const b = bereich('browser-ordner', {});
    const dienst = { kannVorschau: () => true, vorschauHolen: vi.fn() };
    const ablage = vorschauAblage({ bereich: () => b, dienst, holenGibtEs: true });
    expect(ablage.kannHolen('seite')).toBe(false);
    await expect(ablage.holen('seite', 'https://x.test/')).rejects.toThrow('nur für Bereiche');
    expect(dienst.vorschauHolen).not.toHaveBeenCalled();
    expect(await ablage.lesen('seite', 'https://x.test/')).toBeNull();
  });

  it('der Sync-Dienst holt über die Anbindung, Fehler kommen mit seiner Meldung', async () => {
    const API = 'https://markdowncraft.test/api/v1';
    const aufrufe: { adresse: string; methode: string; rumpf?: string }[] = [];
    const abrufen = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
      const adresse = String(eingabe);
      aufrufe.push({ adresse, methode: init?.method ?? 'GET', rumpf: init?.body as string | undefined });
      const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } });
      if (adresse === `${API}/anbindungen`) {
        return json([
          { id: 'linkvorschau', name: 'Linkvorschau', eingerichtet: true, erreichbar: true, bereit: true, adresse: '', letzte_pruefung: null, meldung: 'Bereit.', extern: true },
          { id: 'karte', name: 'Kartenbilder', eingerichtet: false, erreichbar: false, bereit: false, adresse: '', letzte_pruefung: null, meldung: 'Aus.', extern: true },
        ]);
      }
      if (adresse === `${API}/anbindungen/linkvorschau/holen`) {
        const { adresse: ziel } = JSON.parse(String(init?.body)) as { adresse: string };
        return ziel.includes('kaputt') ? json({ art: 'abgebrochen', meldung: 'Die Seite antwortet mit Fehler 404. Es wurde nichts geholt.' }, 502) : json({ art: 'seite', adresse: ziel });
      }
      return json({ art: 'nicht_gefunden', meldung: 'Gibt es nicht.' }, 404);
    }) as typeof fetch;
    const d = new AnbindungenDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen, fenster: undefined });
    await d.starten();
    expect(d.kannVorschau('seite')).toBe(true);
    expect(d.kannVorschau('karte')).toBe(false);
    expect(d.nach('linkvorschau')?.extern).toBe(true);
    expect(await d.vorschauHolen('seite', 'nas:1', 'https://x.test/')).toEqual({ art: 'seite', adresse: 'https://x.test/' });
    expect(aufrufe.at(-1)).toEqual({ adresse: `${API}/anbindungen/linkvorschau/holen`, methode: 'POST', rumpf: JSON.stringify({ bereich: 'nas:1', adresse: 'https://x.test/' }) });
    await expect(d.vorschauHolen('seite', 'nas:1', 'https://kaputt.test/')).rejects.toThrow('Fehler 404');
    d.stoppen();
  });
});

// ---------- Karte als Bild ----------

describe('Karte als Schnappschuss', () => {
  const MD = `[Karte](${KARTE.adresse} "embed")`;

  function laden(ablage: VorschauAblage | undefined) {
    const kontext = { ...kontextAttrappe(), vorschauen: ablage, linkOeffnen: vi.fn() };
    const ed = editorBauen(kontext);
    document.body.append(ed.view.dom);
    ed.commands.setContent(MD, { contentType: 'markdown' });
    return { ed, kontext };
  }

  it('zeigt das abgelegte Bild mit Pflichtvermerk, Klick öffnet openstreetmap.org', async () => {
    const { ed, kontext } = laden(ablageAttrappe([KARTE]));
    await warten();
    expect(ed.view.dom.querySelector('iframe')).toBeNull();
    const bild = ed.view.dom.querySelector<HTMLImageElement>('.kt-kartenbild-bild')!;
    expect(bild.getAttribute('src')).toBe('blob:lokal/karte.webp');
    expect(ed.view.dom.querySelector('.kt-kartenbild-vermerk')!.textContent).toBe('© OpenStreetMap-Mitwirkende');
    ed.view.dom.querySelector<HTMLButtonElement>('.kt-kartenbild-flaeche')!.click();
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('https://www.openstreetmap.org/?mlat=52.52&mlon=13.405#map=15/52.52/13.405');
    // Die Datei bleibt, wie sie war
    expect(ed.getMarkdown().trim()).toBe(MD);
    ed.destroy();
  });

  it('ohne abgelegtes Bild holt der Dienst beim ersten Zeigen, Aktualisieren holt neu', async () => {
    const ablage = ablageAttrappe();
    const { ed } = laden(ablage);
    await warten();
    expect(ablage.geholt).toEqual([{ art: 'karte', adresse: KARTE.adresse }]);
    expect(ed.view.dom.querySelector('.kt-kartenbild-bild')).not.toBeNull();
    const knopf = ed.view.dom.querySelector<HTMLButtonElement>('button[aria-label="Kartenbild aktualisieren"]')!;
    expect(knopf.hidden).toBe(false);
    knopf.click();
    await warten();
    expect(ablage.geholt).toHaveLength(2);
    ed.destroy();
  });

  it('kann der Dienst nicht holen: Hinweis mit Link, keine Taste', async () => {
    const { ed } = laden(ablageAttrappe([], false));
    await warten();
    const hinweis = ed.view.dom.querySelector('.kt-medium-fehlt')!;
    expect(hinweis.querySelector('a')!.getAttribute('href')).toBe(KARTE.adresse);
    expect(ed.view.dom.querySelector<HTMLButtonElement>('button[aria-label="Kartenbild aktualisieren"]')!.hidden).toBe(true);
    ed.destroy();
  });

  it('Adresse der Karte auf openstreetmap.org', () => {
    expect(kartenSeite({ zoom: 12, mitte: { breite: 48.123456, laenge: 11.5 }, markierung: null })).toBe('https://www.openstreetmap.org/#map=12/48.12346/11.5');
  });
});
