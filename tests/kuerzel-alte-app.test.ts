/**
 * Kürzel der alten App: Mod+O, Mod+Shift+O, Mod+Shift+S, Mod+G und Mod+Shift+G stehen im Register. Keins
 * davon behält der Browser für sich (anders als Mod+N), darum gelten sie in App und Browser gleich. Gegenproben: keine
 * Taste ist doppelt belegt, "Ordner öffnen" und "Datei öffnen" gibt es nur mit echten Dateien, "Speichern unter" nur
 * bei einem einzelnen Dokument mit Ort zur Wahl, Weitersuchen ohne Treffer öffnet die Suche.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { EntwurfBereich } from '../src/ablage/gemeinsam';
import { gut } from '../src/ablage/schnittstelle';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { ausfuehren, befehl, registrieren, tastenAnmelden, type Befehl, type Kuerzel } from '../src/kern/befehle';
import { erstelleEditor } from '../src/editor';
import type { EditorKontext, MarkdownCraftEditor } from '../src/editor/vertrag';
import { LEERE_ANFRAGE, sucheSetzen, suchZustand } from '../src/editor/menues/suchen';
import { huellenBefehle, weitersuchen } from '../src/oberflaeche/befehle';
import { ablage } from '../src/oberflaeche/dienste/ablage';
import { einzeldateiZiele, einzeldateiZieleSetzen } from '../src/oberflaeche/start/oeffnen';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { menueAufbauen, type MenuePunkt } from '../src/oberflaeche/tauri/menue';

const NEU: Record<string, string> = {
  'datei.dateiOeffnen': 'Mod+O',
  'datei.ordnerOeffnen': 'Mod+Shift+O',
  'datei.speichernUnter': 'Mod+Shift+S',
  'bearbeiten.weitersuchen': 'Mod+G',
  'bearbeiten.zuruecksuchen': 'Mod+Shift+G',
};

/** Gültiges Kürzel je Variante, wie `gueltigesKuerzel` es in der App bzw. im Browser wählt. */
function kuerzelIn(k: Kuerzel | undefined, variante: 'app' | 'web', plattform: 'mac' | 'andere'): string | null {
  if (!k) return null;
  if (variante === 'web' && k.web !== undefined) return k.web;
  return (plattform === 'mac' ? k.mac : k.andere) ?? k.alle ?? null;
}

const kontext: EditorKontext = {
  seitenPfad: () => 'Seite.md',
  anhangSpeichern: async () => 'assets/datei',
  anhangSchreiben: async () => {},
  anhangLesen: async () => null,
  anzeigeUrl: async (v) => v,
  seitenSuchen: () => [],
  linkAufSeite: (pfad) => pfad,
  linkOeffnen: () => {},
  seiteAnlegen: async () => null,
  unterseiten: () => [],
  melden: () => {},
  dunkel: () => false,
  zeichnungQuelle: () => '',
};

let editor: MarkdownCraftEditor | null = null;

beforeEach(() => {
  sitzung.ansicht = 'bearbeiten';
  sitzung.suchenOffen = false;
  sitzung.speichernUnterOffen = false;
});

afterEach(() => {
  sitzung.editor = null;
  editor?.zerstoeren();
  editor = null;
  dokumente.zustand.aktuell = null;
  arbeitsbereich.schliessen();
  document.body.replaceChildren();
});

describe('Kürzel der alten App im Register', () => {
  it('stehen an den Befehlen und gelten in App und Browser gleich', () => {
    const befehle = huellenBefehle();
    for (const [id, taste] of Object.entries(NEU)) {
      const b = befehle.find((x) => x.id === id);
      expect(b?.kuerzel, id).toEqual({ alle: taste });
    }
  });

  it('Gegenprobe: keine Taste ist doppelt belegt, in keiner Variante', () => {
    const befehle: Befehl[] = huellenBefehle();
    const tastenVon = (liste: Befehl[], variante: 'app' | 'web', plattform: 'mac' | 'andere') =>
      liste.map((b) => kuerzelIn(b.kuerzel, variante, plattform)).filter((k): k is string => !!k);
    for (const variante of ['app', 'web'] as const) {
      for (const plattform of ['mac', 'andere'] as const) {
        const huelle = tastenVon(befehle.filter((b) => !b.imEditor), variante, plattform);
        const editor = tastenVon(befehle.filter((b) => b.imEditor), variante, plattform);
        for (const tasten of [huelle, editor]) {
          expect(tasten.filter((k, i) => tasten.indexOf(k) !== i), `${variante} ${plattform}`).toEqual([]);
        }
        // Einzige gewollte Überschneidung: Mod+K ist im Editor mit Textauswahl der Link, sonst die Schnellsuche.
        expect(editor.filter((k) => huelle.includes(k)), `${variante} ${plattform}`).toEqual(['Mod+K']);
      }
    }
  });

  it('stehen im Menü der App mit ihrer Taste', () => {
    const befehle = huellenBefehle();
    const menue = menueAufbauen({ befehle, plattform: 'mac', kuerzel: (b) => kuerzelIn(b.kuerzel, 'app', 'mac'), zuletzt: [] });
    const punkte = (m: MenuePunkt[]): MenuePunkt[] => m.flatMap((p) => (p.art === 'unter' ? punkte(p.punkte) : [p]));
    const alle = punkte(menue);
    const taste = (id: string) => alle.find((p) => p.art === 'befehl' && p.id === id) as { beschleuniger?: string } | undefined;
    expect(taste('datei.dateiOeffnen')?.beschleuniger).toBe('CmdOrCtrl+O');
    expect(taste('datei.ordnerOeffnen')?.beschleuniger).toBe('CmdOrCtrl+Shift+O');
    expect(taste('datei.speichernUnter')?.beschleuniger).toBe('CmdOrCtrl+Shift+S');
    expect(taste('bearbeiten.weitersuchen')?.beschleuniger).toBe('CmdOrCtrl+G');
    expect(taste('bearbeiten.zuruecksuchen')?.beschleuniger).toBe('CmdOrCtrl+Shift+G');
    const bearbeiten = menue.find((m) => m.titel === 'Bearbeiten')!.punkte.filter((p) => p.art === 'befehl').map((p) => (p as { id: string }).id);
    expect(bearbeiten.slice(0, 3)).toEqual(['bearbeiten.suchen', 'bearbeiten.weitersuchen', 'bearbeiten.zuruecksuchen']);
  });
});

describe('Ordner öffnen (Mod+Shift+O) und Datei öffnen (Mod+O)', () => {
  /** Anschlag wie im Browser; die Prüfumgebung ist kein Mac, Mod ist Strg. */
  const anschlag = (shift: boolean) =>
    new KeyboardEvent('keydown', { key: shift ? 'O' : 'o', code: 'KeyO', ctrlKey: true, shiftKey: shift, bubbles: true, cancelable: true });

  async function mitAblage(echteDateien: boolean, pruefen: (waehlen: { ordner: unknown[]; datei: unknown[] }) => void | Promise<void>): Promise<void> {
    vi.spyOn(ablage, 'echteDateien', 'get').mockReturnValue(echteDateien);
    // Die Auswahl bleibt offen: Der Test sieht nur, ob sie aufging.
    const ordner = vi.spyOn(ablage, 'ordnerWaehlen').mockReturnValue(new Promise(() => {}));
    const datei = vi.spyOn(ablage, 'dateiWaehlen').mockReturnValue(new Promise(() => {}));
    const ab = registrieren(...huellenBefehle());
    const tasten = tastenAnmelden();
    try {
      await pruefen({ ordner: ordner.mock.calls, datei: datei.mock.calls });
    } finally {
      tasten();
      ab();
      vi.restoreAllMocks();
    }
  }

  it('sind gesperrt und tun nichts, wo es keine echten Dateien gibt', async () => {
    await mitAblage(false, async (waehlen) => {
      for (const id of ['datei.ordnerOeffnen', 'datei.dateiOeffnen']) expect(befehl(id)?.verfuegbar?.(), id).toBe(false);
      expect(ausfuehren('datei.ordnerOeffnen')).toBe(false);
      for (const shift of [true, false]) {
        const taste = anschlag(shift);
        document.body.dispatchEvent(taste);
        expect(taste.defaultPrevented, shift ? 'Mod+Shift+O' : 'Mod+O').toBe(false);
      }
      await new Promise((r) => setTimeout(r, 0));
      expect(waehlen).toEqual({ ordner: [], datei: [] });
    });
  });

  it('Gegenprobe: mit echten Dateien wählt Mod+Shift+O einen Ordner und Mod+O eine Datei', async () => {
    await mitAblage(true, async (waehlen) => {
      for (const id of ['datei.ordnerOeffnen', 'datei.dateiOeffnen']) expect(befehl(id)?.verfuegbar?.(), id).toBe(true);
      const ordnerTaste = anschlag(true);
      document.body.dispatchEvent(ordnerTaste);
      expect(ordnerTaste.defaultPrevented).toBe(true);
      document.body.dispatchEvent(anschlag(false));
      // Erst schließen laufende Eingaben ab, dann geht die Auswahl auf, noch in der Geste des Anschlags.
      await vi.waitFor(() => expect(waehlen).toEqual({ ordner: [[]], datei: [[]] }));
    });
  });
});

describe('Speichern unter (Mod+Shift+S)', () => {
  it('öffnet bei einem einzelnen Dokument die Auswahl am Kopf', async () => {
    const vorher = einzeldateiZiele();
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async () => gut(new EntwurfBereich('x', 'x')) });
    const ab = registrieren(...huellenBefehle());
    try {
      await arbeitsbereich.oeffnen(new EntwurfBereich('entwurf-1', 'Neu'));
      dokumente.zustand.aktuell = { pfad: undefined, titel: 'Neu', text: '', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
      sitzung.darstellungOffen = true;
      expect(ausfuehren('datei.speichernUnter')).toBe(true);
      expect(sitzung.speichernUnterOffen).toBe(true);
      expect(sitzung.darstellungOffen).toBe(false);
    } finally {
      ab();
      einzeldateiZieleSetzen(vorher);
    }
  });

  it('Gegenprobe: ohne Ort zur Wahl und ohne offenes Dokument nicht verfügbar', async () => {
    const vorher = einzeldateiZiele();
    einzeldateiZieleSetzen({});
    const ab = registrieren(...huellenBefehle());
    try {
      expect(befehl('datei.speichernUnter')?.verfuegbar?.()).toBe(false);
      await arbeitsbereich.oeffnen(new EntwurfBereich('entwurf-1', 'Neu'));
      dokumente.zustand.aktuell = { pfad: undefined, titel: 'Neu', text: '', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown' };
      expect(befehl('datei.speichernUnter')?.verfuegbar?.()).toBe(false);
      expect(ausfuehren('datei.speichernUnter')).toBe(false);
      expect(sitzung.speichernUnterOffen).toBe(false);
    } finally {
      ab();
      einzeldateiZieleSetzen(vorher);
    }
  });
});

describe('Weitersuchen und Zurücksuchen (Mod+G, Mod+Shift+G)', () => {
  function mitEditor(markdown: string): MarkdownCraftEditor {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    editor = erstelleEditor(ziel, markdown, kontext, { modus: 'bearbeiten' });
    sitzung.editor = editor;
    return editor;
  }

  const aktuell = (e: MarkdownCraftEditor) => suchZustand(e.tiptap.state)?.aktuell;

  it('springt durch die Treffer der offenen Suche, auch über das Ende hinaus', () => {
    const e = mitEditor('Apfel, Apfel und noch ein Apfel\n');
    sitzung.suchenOffen = true;
    sucheSetzen(e.tiptap, { ...LEERE_ANFRAGE, text: 'Apfel' });
    expect(aktuell(e)).toBe(0);
    weitersuchen(1);
    expect(aktuell(e)).toBe(1);
    weitersuchen(1);
    weitersuchen(1);
    expect(aktuell(e)).toBe(0);
    weitersuchen(-1);
    expect(aktuell(e)).toBe(2);
    expect(sitzung.suchenOffen).toBe(true);
  });

  it('Gegenprobe: ohne offene Suche öffnet es die Suche und springt nicht', () => {
    const e = mitEditor('Apfel und Apfel\n');
    expect(e.weitersuchen?.(1)).toBe(false);
    weitersuchen(1);
    expect(sitzung.suchenOffen).toBe(true);
    expect(aktuell(e)).toBe(0);
  });
});
