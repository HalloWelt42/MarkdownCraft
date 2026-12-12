/**
 * Stift in der Formel-Werkstatt: Knopf, Schreibfläche unter dem Formelfeld, synthetische Striche mit Pointer
 * Events, Einsetzen an der gewählten Stelle, Kandidaten, Meldungen, Zeichenvorrat, Sperre ohne Dienst und Fertig. Das
 * Strukturfeld ist die Attrappe (Stellen zählen Zeichen), die Erkennung eine Attrappe des `FormelStift`.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { FormelStift } from '../src/editor/vertrag';
import { formelWerkstattOeffnen } from '../src/editor/erweiterungen/bloecke/formel/werkstatt';
import type { ZeichenAuftrag, ZeichenLesung } from '../src/handschrift/schreiben/zeichen';
import { ZeichenFehler } from '../src/handschrift/schreiben/zeichenfeld';
import { WerkstattVerlauf, type WerkstattSpeicher } from '../src/integration/formel/werkstatt/verlauf';
import { TEXTE_WERKSTATT } from '../src/texte/formel-werkstatt';
import { attrappenFabrik, type AttrappenFeld } from './formel-werkstatt-attrappe';
import { editorMit, kontext, meldungen as editorMeldungen } from './bloecke-hilfe';

const T = TEXTE_WERKSTATT;

vi.mock('../src/integration/formel/werkstatt/mathlive', async () => {
  const { attrappenFeld } = await import('./formel-werkstatt-attrappe');
  return { mathliveFeld: async (_wirt: HTMLElement, optionen: Parameters<typeof attrappenFeld>[0]) => attrappenFeld(optionen) };
});

interface StiftAttrappe extends FormelStift {
  grund: string | null;
  auftraege: ZeichenAuftrag[];
  antwort: (auftrag: ZeichenAuftrag) => Promise<ZeichenLesung>;
  aendern(grund: string | null): void;
}

function stiftAttrappe(): StiftAttrappe {
  const rueckrufe = new Set<() => void>();
  const s: StiftAttrappe = {
    grund: null,
    auftraege: [],
    antwort: async () => ({ text: '7', kandidaten: [{ text: '7', zuverlaessigkeit: 0.6 }, { text: '1', zuverlaessigkeit: 0.4 }] }),
    gesperrt: () => s.grund,
    beiAenderung(r) {
      rueckrufe.add(r);
      return () => rueckrufe.delete(r);
    },
    erkennen(auftrag) {
      s.auftraege.push(auftrag);
      return s.antwort(auftrag);
    },
    aendern(grund) {
      s.grund = grund;
      rueckrufe.forEach((r) => r());
    },
  };
  return s;
}

function speicher(): WerkstattSpeicher & { wert: string | null } {
  const sp = { wert: null as string | null, lesen: () => sp.wert, schreiben: (w: string) => void (sp.wert = w) };
  return sp;
}

async function warten(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

interface Aufbau {
  feld: AttrappenFeld;
  stift: StiftAttrappe;
  ablage: ReturnType<typeof speicher>;
  meldungen: { text: string; art: string }[];
  ergebnis: { latex: string | null | undefined };
}

async function oeffnen(latex = 'x+', weiter: { stift?: StiftAttrappe; ablage?: ReturnType<typeof speicher> } = {}): Promise<Aufbau> {
  const { fabrik, felder } = attrappenFabrik();
  const stift = weiter.stift ?? stiftAttrappe();
  const ablage = weiter.ablage ?? speicher();
  const meldungen: { text: string; art: string }[] = [];
  const ergebnis: { latex: string | null | undefined } = { latex: undefined };
  formelWerkstattOeffnen({
    latex,
    original: latex,
    abgesetzt: false,
    feldFabrik: fabrik,
    verlauf: new WerkstattVerlauf(ablage),
    beruehrung: false,
    stift,
    melden: (text, art) => void meldungen.push({ text, art }),
    fertig: (l) => {
      ergebnis.latex = l;
    },
  });
  await warten();
  return { feld: felder[0], stift, ablage, meldungen, ergebnis };
}

const stiftKnopf = () => document.querySelector<HTMLButtonElement>('.kt-fw-aktionen [aria-label="Mit dem Stift schreiben"]');
const flaeche = () => document.querySelector<HTMLElement>('.kt-fw-stift-flaeche');
const tinte = () => document.querySelectorAll('.kt-fw-stift-tinte g path').length;
const latexFeld = () => document.querySelector<HTMLTextAreaElement>('.kt-fw-latex-eingabe')!;

function knopf(text: string): HTMLButtonElement {
  const treffer = [...document.querySelectorAll<HTMLButtonElement>('.kt-formel-werkstatt button')].find((b) => b.textContent === text || b.getAttribute('aria-label') === text);
  if (!treffer) throw new Error(`Knopf ${text} fehlt`);
  return treffer;
}

let zeiger = 10;

/** Ein Strich wie eine 7 mit dem Stift (oder der Maus): Aufsetzen, Bewegen, Abheben auf der Fläche. */
function strich(art: 'pen' | 'mouse' = 'pen'): void {
  const ziel = flaeche()!;
  const id = zeiger++;
  const punkte = [[40, 40], [90, 40], [70, 90], [60, 130]];
  const ereignis = (typ: string, [x, y]: number[]) =>
    ziel.dispatchEvent(new PointerEvent(typ, { pointerId: id, pointerType: art, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true }));
  ereignis('pointerdown', punkte[0]);
  for (const p of punkte.slice(1)) ereignis('pointermove', p);
  ereignis('pointerup', punkte[punkte.length - 1]);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  // jsdom rollt nicht; die Werkstatt holt die geöffnete Schreibfläche in den Blick.
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  vi.useRealTimers();
  document.querySelectorAll('.kt-formel-werkstatt').forEach((el) => el.remove());
});

describe('Stift in der Formel-Werkstatt', () => {
  test('Knopf öffnet die Schreibfläche unter dem Formelfeld, ohne Bildschirmtastatur, und merkt es sich', async () => {
    const a = await oeffnen();
    expect(stiftKnopf()?.getAttribute('aria-pressed')).toBe('false');
    expect(flaeche()).toBeNull();
    stiftKnopf()!.click();
    expect(flaeche()).not.toBeNull();
    expect(document.querySelector('.kt-fw-feld')?.nextElementSibling?.classList.contains('kt-fw-stift')).toBe(true);
    expect(stiftKnopf()?.getAttribute('aria-pressed')).toBe('true');
    expect(a.feld.tastatur).toBe(false);
    expect(new WerkstattVerlauf(a.ablage).stiftOffen).toBe(true);
    expect(flaeche()?.style.height).toBe('176px');
    stiftKnopf()!.click();
    expect(flaeche()).toBeNull();
    expect(a.feld.tastatur).toBe(true);
    expect(new WerkstattVerlauf(a.ablage).stiftOffen).toBe(false);
  });

  test('ein Strich, nach der Pause genau ein Auftrag, die 7 steht an der gewählten Stelle; Tausch gegen den Kandidaten', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    strich();
    expect(tinte()).toBe(1);
    expect(a.stift.auftraege).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.stift.auftraege).toHaveLength(1);
    expect(a.stift.auftraege[0]).toMatchObject({ vorrat: 'ziffern', flaeche: { hoehe: 176 } });
    expect(a.stift.auftraege[0].striche).toHaveLength(1);
    expect(a.feld.inhalt).toBe('x+7');
    expect(latexFeld().value).toBe('x+7');
    expect(tinte()).toBe(0);
    expect(document.querySelector('.kt-fw-stift-lage')?.textContent).toBe(T.stift.unsicher);
    knopf(T.stift.tauschen('1')).click();
    expect(a.feld.inhalt).toBe('x+1');
    expect(latexFeld().value).toBe('x+1');
    expect(document.querySelector(`[aria-label="${T.stift.tauschen('7')}"]`)).not.toBeNull();
    a.feld.tippen('x+1-');
    expect(document.querySelectorAll('.kt-fw-stift-kandidat')).toHaveLength(0);
  });

  test('Kandidaten heißen lesbar wie Kacheln und Tasten, nie LaTeX; der Tausch setzt das LaTeX ein', async () => {
    const a = await oeffnen();
    a.stift.antwort = async () => ({
      text: '\\alpha',
      kandidaten: [{ text: '\\alpha', zuverlaessigkeit: 0.5 }, { text: '\\le', zuverlaessigkeit: 0.3 }, { text: 'a', zuverlaessigkeit: 0.2 }],
    });
    stiftKnopf()!.click();
    strich();
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.feld.inhalt).toBe('x+\\alpha');
    const kandidaten = [...document.querySelectorAll('.kt-fw-stift-kandidat')];
    expect(kandidaten.map((k) => k.getAttribute('aria-label'))).toEqual(['Gegen Kleiner gleich tauschen', 'Gegen a tauschen']);
    expect(kandidaten.map((k) => (k as HTMLElement).title)).toEqual(['Gegen Kleiner gleich tauschen', 'Gegen a tauschen']);
    knopf('Gegen Kleiner gleich tauschen').click();
    expect(a.feld.inhalt).toBe('x+\\le');
    expect(document.querySelector('[aria-label="Gegen Alpha tauschen"]')).not.toBeNull();
  });

  test('ein Platzhalter gewählt: das Ergebnis ersetzt ihn, die Schreibmarke steht dahinter', async () => {
    const a = await oeffnen('\\frac{?}{?}');
    stiftKnopf()!.click();
    a.feld.waehlen(6, 7);
    strich();
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.feld.inhalt).toBe('\\frac{7}{?}');
    expect(a.feld.auswahl).toEqual([7, 7]);
  });

  test('eine andere Stelle wählen, während geschrieben wird: sofort umwandeln, Ergebnis an die alte Stelle', async () => {
    const a = await oeffnen('\\frac{?}{?}');
    stiftKnopf()!.click();
    a.feld.waehlen(6, 7);
    strich();
    a.feld.waehlen(9, 10);
    await vi.advanceTimersByTimeAsync(0);
    expect(a.stift.auftraege).toHaveLength(1);
    expect(a.feld.inhalt).toBe('\\frac{7}{?}');
    expect(a.feld.auswahl).toEqual([9, 10]);
  });

  test('mit dem Stift außerhalb der Fläche aufsetzen wandelt sofort um, eine aufgelegte Hand nicht', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    strich();
    document.querySelector('.kt-fw-vorschau')!.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(a.stift.auftraege).toHaveLength(0);
    document.querySelector('.kt-fw-vorschau')!.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'pen', bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(a.stift.auftraege).toHaveLength(1);
    expect(a.feld.inhalt).toBe('x+7');
  });

  test('die Maus schreibt auch', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    strich('mouse');
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.feld.inhalt).toBe('x+7');
  });

  test('Fehler: Meldung in Klartext mit Folge, die Striche bleiben; Umwandeln sendet sie wieder', async () => {
    const a = await oeffnen();
    const satz = 'Der Sync-Dienst ist nicht erreichbar. Die Striche bleiben im Feld. Versuch es gleich noch einmal.';
    a.stift.antwort = async () => {
      throw new ZeichenFehler(satz);
    };
    stiftKnopf()!.click();
    strich();
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.meldungen).toEqual([{ text: satz, art: 'fehler' }]);
    expect(tinte()).toBe(1);
    expect(a.feld.inhalt).toBe('x+');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(a.stift.auftraege).toHaveLength(1);
    a.stift.antwort = async () => ({ text: '3', kandidaten: [{ text: '3', zuverlaessigkeit: 1 }] });
    knopf(T.stift.umwandeln).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.feld.inhalt).toBe('x+3');
    expect(tinte()).toBe(0);
    expect(document.querySelectorAll('.kt-fw-stift-kandidat')).toHaveLength(0);
  });

  test('nichts erkannt: Meldung nennt den Vorrat; Formelzeichen gewählt liest die Striche noch einmal und merkt es sich', async () => {
    const a = await oeffnen();
    a.stift.antwort = async (auftrag) =>
      auftrag.vorrat === 'ziffern' ? { text: '', kandidaten: [] } : { text: '\\alpha', kandidaten: [{ text: '\\alpha', zuverlaessigkeit: 1 }] };
    stiftKnopf()!.click();
    strich();
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.meldungen).toEqual([{ text: T.stift.nichtErkannt.ziffern, art: 'info' }]);
    expect(tinte()).toBe(1);
    knopf(T.stift.vorraete.formelzeichen).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.stift.auftraege.map((x) => x.vorrat)).toEqual(['ziffern', 'formelzeichen']);
    expect(a.feld.inhalt).toBe('x+\\alpha');
    expect(knopf(T.stift.vorraete.formelzeichen).getAttribute('aria-pressed')).toBe('true');
    expect(new WerkstattVerlauf(a.ablage).zeichenvorrat).toBe('formelzeichen');
  });

  test('Striche löschen leert die Fläche, ohne Auftrag', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    strich();
    knopf(T.stift.loeschen).click();
    expect(tinte()).toBe(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(a.stift.auftraege).toHaveLength(0);
  });

  test('ohne Dienst: Knopf gesperrt mit Grund, Antippen sagt ihn; kommt der Dienst, öffnet die gemerkte Fläche', async () => {
    const stift = stiftAttrappe();
    stift.grund = 'Der Sync-Dienst ist gerade nicht erreichbar.';
    const ablage = speicher();
    new WerkstattVerlauf(ablage).stiftOffen = true;
    const a = await oeffnen('x', { stift, ablage });
    expect(stiftKnopf()?.getAttribute('aria-disabled')).toBe('true');
    expect(stiftKnopf()?.title).toBe(stift.grund);
    expect(flaeche()).toBeNull();
    stiftKnopf()!.click();
    expect(a.meldungen).toEqual([{ text: stift.grund, art: 'info' }]);
    expect(flaeche()).toBeNull();
    stift.aendern(null);
    expect(flaeche()).not.toBeNull();
    expect(stiftKnopf()?.getAttribute('aria-disabled')).toBe('false');
    // Geht der Dienst weg, bleibt die offene Fläche und sagt es.
    stift.aendern('Die Handschrift-Erkennung ist gerade nicht bereit.');
    expect(flaeche()).not.toBeNull();
    expect(document.querySelector('.kt-fw-stift-lage')?.textContent).toBe('Die Handschrift-Erkennung ist gerade nicht bereit.');
  });

  test('Formel nur im LaTeX: keine Fläche, Knopf sagt warum', async () => {
    const ablage = speicher();
    new WerkstattVerlauf(ablage).stiftOffen = true;
    await oeffnen('\\foobar x', { ablage });
    expect(flaeche()).toBeNull();
    expect(stiftKnopf()?.title).toBe(T.stift.nurLatex);
    tippenLatex('x');
    expect(flaeche()).not.toBeNull();
  });

  test('Formel wird bei offener Fläche nur LaTeX: Fläche und Striche bleiben, die Leiste sagt warum', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    strich();
    tippenLatex('x+\\foo');
    expect(flaeche()).not.toBeNull();
    expect(tinte()).toBe(1);
    expect(document.querySelector('.kt-fw-stift-lage')?.textContent).toBe(T.stift.nurLatex);
    expect(a.feld.tastatur).toBe(false);
    // Die Pause endet: Die Stelle vom ersten Strich gilt nicht mehr, nichts landet, die Striche bleiben. Die Meldung
    // sagt, dass die Formel nur im LaTeX steht (eine Stelle wählen ginge im gesperrten Feld nicht).
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.stift.auftraege).toHaveLength(0);
    expect(a.meldungen.map((m) => m.text)).toEqual([T.stift.keineStelle]);
    expect(tinte()).toBe(1);
    // Fertig schließt nicht, solange Striche stehen.
    knopf(T.fertig).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.ergebnis.latex).toBeUndefined();
    // Wieder verständlich: Die Leiste ist frei, Jetzt umwandeln setzt an der gewählten Stelle ein.
    tippenLatex('x+');
    expect(document.querySelector('.kt-fw-stift-lage')?.textContent).toBe('');
    knopf(T.stift.umwandeln).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.feld.inhalt).toBe('x+7');
    expect(tinte()).toBe(0);
  });

  test('Striche, solange die Formel nur LaTeX ist: sie bleiben stehen, die Meldung sagt warum und wie weiter', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    tippenLatex('x+\\foo');
    strich();
    await vi.advanceTimersByTimeAsync(1000);
    expect(a.stift.auftraege).toHaveLength(0);
    expect(a.meldungen.map((m) => m.text)).toEqual([T.stift.keineStelle]);
    expect(tinte()).toBe(1);
    knopf(T.stift.umwandeln).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.meldungen.map((m) => m.text)).toEqual([T.stift.keineStelle, T.stift.keineStelle]);
    tippenLatex('x+');
    knopf(T.stift.umwandeln).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.feld.inhalt).toBe('x+7');
  });

  test('Fertig wandelt erst um, was auf der Fläche steht, und schließt dann mit der Formel', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    strich();
    knopf(T.fertig).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.ergebnis.latex).toBe('x+7');
    expect(document.querySelector('.kt-formel-werkstatt')).toBeNull();
  });

  test('Fertig mit Strichen, die nicht gelesen wurden: bleibt offen und sagt warum', async () => {
    const a = await oeffnen();
    a.stift.antwort = async () => ({ text: '', kandidaten: [] });
    stiftKnopf()!.click();
    strich();
    knopf(T.fertig).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.ergebnis.latex).toBeUndefined();
    expect(a.meldungen.map((m) => m.text)).toEqual([T.stift.nichtErkannt.ziffern]);
    knopf(T.fertig).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.ergebnis.latex).toBeUndefined();
    expect(a.meldungen.map((m) => m.text)).toEqual([T.stift.nichtErkannt.ziffern, T.stift.stehenNoch]);
    knopf(T.stift.loeschen).click();
    knopf(T.fertig).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.ergebnis.latex).toBe('x+');
  });

  test('Abbrechen beendet die Fläche, ein späteres Ergebnis kommt nirgends an', async () => {
    const a = await oeffnen();
    let antwort: (l: ZeichenLesung) => void = () => undefined;
    a.stift.antwort = () => new Promise((ok) => (antwort = ok));
    stiftKnopf()!.click();
    strich();
    await vi.advanceTimersByTimeAsync(1000);
    knopf(T.abbrechen).click();
    knopf(T.verwerfen).click();
    expect(a.ergebnis.latex).toBeNull();
    antwort({ text: '7', kandidaten: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(a.feld.inhalt).toBe('x+');
  });
});

describe('Striche gehen nur nach Rückfrage verloren', () => {
  const aktionen = () => document.querySelector('.kt-fw-aktionen')?.textContent ?? '';
  const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

  /** Werkstatt mit offener Fläche und einem Strich, den die Erkennung nicht liest: Er bleibt stehen. */
  async function mitStehendemStrich(): Promise<Aufbau> {
    const a = await oeffnen();
    a.stift.antwort = async () => ({ text: '', kandidaten: [] });
    stiftKnopf()!.click();
    strich();
    await vi.advanceTimersByTimeAsync(1000);
    expect(tinte()).toBe(1);
    return a;
  }

  test('Stift aus mit stehenden Strichen fragt; Weiter bearbeiten behält sie, Verwerfen schaltet aus', async () => {
    const a = await mitStehendemStrich();
    stiftKnopf()!.click();
    expect(aktionen()).toContain(T.stricheVerwerfenFrage);
    expect(flaeche()).not.toBeNull();
    knopf(T.weiter).click();
    expect(tinte()).toBe(1);
    expect(stiftKnopf()?.getAttribute('aria-pressed')).toBe('true');
    stiftKnopf()!.click();
    knopf(T.verwerfen).click();
    expect(flaeche()).toBeNull();
    expect(stiftKnopf()?.getAttribute('aria-pressed')).toBe('false');
    expect(new WerkstattVerlauf(a.ablage).stiftOffen).toBe(false);
    expect(a.ergebnis.latex).toBeUndefined();
  });

  test('Abbrechen mit Strichen bei unveränderter Formel fragt; Verwerfen schließt', async () => {
    const a = await mitStehendemStrich();
    knopf(T.abbrechen).click();
    expect(a.ergebnis.latex).toBeUndefined();
    expect(aktionen()).toContain(T.stricheVerwerfenFrage);
    knopf(T.verwerfen).click();
    expect(a.ergebnis.latex).toBeNull();
  });

  test('Escape mit Strichen, die gerade erst geschrieben sind, fragt ebenso', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    strich();
    escape();
    expect(a.ergebnis.latex).toBeUndefined();
    expect(aktionen()).toContain(T.stricheVerwerfenFrage);
  });

  test('geänderte Formel und Striche: eine Frage nennt beides', async () => {
    await mitStehendemStrich();
    tippenLatex('x+1');
    knopf(T.abbrechen).click();
    expect(aktionen()).toContain(T.allesVerwerfenFrage);
  });

  test('ohne Striche keine Rückfrage: Stift aus schaltet aus, Abbrechen schließt', async () => {
    const a = await oeffnen();
    stiftKnopf()!.click();
    stiftKnopf()!.click();
    expect(flaeche()).toBeNull();
    stiftKnopf()!.click();
    knopf(T.abbrechen).click();
    expect(a.ergebnis.latex).toBeNull();
  });
});

function tippenLatex(text: string): void {
  const f = latexFeld();
  f.value = text;
  f.dispatchEvent(new Event('input'));
}

describe('Stift über den Editor-Kontext', () => {
  test('mit `formelStift` im Kontext hat die Werkstatt den Stift, Meldungen gehen an den Kontext; ohne keinen', async () => {
    const stift = stiftAttrappe();
    stift.grund = 'Kein Dienst.';
    const e = editorMit('Text $x$ hier');
    kontext.formelStift = stift;
    try {
      e.view.dom.querySelector<HTMLElement>('.kt-formel')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await warten();
      expect(stiftKnopf()).not.toBeNull();
      stiftKnopf()!.click();
      expect(editorMeldungen.at(-1)).toEqual({ text: 'Kein Dienst.', art: 'info' });
      knopf(T.abbrechen).click();
      kontext.formelStift = undefined;
      e.view.dom.querySelector<HTMLElement>('.kt-formel')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await warten();
      expect(document.querySelector('.kt-formel-werkstatt')).not.toBeNull();
      expect(stiftKnopf()).toBeNull();
    } finally {
      kontext.formelStift = undefined;
      e.destroy();
    }
  });
});
