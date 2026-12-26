/**
 * Querverweise im Editor: Seitensuche bei "[[" und "@", Vorschläge beim Schreiben
 * mit Tab-Annahme und die Vorschaukarte beim Überfahren interner Links.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Menüs brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor, SeitenTreffer } from '../src/editor/vertrag';
import type { LinkZiel } from '../src/kern/vertrag';
import { einstellungen } from '../src/kern/einstellungen.svelte';
import { anfrageZerlegen, linkVorschlaege, vorschlagAnwenden, vorwahl, zielNachAnlegen, type LinkVorschlag } from '../src/editor/menues/links';
import { abgeschlossen } from '../src/editor/menues/seitenlinks';
import { ERKENNEN_NACH, kandidatenFinden, kandidatenVon } from '../src/editor/menues/begriffserkennung';
import { KARTE_NACH, vorschauLaden } from '../src/editor/menues/vorschaukarte';
import { alsBegriffAnlegen, begriffMoeglich } from '../src/editor/menues/links';
import { wahlAnbieten } from '../src/editor/menues/einfuegen';
import { ausrichtungen } from '../src/editor/menues/aktionen';
import { alsMarkdown, blockAn } from '../src/editor/menues/blockoperationen';

// jsdom misst keine Layouts; ProseMirror braucht die Rechtecke nur zum Rollen.
const LEER = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => LEER;
document.elementFromPoint ??= () => null;

const SEITEN: SeitenTreffer[] = [
  { titel: 'Plan', pfad: 'Projekte/Plan.md', ort: 'Projekte' },
  { titel: 'Planung', pfad: 'Planung.md', ort: '' },
  { titel: 'Über uns', pfad: 'Über uns.md', ort: '' },
  { titel: 'Start', pfad: 'Start.md', ort: '' },
];

const BEGRIFFE: Record<string, { name: string; pfad: string }> = {
  'projekt alpha': { name: 'Projekt Alpha', pfad: 'Projekte/Alpha.md' },
  alpha: { name: 'Projekt Alpha', pfad: 'Projekte/Alpha.md' },
};

function aufloesen(ziel: string): LinkZiel {
  const [seite, anker] = ziel.split('#');
  const begriff = BEGRIFFE[seite.toLowerCase()];
  if (begriff) return { art: 'seite', pfad: begriff.pfad, anker, ueber: { name: begriff.name, mappe: '' } };
  if (seite === 'Handbuch') return { art: 'extern', adresse: 'https://beispiel.de/handbuch', ueber: { name: 'Handbuch', mappe: '' } };
  const treffer = SEITEN.find((s) => s.titel.toLowerCase() === seite.toLowerCase());
  return treffer ? { art: 'seite', pfad: treffer.pfad, anker } : { art: 'fehlt', ziel };
}

/** Erkennen-Attrappe: findet bekannte Wörter als ganze Wörter. */
function erkennen(text: string): { start: number; ende: number; ziel: string }[] {
  const funde: { start: number; ende: number; ziel: string }[] = [];
  for (const [wort, ziel] of [['Alpha', 'Projekt Alpha'], ['Start', 'Start'], ['Plan', 'Plan']] as const) {
    const muster = new RegExp(`(?<![\\p{L}])${wort}(?![\\p{L}])`, 'gu');
    for (const m of text.matchAll(muster)) funde.push({ start: m.index, ende: m.index + wort.length, ziel });
  }
  return funde;
}

function suchen(anfrage: string): SeitenTreffer[] {
  if (!anfrage) return [SEITEN[3], SEITEN[0]]; // zuletzt geöffnet
  const a = anfrage.toLowerCase().replace('ue', 'ü');
  return SEITEN.filter((s) => s.titel.toLowerCase().includes(a) || s.titel.toLowerCase().includes(anfrage.toLowerCase()));
}

const kontext: EditorKontext = {
  seitenPfad: () => 'Start.md',
  anhangSpeichern: async () => '',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: suchen,
  linkAufSeite: (pfad, anker) => `/${pfad}${anker ? `#${anker}` : ''}`,
  linkOeffnen: vi.fn(),
  seiteAnlegen: vi.fn(async (titel: string) => `${titel}.md`),
  unterseiten: () => [],
  melden: vi.fn(),
  dunkel: () => false,
  zeichnungQuelle: () => '',
  linkAufloesen: aufloesen,
  abschnitte: (pfad) =>
    pfad === 'Projekte/Plan.md'
      ? [
          { text: 'Ziele', anker: 'ziele', ebene: 2 },
          { text: 'Zeitplan', anker: 'zeitplan', ebene: 2 },
          { text: 'Kosten', anker: 'kosten', ebene: 3 },
        ]
      : [{ text: 'Einleitung', anker: 'einleitung', ebene: 1 }],
  begriffeErkennen: erkennen,
  seitenVorschau: vi.fn(async (ziel: string) => (ziel.startsWith('Plan') ? { titel: 'Plan', ort: 'Projekte', text: 'Erste Zeilen des Plans.' } : null)),
};

const offen: MarkdownCraftEditor[] = [];
afterEach(() => {
  offen.splice(0).forEach((e) => e.zerstoeren());
  document.body.innerHTML = '';
  einstellungen.linkVorschlaege = true;
  vi.useRealTimers();
  vi.clearAllMocks();
});

function editor(markdown: string, k: EditorKontext = kontext): MarkdownCraftEditor {
  const ziel = document.createElement('div');
  document.body.append(ziel);
  const e = erstelleEditor(ziel, markdown, k);
  offen.push(e);
  return e;
}

/** Schreibmarke hinter `wort` (erstes Vorkommen). */
function markeHinter(e: MarkdownCraftEditor, wort: string): number {
  let pos = -1;
  e.tiptap.state.doc.descendants((k, p) => {
    if (pos === -1 && k.isText && k.text?.includes(wort)) pos = p + k.text.indexOf(wort) + wort.length;
  });
  e.tiptap.commands.setTextSelection(pos);
  return pos;
}

const arten = (liste: LinkVorschlag[]) => liste.map((v) => v.art);

/** Tippt Zeichen für Zeichen wie die Tastatur (mit Eingaberegeln). */
function tippen(e: MarkdownCraftEditor, text: string): void {
  const view = e.tiptap.view;
  for (const zeichen of text) {
    const { from, to } = view.state.selection;
    const behandelt = view.someProp('handleTextInput', (f) => f(view, from, to, zeichen, () => view.state.tr.insertText(zeichen, from, to)));
    if (!behandelt) view.dispatch(view.state.tr.insertText(zeichen, from, to));
  }
}
const taste = (key: string) => new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

describe('Seitensuche', () => {
  it('zerlegt Ziel, Abschnitt und eigenen Text', () => {
    expect(anfrageZerlegen('Plan')).toEqual({ ziel: 'Plan', text: undefined });
    expect(anfrageZerlegen('Plan#zie|dort')).toEqual({ ziel: 'Plan#zie', text: 'dort', abschnitt: { seite: 'Plan', suche: 'zie' } });
    expect(anfrageZerlegen('https://x.de/#a').abschnitt).toBeUndefined();
  });

  it('ohne Eingabe die Auswahl der Hülle (zuletzt geöffnet), ohne Anlegen', () => {
    const liste = linkVorschlaege('', kontext, 8, false);
    expect(arten(liste)).toEqual(['seite', 'seite']);
    expect(liste[0].art === 'seite' && liste[0].treffer.titel).toBe('Start');
  });

  it('ohne genauen Treffer steht "Neue Seite anlegen" oben, vorgewählt ist der erste Treffer', () => {
    const liste = linkVorschlaege('Pla', kontext, 8, false);
    expect(arten(liste)).toEqual(['anlegen', 'seite', 'seite']);
    expect(vorwahl(liste)).toBe(1);
    expect(vorwahl(linkVorschlaege('Nichts davon', kontext, 8, false))).toBe(0);
  });

  it('genauer Treffer steht zuerst und bietet kein Anlegen an', () => {
    const liste = linkVorschlaege('Plan', kontext, 8, false);
    expect(arten(liste)).toEqual(['seite', 'seite']);
    expect(liste[0].art === 'seite' && liste[0].treffer.titel).toBe('Plan');
  });

  it('Umlaute gefaltet: "ueber" findet "Über uns"', () => {
    const liste = linkVorschlaege('ueber', kontext, 8, false);
    expect(liste.find((v) => v.art === 'seite')).toMatchObject({ treffer: { titel: 'Über uns' } });
  });

  it('Begriffe mit eigenem Eintrag, auch über Varianten', () => {
    const liste = linkVorschlaege('alpha', kontext, 8, false);
    expect(liste[0]).toMatchObject({ art: 'begriff', name: 'Projekt Alpha', ort: 'Projekte / Alpha' });
    expect(arten(liste)).not.toContain('anlegen');
  });

  it('"[[Seite#" zeigt die Abschnitte dieser Seite, gefiltert', () => {
    const alle = linkVorschlaege('Plan#', kontext, 8, false);
    expect(alle.map((v) => v.art === 'abschnitt' && v.abschnitt.text)).toEqual(['Ziele', 'Zeitplan', 'Kosten']);
    const gefiltert = linkVorschlaege('Plan#zeit', kontext, 8, false);
    expect(gefiltert.map((v) => v.art === 'abschnitt' && v.abschnitt.anker)).toEqual(['zeitplan']);
  });

  it('"[[#" zeigt die Abschnitte der eigenen Seite', () => {
    const liste = linkVorschlaege('#', kontext, 8, false);
    expect(liste).toEqual([{ art: 'abschnitt', treffer: null, abschnitt: { text: 'Einleitung', anker: 'einleitung', ebene: 1 }, text: undefined }]);
  });

  it('Adresse nur im Link-Fenster', () => {
    expect(arten(linkVorschlaege('beispiel.de', kontext))).toEqual(['adresse']);
    expect(arten(linkVorschlaege('beispiel.de', kontext, 8, false))).toContain('anlegen');
  });
});

describe('Wiki-Links aus der Seitensuche', () => {
  async function einsetzen(eingabe: string, wahl: (l: LinkVorschlag[]) => LinkVorschlag): Promise<string> {
    const e = editor('A [[x\n');
    const ende = e.tiptap.state.doc.content.size - 1;
    await vorschlagAnwenden(e.tiptap, { from: 3, to: ende }, wahl(linkVorschlaege(eingabe, kontext, 8, false)), kontext, true);
    return e.markdown();
  }

  it('Enter setzt den Titel als Wiki-Link', async () => {
    expect(await einsetzen('Plan', (l) => l[0])).toBe('A [[Plan]] \n');
  });

  it('"|" setzt eigenen Text', async () => {
    expect(await einsetzen('Plan|den Plan', (l) => l[0])).toBe('A [[Plan|den Plan]] \n');
  });

  it('Abschnitt als [[Seite#anker|Überschrift]]', async () => {
    expect(await einsetzen('Plan#ziel', (l) => l[0])).toBe('A [[Plan#ziele|Ziele]] \n');
  });

  it('Begriff als [[Begriff]]', async () => {
    expect(await einsetzen('alpha', (l) => l[0])).toBe('A [[Projekt Alpha]] \n');
  });

  it('Neue Seite anlegen setzt den Link nach dem Anlegen', async () => {
    expect(await einsetzen('Neue Idee', (l) => l[0])).toBe('A [[Neue Idee]] \n');
    expect(kontext.seiteAnlegen).toHaveBeenCalledWith('Neue Idee');
  });

  it('gleiche Titel: Ziel ist der Pfad ohne Endung', async () => {
    // Die Auflösung kennt wie in der App auch den Pfad (ein Pfad gilt nur, wenn er auf die Seite auflöst).
    const doppelt: EditorKontext = {
      ...kontext,
      seitenSuchen: () => [SEITEN[0], { titel: 'Plan', pfad: 'Alt/Plan.md', ort: 'Alt' }],
      linkAufloesen: (z) => (z === 'Alt/Plan' ? { art: 'seite', pfad: 'Alt/Plan.md' } : aufloesen(z)),
    };
    const e = editor('A [[x\n', doppelt);
    const ende = e.tiptap.state.doc.content.size - 1;
    await vorschlagAnwenden(e.tiptap, { from: 3, to: ende }, { art: 'seite', treffer: { titel: 'Plan', pfad: 'Alt/Plan.md', ort: 'Alt' } }, doppelt, true);
    expect(e.markdown()).toBe('A [[Alt/Plan|Plan]] \n');
  });
});

describe('Ausgeschriebene Wiki-Links', () => {
  const liste = () => document.querySelector('[role="listbox"]');

  it('"[[Ziel]]" und "[[Ziel|Text]]" werden beim letzten "]" zum Wiki-Link, die Liste schließt', async () => {
    const e = editor('A\n');
    e.tiptap.commands.focus('end');
    tippen(e, ' [[Plan]]');
    await vi.waitFor(() => expect(liste()).toBeNull());
    tippen(e, ' und [[Plan#ziele|die Ziele]] weiter');
    expect(e.markdown()).toBe('A [[Plan]] und [[Plan#ziele|die Ziele]] weiter\n');
    expect(kontext.seiteAnlegen).not.toHaveBeenCalled();
  });

  it('nach "]]" gehört der Text nicht mehr zur Suche', () => {
    expect(abgeschlossen('[[Plan]] weiter')).toBe(true);
    expect(abgeschlossen('[[Plan]]')).toBe(false);
    expect(abgeschlossen('[[Plan')).toBe(false);
  });

  it('nach dem Anlegen ist das Ziel der Titel, außer er führt woandershin', () => {
    expect(zielNachAnlegen(kontext, 'Neu', 'Neu.md')).toBe('Neu');
    expect(zielNachAnlegen(kontext, 'Plan', 'Projekte/Plan.md')).toBe('Plan');
    expect(zielNachAnlegen(kontext, 'Alpha', 'Alpha.md')).toBe('Alpha');
    expect(zielNachAnlegen({ ...kontext, linkAufloesen: undefined }, 'Plan', 'Neu/Plan.md')).toBe('Plan');
    expect(zielNachAnlegen(kontext, 'Plan', 'Neu/Plan.md')).toBe('Neu/Plan');
  });
});

describe('Vorschläge beim Schreiben', () => {
  it('nicht in einer laufenden Vorschlagsliste ("/"), dort gehört Tab der Liste', async () => {
    vi.useFakeTimers();
    const e = editor('Wir\n');
    markeHinter(e, 'Wir');
    tippen(e, ' /Start');
    await vi.advanceTimersByTimeAsync(ERKENNEN_NACH);
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();
    expect(kandidatenVon(e.tiptap.state)).toEqual([]);
    e.tiptap.view.dom.dispatchEvent(taste('Tab'));
    expect(e.markdown()).not.toContain('[[');
  });

  it('erkennt im aktuellen Absatz, nicht in Links, Code und für die eigene Seite', () => {
    const e = editor('Alpha und `Plan` und [[Plan]] und Start.\n');
    markeHinter(e, 'Alpha');
    const k = kandidatenFinden(e.tiptap.state, kontext);
    expect(k.map((x) => [x.text, x.ziel])).toEqual([['Alpha', 'Projekt Alpha']]);
  });

  it('nicht in Überschriften und nicht in laufender Seitensuche', () => {
    const e = editor('# Alpha\n\nText [[Alp und @Alpha\n');
    markeHinter(e, '# Alpha'.slice(2));
    expect(kandidatenFinden(e.tiptap.state, kontext)).toEqual([]);
    markeHinter(e, '@Alpha');
    expect(kandidatenFinden(e.tiptap.state, kontext)).toEqual([]);
  });

  it('zeigt nach kurzer Pause eine Unterstreichung; Tab direkt dahinter setzt den Wiki-Link', () => {
    vi.useFakeTimers();
    const e = editor('Wir starten\n');
    markeHinter(e, 'starten');
    e.tiptap.commands.insertContent(' Alpha');
    expect(document.querySelector('.kt-linkvorschlag')).toBeNull();
    vi.advanceTimersByTime(ERKENNEN_NACH);
    expect(document.querySelector('.kt-linkvorschlag')?.textContent).toBe('Alpha');
    e.tiptap.view.dom.dispatchEvent(taste('Tab'));
    expect(e.markdown()).toBe('Wir starten [[Projekt Alpha|Alpha]]\n');
    expect(kandidatenVon(e.tiptap.state)).toEqual([]);
    // Weiterschreiben ist wieder normaler Text.
    e.tiptap.commands.insertContent(' heute');
    expect(e.markdown()).toBe('Wir starten [[Projekt Alpha|Alpha]] heute\n');
  });

  it('Tab mitten im Text oder mit Umschalt bleibt unberührt', () => {
    vi.useFakeTimers();
    const e = editor('Wir\n');
    markeHinter(e, 'Wir');
    e.tiptap.commands.insertContent(' Alpha jetzt');
    vi.advanceTimersByTime(ERKENNEN_NACH);
    expect(kandidatenVon(e.tiptap.state)).toHaveLength(1);
    e.tiptap.view.dom.dispatchEvent(taste('Tab'));
    expect(e.markdown()).not.toContain('[[');
    markeHinter(e, 'Alpha');
    e.tiptap.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(e.markdown()).not.toContain('[[');
  });

  it('geänderter Text verwirft den Vorschlag, die Einstellung schaltet ab', () => {
    vi.useFakeTimers();
    const e = editor('Wir\n');
    markeHinter(e, 'Wir');
    e.tiptap.commands.insertContent(' Alpha');
    vi.advanceTimersByTime(ERKENNEN_NACH);
    e.tiptap.commands.insertContent('s');
    expect(kandidatenVon(e.tiptap.state)).toEqual([]);
    einstellungen.linkVorschlaege = false;
    e.tiptap.commands.insertContent(' Alpha');
    vi.advanceTimersByTime(ERKENNEN_NACH);
    expect(kandidatenVon(e.tiptap.state)).toEqual([]);
    expect(document.querySelector('.kt-linkvorschlag')).toBeNull();
  });
});

describe('Vorschaukarte', () => {
  it('Logik: Seite, fehlendes Ziel, externer Begriff', async () => {
    expect(await vorschauLaden(kontext, 'Plan#ziele')).toEqual({ art: 'karte', inhalt: { titel: 'Plan', ort: 'Projekte', text: 'Erste Zeilen des Plans.' }, fehlt: false });
    expect(await vorschauLaden(kontext, 'Gibt es nicht')).toMatchObject({ art: 'karte', fehlt: true, inhalt: { titel: 'Gibt es nicht' } });
    expect(await vorschauLaden(kontext, 'Handbuch')).toEqual({ art: 'leiste', href: 'https://beispiel.de/handbuch' });
    const ohne: EditorKontext = { ...kontext, seitenVorschau: undefined, linkAufloesen: undefined };
    expect(await vorschauLaden(ohne, 'Plan')).toEqual({ art: 'leiste', href: 'Plan' });
    // Abschnitt der eigenen Seite: keine Karte, im Bearbeiten die Leiste.
    expect(await vorschauLaden(kontext, '#einleitung')).toEqual({ art: 'leiste', href: '#einleitung' });
  });

  let e: MarkdownCraftEditor;
  const link = () => e.tiptap.view.dom.querySelector('a[data-schreibweise="wiki"]') as HTMLAnchorElement;
  const karte = () => document.querySelector('[role="dialog"]');
  const ueber = (el: Element) => el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  const weg = (el: Element) => el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));

  beforeEach(() => {
    vi.useFakeTimers();
    e = editor('Siehe [[Plan]] heute.\n');
  });

  it('erscheint nach 400 ms mit Titel, Ort und ersten Zeilen; Klick öffnet', async () => {
    ueber(link());
    await vi.advanceTimersByTimeAsync(KARTE_NACH - 1);
    expect(karte()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(karte()?.textContent).toContain('Erste Zeilen des Plans.');
    expect(karte()?.textContent).toContain('Projekte');
    (karte()?.querySelector('button') as HTMLButtonElement).click();
    expect(kontext.linkOeffnen).toHaveBeenCalledWith('/Projekte/Plan.md');
    expect(karte()).toBeNull();
  });

  it('Verlassen vor der Pause zeigt nichts, Verlassen danach blendet aus', async () => {
    ueber(link());
    await vi.advanceTimersByTimeAsync(200);
    weg(link());
    await vi.advanceTimersByTimeAsync(KARTE_NACH);
    expect(karte()).toBeNull();
    ueber(link());
    await vi.advanceTimersByTimeAsync(KARTE_NACH);
    expect(karte()).not.toBeNull();
    weg(link());
    await vi.advanceTimersByTimeAsync(300);
    expect(karte()).toBeNull();
  });

  it('auch im Lesemodus, dann ohne Bearbeiten-Tasten', async () => {
    e.setzeModus('lesen');
    ueber(link());
    await vi.advanceTimersByTimeAsync(KARTE_NACH);
    expect(karte()).not.toBeNull();
    expect(karte()?.querySelector('[aria-label="Bearbeiten"]')).toBeNull();
  });

  it('fehlendes Ziel bietet "Seite anlegen" an', async () => {
    e.setzeMarkdown('Siehe [[Neu]] heute.\n');
    ueber(link());
    await vi.advanceTimersByTimeAsync(KARTE_NACH);
    const anlegen = [...(karte()?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.includes('Seite anlegen'));
    expect(anlegen).toBeDefined();
    anlegen!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(kontext.seiteAnlegen).toHaveBeenCalledWith('Neu');
  });
});

describe('Begriff, Einfügen, Blockmenü, Ausrichtung', () => {
  it('"Als Begriff anlegen" legt an und verlinkt die Auswahl', async () => {
    const anlegen = vi.fn(async () => true);
    const e = editor('Das Handbuch hier.\n', { ...kontext, begriffAnlegen: anlegen });
    const ende = markeHinter(e, 'Handbuch');
    e.tiptap.commands.setTextSelection({ from: ende - 'Handbuch'.length, to: ende });
    expect(begriffMoeglich(e.tiptap)).toBe(true);
    expect(await alsBegriffAnlegen(e.tiptap)).toBe(true);
    expect(anlegen).toHaveBeenCalledWith('Handbuch');
    expect(e.markdown()).toBe('Das [[Handbuch]] hier.\n');
  });

  it('ohne Begriffe der Hülle kein Eintrag', () => {
    const e = editor('Wort\n', { ...kontext, begriffAnlegen: undefined });
    e.tiptap.commands.selectAll();
    expect(begriffMoeglich(e.tiptap)).toBe(false);
  });

  it('Wahl beim Einfügen nur mit Erkennung im Editor-Speicher und nur in einen leeren Absatz', () => {
    const e = editor('Text\n');
    const adresse = 'https://video.beispiel/abc';
    const ende = e.tiptap.state.doc.content.size;
    e.tiptap.chain().insertContentAt(ende, { type: 'paragraph' }).setTextSelection(ende + 1).run();
    expect(wahlAnbieten(e.tiptap, e.tiptap.view, adresse)).toBeNull();
    (e.tiptap.storage as unknown as Record<string, unknown>).ktEinbettung = { erkennt: (a: string) => a.includes('video'), einbetten: () => true };
    expect(wahlAnbieten(e.tiptap, e.tiptap.view, adresse)).toMatchObject({ adresse });
    expect(wahlAnbieten(e.tiptap, e.tiptap.view, 'https://anders.beispiel')).toBeNull();
    markeHinter(e, 'Text');
    expect(wahlAnbieten(e.tiptap, e.tiptap.view, adresse)).toBeNull();
  });

  it('Blockmenü kopiert über blockAlsMarkdown wörtlich aus der Datei', () => {
    const e = editor('_so_ geschrieben\n');
    // Die Editor-Fabrik gibt dem Griff das Markdown wie in der Datei ...
    expect(alsMarkdown(e.tiptap, blockAn(e.tiptap, 0)!)).toBe('_so_ geschrieben');
    // ... ohne sie schreibt das Blockmenü den Block neu.
    e.tiptap.storage.ktGriff.blockAlsMarkdown = null;
    expect(alsMarkdown(e.tiptap, blockAn(e.tiptap, 0)!)).toBe('*so* geschrieben');
  });

  it('Ausrichtung nur, wenn die Erweiterung sie anbietet', () => {
    const e = editor('Text\n');
    const erwartet = typeof (e.tiptap.commands as unknown as Record<string, unknown>).setTextAlign === 'function' ? 4 : 0;
    expect(ausrichtungen(e.tiptap)).toHaveLength(erwartet);
  });
});
