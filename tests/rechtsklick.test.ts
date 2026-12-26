/**
 * Rechtsklick überall mit dem Menü der Stelle, Übersetzen und Vorlesen gesperrt mit Grund statt verschwunden,
 * und die Sprach-Einträge im Menü des Textes. Jede Prüfung hat ihre Gegenprobe (Browsermenü bleibt, Eintrag fehlt).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { AnbindungenDienst } from '../src/kern/anbindungen.svelte';
import { rechtsklick, rechtsklickAnbinden, rechtsklickZiel } from '../src/oberflaeche/zustand/rechtsklick.svelte';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor, SprachAnbindung } from '../src/editor/vertrag';
import { kontextTeile } from '../src/editor/menues/kontextmenue';
import type { MenueTeil } from '../src/editor/erweiterungen/bloecke/gemeinsam/schwebend';
import { T } from '../src/texte/editor-menues';
import { ANBINDUNG_TEXTE } from '../src/texte/kern';

const OHNE = { behandelt: false, umschalt: false, finger: false, textMarkiert: false };

function bau(html: string): HTMLElement {
  const wurzel = document.createElement('div');
  wurzel.innerHTML = html;
  document.body.append(wurzel);
  return wurzel;
}

afterEach(() => {
  document.body.replaceChildren();
  rechtsklick.ort = null;
});

describe('Wohin ein Rechtsklick führt', () => {
  it('Fläche der Seite: Seitenmenü; sonst keins', () => {
    const w = bau('<main data-rechtsklick="seite"><p id="rand">Rand</p></main><aside><p id="leiste">Leiste</p></aside>');
    expect(rechtsklickZiel(w.querySelector('#rand'), OHNE)).toBe('seite');
    expect(rechtsklickZiel(w.querySelector('#leiste'), OHNE)).toBe('keins');
  });

  it('Felder, Code, Links und Bilder behalten das Browsermenü, auch auf der Seite', () => {
    const w = bau(
      '<main data-rechtsklick="seite"><input id="feld"><textarea id="text"></textarea><div class="cm-editor"><span id="code">x</span></div>' +
        '<a id="link" href="https://beispiel.test">Link</a><img id="bild" alt=""><div contenteditable="true"><b id="editor">x</b></div></main>',
    );
    for (const id of ['feld', 'text', 'code', 'link', 'bild', 'editor']) expect(rechtsklickZiel(w.querySelector(`#${id}`), OHNE), id).toBe('browser');
  });

  it('Umschalt, Finger und markierter Text lassen den Browser, ein behandelter Klick bleibt unberührt', () => {
    const rand = bau('<main data-rechtsklick="seite"><p id="rand">Rand</p></main>').querySelector('#rand');
    expect(rechtsklickZiel(rand, { ...OHNE, umschalt: true })).toBe('browser');
    expect(rechtsklickZiel(rand, { ...OHNE, finger: true })).toBe('browser');
    expect(rechtsklickZiel(rand, { ...OHNE, textMarkiert: true })).toBe('browser');
    expect(rechtsklickZiel(rand, { ...OHNE, behandelt: true })).toBeNull();
  });

  it('im Fenster: Seitenmenü am Zeiger, Feld bleibt beim Browser, ein eigenes Menü geht vor', () => {
    const w = bau('<main data-rechtsklick="seite"><p id="rand">Rand</p><input id="feld"></main><nav id="leiste">x</nav>');
    const ab = rechtsklickAnbinden(window);
    const klick = (ziel: Element, vorher?: (e: MouseEvent) => void) => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 120, clientY: 80 });
      if (vorher) ziel.addEventListener('contextmenu', vorher as EventListener, { once: true });
      ziel.dispatchEvent(e);
      return e;
    };
    try {
      expect(klick(w.querySelector('#rand')!).defaultPrevented).toBe(true);
      expect(rechtsklick.ort).toEqual({ x: 120, y: 80 });
      rechtsklick.ort = null;
      expect(klick(w.querySelector('#feld')!).defaultPrevented).toBe(false);
      expect(rechtsklick.ort).toBeNull();
      // Leiste ohne eigenes Menü: kein Browsermenü, aber auch kein Seitenmenü.
      expect(klick(w.querySelector('#leiste')!).defaultPrevented).toBe(true);
      expect(rechtsklick.ort).toBeNull();
      // Ein Menü der Stelle (etwa der Seitenbaum) hat schon übernommen.
      expect(klick(w.querySelector('#rand')!, (e) => e.preventDefault()).defaultPrevented).toBe(true);
      expect(rechtsklick.ort).toBeNull();
    } finally {
      ab();
    }
  });
});

describe('Lage einer Anbindung', () => {
  const API = 'https://markdowncraft.test/api/v1';
  function dienst(stand: { eingerichtet: boolean; erreichbar: boolean; bereit: boolean }, weg = { an: false }) {
    const abrufen = (async (eingabe: RequestInfo | URL) => {
      if (weg.an) throw new TypeError('Failed to fetch');
      const pfad = String(eingabe).slice(API.length);
      const zustand = { id: 'vorlesen', name: 'Vertonung', adresse: 'https://stimme.test', letzte_pruefung: null, meldung: 'Die Vertonung antwortet nicht.', ...stand };
      return new Response(JSON.stringify(pfad === '/anbindungen' ? [zustand] : []), { headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    return new AnbindungenDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen, fenster: undefined });
  }

  it('bereit, gesperrt mit Ursache und Grund, oder fehlt', async () => {
    const bereit = dienst({ eingerichtet: true, erreichbar: true, bereit: true });
    await bereit.starten();
    expect(bereit.lage('vorlesen')).toEqual({ art: 'bereit' });
    expect(bereit.lage('uebersetzen')).toEqual({ art: 'fehlt' });

    const stumm = dienst({ eingerichtet: true, erreichbar: false, bereit: false });
    await stumm.starten();
    expect(stumm.lage('vorlesen')).toEqual({ art: 'gesperrt', ursache: 'stumm', grund: 'Die Vertonung antwortet nicht.' });

    const abgewiesen = dienst({ eingerichtet: true, erreichbar: true, bereit: false });
    await abgewiesen.starten();
    expect(abgewiesen.lage('vorlesen')).toMatchObject({ art: 'gesperrt', ursache: 'abgewiesen' });

    const nie = dienst({ eingerichtet: false, erreichbar: false, bereit: false });
    await nie.starten();
    expect(nie.lage('vorlesen')).toEqual({ art: 'fehlt' });
  });

  it('ohne Sync-Dienst bleibt eine eingerichtete Anbindung sichtbar, gesperrt', async () => {
    const weg = { an: false };
    const d = dienst({ eingerichtet: true, erreichbar: true, bereit: true }, weg);
    await d.starten();
    weg.an = true;
    await d.aktualisieren();
    expect(d.lage('vorlesen')).toEqual({ art: 'gesperrt', ursache: 'getrennt', grund: ANBINDUNG_TEXTE.dienstGetrennt });
  });
});

describe('Sprache im Menü des Textes', () => {
  const offen: MarkdownCraftEditor[] = [];
  afterEach(() => offen.splice(0).forEach((e) => e.zerstoeren()));

  function mitSprache(sprache: Partial<SprachAnbindung>): { e: MarkdownCraftEditor; vorlesen: ReturnType<typeof vi.fn> } {
    const vorlesen = vi.fn();
    const voll: SprachAnbindung = {
      uebersetzenMoeglich: () => false,
      vorlesenMoeglich: () => true,
      uebersetzenGesperrt: () => null,
      vorlesenGesperrt: () => null,
      beiAenderung: () => () => {},
      sprachen: () => [],
      zielsprache: () => 'en',
      zielspracheSetzen: () => {},
      sprachName: (id) => id,
      uebersetzen: async () => ({ stuecke: [], modell: '', ms: 0 }) as never,
      vorlesen,
      textVorlesen: () => {},
      ...sprache,
    };
    const kontext: EditorKontext = {
      seitenPfad: () => 'Seite.md',
      anhangSpeichern: async () => 'assets/datei',
      anhangSchreiben: async () => {},
      anhangLesen: async () => null,
      anzeigeUrl: async (v) => v,
      seitenSuchen: () => [],
      linkAufSeite: (pfad) => pfad,
      linkOeffnen: vi.fn(),
      seiteAnlegen: async () => null,
      unterseiten: () => [],
      melden: vi.fn(),
      dunkel: () => false,
      zeichnungQuelle: () => '',
      sprache: voll,
    };
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, 'Erster Absatz.\n\nZweiter Absatz mit Wort darin.\n\nDritter Absatz.', kontext);
    offen.push(e);
    return { e, vorlesen };
  }

  function posVon(e: MarkdownCraftEditor, wort: string): number {
    let von = -1;
    e.tiptap.state.doc.descendants((k, pos) => {
      if (von === -1 && k.isText && k.text?.includes(wort)) von = pos + k.text.indexOf(wort);
    });
    return von;
  }

  function eintrag(teile: MenueTeil[], name: string) {
    return teile.find((t): t is Extract<MenueTeil, { art: 'eintrag' }> => t.art === 'eintrag' && t.titel === name);
  }

  it('ohne Auswahl: ab dem Anfang des Absatzes bis zum Ende vorlesen', () => {
    const { e, vorlesen } = mitSprache({});
    const pos = posVon(e, 'Wort');
    const teile = kontextTeile(e.tiptap, null, { pos, ziel: null, finger: false });
    const ab = eintrag(teile, T.kontext.abHierVorlesen)!;
    expect(ab.gesperrt).toBe(false);
    ab.aktion();
    const absatz = posVon(e, 'Zweiter');
    expect(vorlesen).toHaveBeenCalledWith(absatz, e.tiptap.state.doc.content.size);
    expect(eintrag(teile, T.kontext.auswahlVorlesen)).toBeUndefined();
  });

  it('mit Auswahl: genau die Auswahl vorlesen', () => {
    const { e, vorlesen } = mitSprache({});
    const von = posVon(e, 'Absatz mit');
    e.tiptap.commands.setTextSelection({ from: von, to: von + 10 });
    const teile = kontextTeile(e.tiptap, null, { pos: von + 2, ziel: null, finger: false });
    eintrag(teile, T.kontext.auswahlVorlesen)!.aktion();
    expect(vorlesen).toHaveBeenCalledWith(von, von + 10);
  });

  it('gesperrt mit Grund, solange die Vertonung nicht antwortet; nicht eingerichtet fehlt der Eintrag', () => {
    const gesperrt = mitSprache({ vorlesenMoeglich: () => false, vorlesenGesperrt: () => 'Die Vertonung antwortet nicht.' });
    const teile = kontextTeile(gesperrt.e.tiptap, null, { pos: posVon(gesperrt.e, 'Wort'), ziel: null, finger: false });
    expect(eintrag(teile, T.kontext.abHierVorlesen)).toMatchObject({ gesperrt: true, hinweis: 'Die Vertonung antwortet nicht.' });

    const ohne = mitSprache({ vorlesenMoeglich: () => false, vorlesenGesperrt: () => null });
    const leer = kontextTeile(ohne.e.tiptap, null, { pos: posVon(ohne.e, 'Wort'), ziel: null, finger: false });
    expect(eintrag(leer, T.kontext.abHierVorlesen)).toBeUndefined();
  });
});
