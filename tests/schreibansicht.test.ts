/**
 * Fokus und Schreibmaschine. Wann sie wirken, was sie aus der Arbeitsfläche nehmen, Esc, das Zurücktreten der
 * Absätze im Editor, das Rechnen der Schreibmaschine und die Schalter im nativen Menü.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { TextSelection } from '@tiptap/pm/state';
import { erstelleEditor } from '../src/editor';
import type { MarkdownCraftEditor } from '../src/editor/vertrag';
import { FOKUS_FLAECHE, FOKUS_HIER } from '../src/editor/erweiterungen/basis/fokusabsatz';
import { dokumente, type OffenesDokumentVoll } from '../src/kern/dokument.svelte';
import { einstellungen, einstellungenLesen, vorgaben, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { befehl, registrieren, tastenAnmelden, type Befehl } from '../src/kern/befehle';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { gliederungSichtbar, gliederungZeigen, leisteSichtbar, leisteZeigen } from '../src/oberflaeche/zustand/flaechen';
import {
  absaetzeDimmen, fokusEscAnmelden, fokusWirkt, schreibmaschineWirkt, textSeiteZuSehen,
} from '../src/oberflaeche/zustand/schreibansicht';
import { rollDauer, sichtbarerTeil, zielRollstand } from '../src/oberflaeche/dienste/schreibmaschine';
import { befehlsPunkte, menueAufbauen } from '../src/oberflaeche/tauri/menue';
import { TAURI_TEXTE } from '../src/texte/tauri';
import { kontext } from './bloecke-hilfe';

/** Fokus und Ansicht schalten erst, wenn laufende Eingaben im Seitenkopf abgeschlossen sind. */
const abgeschlossen = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function offen(dok: Partial<OffenesDokumentVoll> = {}): void {
  dokumente.zustand.aktuell = { pfad: 'Seite.md', titel: 'Seite', text: '', zustand: 'gespeichert', art: 'markdown', nurQuelltext: false, ...dok };
}

let abmelden: (() => void) | undefined;
beforeEach(() => {
  zuruecksetzen();
  sitzung.ansicht = 'bearbeiten';
  sitzung.sonderansicht = null;
  sitzung.palette = null;
  dialoge.offen = null;
  abmelden = registrieren(...huellenBefehle());
});

afterEach(() => {
  abmelden?.();
  dokumente.zustand.aktuell = null;
  document.body.replaceChildren();
});

describe('Wann Fokus und Schreibmaschine wirken', () => {
  it('sind gemerkte Einstellungen, am Anfang aus, Dimmen an', () => {
    const v = vorgaben();
    expect([v.fokus, v.schreibmaschine, v.fokusDimmen, v.tabs]).toEqual([false, false, true, false]);
    const gelesen = einstellungenLesen(JSON.stringify({ fokus: true, schreibmaschine: true }));
    expect([gelesen.fokus, gelesen.schreibmaschine]).toEqual([true, true]);
  });

  it('wirken nur bei einer Seite aus Text, nicht bei Handschrift, Begriffen oder ohne Seite', () => {
    einstellungen.fokus = true;
    einstellungen.schreibmaschine = true;
    expect(fokusWirkt()).toBe(false);
    offen();
    expect([textSeiteZuSehen(), fokusWirkt(), schreibmaschineWirkt()]).toEqual([true, true, true]);
    offen({ pfad: 'Notiz.txt', art: 'text' });
    expect(fokusWirkt()).toBe(true);
    offen({ pfad: 'Skizze.handschrift.svg', art: 'handschrift' });
    expect([fokusWirkt(), schreibmaschineWirkt()]).toEqual([false, false]);
    offen();
    sitzung.sonderansicht = { art: 'begriffe' };
    expect(fokusWirkt()).toBe(false);
  });

  it('die Schreibmaschine ruht beim Lesen, das Dimmen gilt nur beim Bearbeiten', () => {
    offen();
    einstellungen.fokus = true;
    einstellungen.schreibmaschine = true;
    expect(absaetzeDimmen()).toBe(true);
    sitzung.ansicht = 'quelltext';
    expect([absaetzeDimmen(), schreibmaschineWirkt()]).toEqual([false, true]);
    sitzung.ansicht = 'lesen';
    expect([absaetzeDimmen(), schreibmaschineWirkt(), fokusWirkt()]).toEqual([false, false, true]);
    sitzung.ansicht = 'bearbeiten';
    einstellungen.fokusDimmen = false;
    expect(absaetzeDimmen()).toBe(false);
  });

  it('im Fokus fehlen Seitenleiste und Gliederung, wer sie holt, verlässt den Fokus', () => {
    offen();
    einstellungen.leisteOffen = true;
    einstellungen.gliederungOffen = true;
    einstellungen.fokus = true;
    expect([leisteSichtbar(), gliederungSichtbar()]).toEqual([false, false]);
    leisteZeigen(true);
    expect(einstellungen.fokus).toBe(false);
    expect(leisteSichtbar()).toBe(true);
    einstellungen.fokus = true;
    gliederungZeigen(true);
    expect(einstellungen.fokus).toBe(false);
  });
});

describe('Befehle und Esc', () => {
  it('Fokus und Schreibmaschine schalten über das Register, mit Kürzel und Haken', async () => {
    offen();
    const fokus = befehl('ansicht.fokus') as Befehl;
    const maschine = befehl('ansicht.schreibmaschine') as Befehl;
    expect(fokus.kuerzel?.alle).toBe('Mod+Alt+Enter');
    expect(maschine.kuerzel?.alle).toBe('Mod+Alt+S');
    expect([fokus.an?.(), maschine.an?.()]).toEqual([false, false]);
    fokus.ausfuehren();
    maschine.ausfuehren();
    await abgeschlossen();
    expect([einstellungen.fokus, einstellungen.schreibmaschine]).toEqual([true, true]);
    expect([fokus.an?.(), maschine.an?.()]).toEqual([true, true]);
    expect([fokus.kurz, maschine.kurz]).toEqual(['Fokus', 'Schreibmaschine']);
  });

  it('Esc verlässt den Fokus, wenn niemand sonst die Taste braucht', () => {
    offen();
    let vorn = true;
    const ab = fokusEscAnmelden(() => vorn);
    const esc = (init: KeyboardEventInit = {}) => {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
      window.dispatchEvent(e);
      return e;
    };
    einstellungen.fokus = true;
    // Schon verbraucht (Menü, Feld): bleibt.
    const verbraucht = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    verbraucht.preventDefault();
    window.dispatchEvent(verbraucht);
    expect(einstellungen.fokus).toBe(true);
    // Fenster offen, Befehlspalette offen, Hilfe vorn: bleibt.
    dialoge.offen = { art: 'konflikt' };
    esc();
    dialoge.offen = null;
    sitzung.palette = { modus: 'alles', text: '', ausEditor: false };
    esc();
    sitzung.palette = null;
    vorn = false;
    esc();
    expect(einstellungen.fokus).toBe(true);
    vorn = true;
    esc({ shiftKey: true });
    expect(einstellungen.fokus).toBe(true);
    expect(esc().defaultPrevented).toBe(true);
    expect(einstellungen.fokus).toBe(false);
    ab();
  });

  it('Esc beim Umwandeln mit IME gehört der Eingabe, auch wenn Safari isComposing nicht mehr setzt', () => {
    offen();
    const ab = fokusEscAnmelden(() => true);
    einstellungen.fokus = true;
    // Safari und die App am Mac schicken compositionend vor dem keydown der Taste, die das Umwandeln beendet: ohne
    // isComposing, aber mit dem Code 229 ("von der IME verarbeitet").
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229, bubbles: true, cancelable: true }));
    expect(einstellungen.fokus).toBe(true);
    ab();
  });

  it('Esc in einem Fenster über allem (Skizze aus dem Editor) verlässt den Fokus dahinter nicht', () => {
    offen();
    const ab = fokusEscAnmelden(() => true);
    einstellungen.fokus = true;
    const fenster = document.createElement('div');
    fenster.setAttribute('role', 'dialog');
    fenster.setAttribute('aria-modal', 'true');
    const knopf = document.createElement('button');
    fenster.append(knopf);
    document.body.append(fenster);
    knopf.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(einstellungen.fokus).toBe(true);
    fenster.remove();
    ab();
  });
});

describe('Absatz im Fokus (Editor)', () => {
  const offeneEditoren: MarkdownCraftEditor[] = [];
  afterEach(() => offeneEditoren.splice(0).forEach((e) => e.zerstoeren()));

  function editor(md: string): { e: MarkdownCraftEditor; ziel: HTMLElement } {
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const e = erstelleEditor(ziel, md, kontext, { modus: 'bearbeiten' });
    offeneEditoren.push(e);
    return { e, ziel };
  }

  function setzeMarke(e: MarkdownCraftEditor, text: string): void {
    let ziel = -1;
    e.tiptap.state.doc.descendants((k, pos) => {
      if (ziel < 0 && k.isText && k.text?.includes(text)) ziel = pos + 1;
      return ziel < 0;
    });
    e.tiptap.view.dispatch(e.tiptap.state.tr.setSelection(TextSelection.create(e.tiptap.state.doc, ziel)));
  }

  const hell = (ziel: HTMLElement) => [...ziel.querySelectorAll(`.${FOKUS_HIER}`)].map((el) => el.textContent?.trim().slice(0, 12));

  it('hebt nur den Block mit der Schreibmarke hervor, in Listen auch den Punkt, und ändert nichts am Text', () => {
    const md = 'Erster Absatz\n\nZweiter Absatz\n\n- Punkt eins\n- Punkt zwei\n';
    const { e, ziel } = editor(md);
    const inhalt = ziel.querySelector('.ProseMirror') as HTMLElement;
    expect(inhalt.classList.contains(FOKUS_FLAECHE)).toBe(false);
    expect(hell(ziel)).toEqual([]);
    e.setzeFokus?.(true);
    expect(inhalt.classList.contains(FOKUS_FLAECHE)).toBe(true);
    setzeMarke(e, 'Zweiter');
    expect(hell(ziel)).toEqual(['Zweiter Absa']);
    setzeMarke(e, 'zwei');
    expect(hell(ziel)).toEqual(['Punkt einsPu', 'Punkt zwei']);
    expect(e.markdown()).toBe(md);
    expect(e.geaendert()).toBe(false);
    e.setzeFokus?.(false);
    expect(inhalt.classList.contains(FOKUS_FLAECHE)).toBe(false);
    expect(hell(ziel)).toEqual([]);
  });

  it('bleibt nach neuem Inhalt an', () => {
    const { e, ziel } = editor('Alt\n');
    e.setzeFokus?.(true);
    e.setzeMarkdown('Neu\n\nMehr\n');
    setzeMarke(e, 'Mehr');
    expect(hell(ziel)).toEqual(['Mehr']);
  });

  it('Esc und Mod+Alt+Enter aus dem Text erreichen die Hülle, der Browser schreibt nichts', async () => {
    offen();
    const { e, ziel } = editor('Absatz\n');
    const ab = [fokusEscAnmelden(() => true), tastenAnmelden()];
    const inhalt = ziel.querySelector('.ProseMirror') as HTMLElement;
    const taste = (init: KeyboardEventInit) => {
      const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      inhalt.dispatchEvent(ev);
      return ev;
    };
    // Der Editor hält beide Tasten vom Browser fern, die Hülle bekommt sie trotzdem.
    const mod = navigator.platform.includes('Mac') ? { metaKey: true } : { ctrlKey: true };
    expect(taste({ key: 'Enter', code: 'Enter', keyCode: 13, altKey: true, ...mod }).defaultPrevented).toBe(true);
    await abgeschlossen();
    expect(einstellungen.fokus).toBe(true);
    expect(taste({ key: 'Escape', code: 'Escape', keyCode: 27 }).defaultPrevented).toBe(true);
    expect(einstellungen.fokus).toBe(false);
    expect(e.markdown()).toBe('Absatz\n');
    ab.forEach((f) => f());
  });

  it('Mod+Alt+Enter in Suchen und Ersetzen schaltet den Fokus, statt alle Treffer zu ersetzen', async () => {
    const { mount, unmount, flushSync } = await import('svelte');
    const SuchenErsetzen = (await import('../src/editor/menues/SuchenErsetzen.svelte')).default;
    offen();
    const { e } = editor('alt und alt\n');
    const ab = tastenAnmelden();
    const ziel = document.createElement('div');
    document.body.append(ziel);
    const leiste = mount(SuchenErsetzen, { target: ziel, props: { editor: e } });
    flushSync();
    const eingeben = (feld: HTMLInputElement, wert: string) => {
      feld.value = wert;
      feld.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();
    };
    eingeben(ziel.querySelector('input') as HTMLInputElement, 'alt');
    (ziel.querySelector('button[aria-expanded]') as HTMLButtonElement).click();
    flushSync();
    const ersatz = ziel.querySelectorAll<HTMLInputElement>('input')[1];
    eingeben(ersatz, 'neu');
    // Mod+Enter heißt dort "alle ersetzen"; mit Alt ist es das Kürzel für den Fokus.
    const mod = navigator.platform.includes('Mac') ? { metaKey: true } : { ctrlKey: true };
    const enter = (init: KeyboardEventInit) => ersatz.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, ...mod, ...init }));
    enter({ altKey: true });
    flushSync();
    await abgeschlossen();
    expect(e.markdown()).toBe('alt und alt\n');
    expect(einstellungen.fokus).toBe(true);
    // Ohne Alt bleibt alles wie gewohnt.
    enter({});
    flushSync();
    expect(e.markdown()).toBe('neu und neu\n');
    unmount(leiste);
    ab();
  });
});

describe('Schreibmaschine rechnet', () => {
  const sicht = { oben: 100, unten: 700 };

  it('rollt die Mitte der Zeile auf die Mitte des sichtbaren Teils', () => {
    expect(zielRollstand({ zeile: { oben: 590, unten: 610 }, sicht, rollstand: 1000, hoechstens: 5000 })).toBe(1200);
    expect(zielRollstand({ zeile: { oben: 390, unten: 410 }, sicht, rollstand: 1000, hoechstens: 5000 })).toBe(1000);
  });

  it('bleibt in den Grenzen des Bereichs', () => {
    expect(zielRollstand({ zeile: { oben: 120, unten: 140 }, sicht, rollstand: 50, hoechstens: 5000 })).toBe(0);
    expect(zielRollstand({ zeile: { oben: 690, unten: 710 }, sicht, rollstand: 900, hoechstens: 1000 })).toBe(1000);
    expect(zielRollstand({ zeile: { oben: 690, unten: 710 }, sicht, rollstand: 0, hoechstens: -5 })).toBe(0);
  });

  it('nimmt mit offener Bildschirmtastatur nur den Teil darüber', () => {
    expect(sichtbarerTeil({ oben: 50, unten: 1000 }, { oben: 0, hoehe: 600 })).toEqual({ oben: 50, unten: 600 });
    expect(sichtbarerTeil({ oben: 50, unten: 500 }, { oben: 0, hoehe: 900 })).toEqual({ oben: 50, unten: 500 });
    expect(sichtbarerTeil({ oben: 50, unten: 500 }, null)).toEqual({ oben: 50, unten: 500 });
  });

  it('rollt eine Zeile kurz und weite Strecken nie träge', () => {
    expect(rollDauer(28)).toBeLessThan(130);
    expect(rollDauer(-28)).toBe(rollDauer(28));
    expect(rollDauer(5000)).toBe(320);
  });
});

describe('Schalter im nativen Menü', () => {
  it('Fokus und Schreibmaschine stehen im Menü Ansicht, Schalter mit Haken und kurzem Namen', () => {
    offen();
    const menue = menueAufbauen({ befehle: huellenBefehle(), plattform: 'mac', kuerzel: (b) => b.kuerzel?.alle ?? null, zuletzt: [] });
    const ansicht = menue.find((m) => m.titel === TAURI_TEXTE.menue.ansicht)!;
    const punkte = befehlsPunkte(ansicht.punkte);
    const fokus = punkte.find((p) => p.id === 'ansicht.fokus');
    const maschine = punkte.find((p) => p.id === 'ansicht.schreibmaschine');
    expect(fokus).toEqual({ art: 'befehl', id: 'ansicht.fokus', titel: 'Fokus', beschleuniger: 'CmdOrCtrl+Alt+Enter', schalter: true });
    expect(maschine).toEqual({ art: 'befehl', id: 'ansicht.schreibmaschine', titel: 'Schreibmaschine', beschleuniger: 'CmdOrCtrl+Alt+S', schalter: true });
    expect(punkte.find((p) => p.id === 'ansicht.leiste')?.titel).toBe('Seitenleiste');
    expect(punkte.find((p) => p.id === 'ansicht.wechseln')?.schalter).toBeUndefined();
  });
});
