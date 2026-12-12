/**
 * Ein Entwurf in der Karte "Eigenschaften" geht beim Wechsel der Seite nicht verloren und wird mit Mod+S
 * mitgespeichert. Mod+[ und Mod+S wirken, während der Fokus im Feld bleibt; ohne Verlassen übernahm das Feld nichts,
 * und beim Abbau stand schon die andere Seite offen. Wechsel und Speichern schließen laufende Eingaben vorher ab
 * (`eingabenAbschliessen`).
 *
 * Auch der Wechsel der Ansicht (Bearbeiten, Lesen, Quelltext, Fokus) baut die Karte um und schließt vorher
 * ab; ein ungültiger Wert hält ihn auf, statt still zu verschwinden. Das Formular "Eigenschaft hinzufügen" gilt dabei
 * wie Enter, wenn es angefangen ist, und übersteht das Neuladen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// Die Prüfumgebung löst "svelte" ohne Browser-Bedingung auf; die Felder brauchen die Browser-Fassung.
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, tick, unmount } from 'svelte';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import EigenschaftenKarte from '../src/oberflaeche/seite/eigenschaften/EigenschaftenKarte.svelte';
import TitelFeld from '../src/oberflaeche/seite/TitelFeld.svelte';
import WertFeld from '../src/oberflaeche/seite/eigenschaften/WertFeld.svelte';
import WertListe from '../src/oberflaeche/seite/eigenschaften/WertListe.svelte';
import * as aktion from '../src/oberflaeche/dienste/aktionen';
import { entwuerfeAnbinden } from '../src/oberflaeche/dienste/entwuerfe';
import { eingabenAbschliessen } from '../src/oberflaeche/dienste/verlassen';
import { dateiOeffnen, einzeldateiZiele, einzeldateiZieleSetzen, speichern, speichernUnter } from '../src/oberflaeche/start/oeffnen';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { T } from '../src/texte/huelle';
import { datumHeute } from '../src/oberflaeche/logik/eigenschaften';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

let abbau: (() => void) | null = null;

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  abbau?.();
  abbau = null;
  for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
  dialoge.offen = null;
  dokumente.verwerfen();
  arbeitsbereich.schliessen();
  sitzung.quelltext = null;
  sitzung.ansicht = 'bearbeiten';
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function tippen(feld: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  feld.value = text;
  feld.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

const START = '---\nportionen: 8\n---\nText.\n';
const DATEIEN = { 'Start.md': START, 'Alpha.md': 'Text von Alpha.\n' };

async function bereichMit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  await arbeitsbereich.oeffnen(bereich);
  return fs;
}

/** Start offen (`ansicht`), die Karte steht darunter wie auf der Seite. Im Quelltext schreibt sie in dessen Text. */
async function karteAufbauen(ansicht: 'bearbeiten' | 'quelltext' = 'bearbeiten') {
  expect((await dokumente.oeffnen('Start.md')).ok).toBe(true);
  sitzung.ansicht = ansicht;
  if (ansicht === 'quelltext') {
    let inhalt = dokumente.zustand.aktuell!.text;
    sitzung.quelltext = {
      state: { get doc() { return { toString: () => inhalt, length: inhalt.length }; } },
      dispatch: (tr: { changes: { insert: string } }) => { inhalt = tr.changes.insert; dokumente.geaendert(() => inhalt); },
      focus: () => {},
    } as unknown as NonNullable<typeof sitzung.quelltext>;
  }
  const instanz = mount(EigenschaftenKarte, { target: document.body });
  abbau = () => unmount(instanz);
  flushSync();
  await tick();
}

const zahlFeld = () => document.querySelector<HTMLInputElement>('input.zahl');

describe('Entwurf der Karte vor dem Wechsel der Seite', () => {
  it('ein Wertfeld übernimmt seinen Entwurf, ohne dass der Fokus das Feld verlässt', () => {
    const uebernommen: string[] = [];
    const instanz = mount(WertFeld, {
      target: document.body,
      props: { art: 'text', wert: 'erprobt', name: 'status', onuebernehmen: (e: string) => (uebernommen.push(e), null) },
    });
    flushSync();
    try {
      const feld = document.querySelector('textarea')!;
      feld.focus();
      tippen(feld, 'Entwurf');
      eingabenAbschliessen();
      expect(uebernommen).toEqual(['Entwurf']);
      // Ein späteres Verlassen (Abbau der Seite) übernimmt nichts mehr.
      feld.blur();
      expect(uebernommen).toEqual(['Entwurf']);
    } finally {
      unmount(instanz);
    }
    // Abgebaut ist es abgemeldet.
    eingabenAbschliessen();
    expect(uebernommen).toEqual(['Entwurf']);
  });

  it('eine Liste nimmt den Eintrag in ihrer offenen Eingabe auf', () => {
    const gesetzt: string[][] = [];
    const instanz = mount(WertListe, {
      target: document.body,
      props: { eintraege: ['Äpfel'], name: 'zutaten', bearbeitbar: true, onsetzen: (e: string[]) => gesetzt.push(e) },
    });
    flushSync();
    try {
      document.querySelector<HTMLButtonElement>('button.plus')!.click();
      flushSync();
      const feld = document.querySelector<HTMLInputElement>('input')!;
      tippen(feld, 'Zimt');
      eingabenAbschliessen();
      expect(gesetzt).toEqual([['Äpfel', 'Zimt']]);
    } finally {
      unmount(instanz);
    }
  });
});

describe('Entwurf der Karte beim Speichern mit Mod+S', () => {
  it('Speichern übernimmt erst, was im Feld steht, auch wenn der Fokus dort bleibt', async () => {
    const uebernommen: string[] = [];
    const instanz = mount(WertFeld, {
      target: document.body,
      props: { art: 'zahl', wert: '8', name: 'portionen', onuebernehmen: (e: string) => (uebernommen.push(e), null) },
    });
    flushSync();
    try {
      const feld = document.querySelector('input')!;
      feld.focus();
      tippen(feld, '12');
      await speichern();
      expect(uebernommen).toEqual(['12']);
      expect(document.activeElement).toBe(feld);
    } finally {
      unmount(instanz);
    }
  });
});

describe('Wechsel der Ansicht mit ungültigem Wert in der Karte', () => {
  const WECHSEL = [
    ['Lesen', () => aktion.ansichtSetzen('lesen'), () => sitzung.ansicht === 'lesen'],
    ['Quelltext', () => aktion.ansichtSetzen('quelltext'), () => sitzung.ansicht === 'quelltext'],
    ['Fokus', () => aktion.fokusUmschalten(), () => einstellungen.fokus],
  ] as const;

  for (const [name, wechseln, gewechselt] of WECHSEL) {
    it(`${name}: bleibt aus, Entwurf und Fokus im Feld; "Verwerfen" in der Meldung lässt ihn zu`, async () => {
      await bereichMit(DATEIEN);
      await karteAufbauen();
      const feld = zahlFeld()!;
      feld.focus();
      tippen(feld, 'viele');
      feld.blur();
      await wechseln();
      flushSync();
      expect(gewechselt()).toBe(false);
      expect(zahlFeld()).toBe(feld);
      expect(feld.value).toBe('viele');
      expect(document.activeElement).toBe(feld);
      const [meldung] = meldungen.liste;
      expect(meldung.aktion?.titel).toBe(T.seite.entwurfVerwerfen);
      meldung.aktion!.ausfuehren();
      flushSync();
      expect(feld.value).toBe('8');
      await wechseln();
      expect(gewechselt()).toBe(true);
    });
  }

  it('ein leeres Zahlfeld geht ebenso nicht; "Verwerfen" holt den gespeicherten Wert zurück', async () => {
    await bereichMit(DATEIEN);
    await karteAufbauen();
    const feld = zahlFeld()!;
    feld.focus();
    tippen(feld, '');
    expect(await aktion.ansichtSetzen('lesen')).toBe(false);
    meldungen.liste[0].aktion!.ausfuehren();
    flushSync();
    expect(feld.value).toBe('8');
    expect(await aktion.ansichtSetzen('lesen')).toBe(true);
  });
});

describe('Formular "Eigenschaft hinzufügen" vor dem Wechsel', () => {
  async function formularOeffnen() {
    const fs = await bereichMit(DATEIEN);
    await karteAufbauen('quelltext');
    document.querySelector<HTMLButtonElement>('button.hinzu')!.click();
    flushSync();
    await tick();
    return {
      fs,
      name: () => document.querySelector<HTMLInputElement>('.neu input.name'),
      wert: () => document.querySelector<HTMLInputElement>('.neu input.wert'),
      fehler: () => document.querySelector('.neu .fehler')?.textContent ?? null,
    };
  }

  it('angefangen und gültig: Die Eigenschaft kommt vor dem Wechsel in die Seite', async () => {
    const f = await formularOeffnen();
    tippen(f.name()!, 'dauer');
    tippen(f.wert()!, '20 Minuten');
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(f.fs.lesen('Start.md')).toBe('---\nportionen: 8\ndauer: 20 Minuten\n---\nText.\n');
  });

  it('angefangen und ungültig: Der Wechsel bleibt aus, der Grund steht darunter, der Fokus kommt hin; Abbrechen verwirft', async () => {
    const f = await formularOeffnen();
    tippen(f.wert()!, '20 Minuten');
    const text = document.createElement('textarea');
    document.body.append(text);
    text.focus();
    // Mod+S nennt den Grund, holt den Fokus aber nicht.
    await speichern();
    expect(f.fehler()).not.toBeNull();
    expect(document.activeElement).toBe(text);
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(false);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(f.wert()!.value).toBe('20 Minuten');
    expect(document.activeElement).toBe(f.name());
    [...document.querySelectorAll<HTMLButtonElement>('.neu button')].find((b) => b.textContent === T.eigenschaften.abbrechen)!.click();
    flushSync();
    expect(f.name()).toBeNull();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(f.fs.lesen('Start.md')).toBe(START);
  });

  it('Datum ohne gewählten Wert: Das Feld zeigt heute, bevor es übernommen wird, und der Wechsel übernimmt genau das', async () => {
    const f = await formularOeffnen();
    tippen(f.name()!, 'termin');
    const art = document.querySelector<HTMLSelectElement>('.neu select')!;
    art.value = 'datum';
    art.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    expect(f.wert()!.type).toBe('date');
    expect(f.wert()!.value).toBe(datumHeute());
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(f.fs.lesen('Start.md')).toBe(`---\nportionen: 8\ntermin: ${datumHeute()}\n---\nText.\n`);
  });

  it('Folgenvorschau zum Titel abgebrochen: Die Runde endet, das gültige Formular übernimmt nichts', async () => {
    const fs = await bereichMit({ 'Start.md': START, 'Alpha.md': 'Text von Alpha, siehe [[Start]].\n' });
    await karteAufbauen('quelltext');
    const titelInstanz = mount(TitelFeld, { target: document.body });
    const karteAb = abbau;
    abbau = () => {
      unmount(titelInstanz);
      karteAb?.();
    };
    flushSync();
    document.querySelector<HTMLButtonElement>('button.hinzu')!.click();
    flushSync();
    await tick();
    tippen(document.querySelector<HTMLInputElement>('.neu input.name')!, 'dauer');
    tippen(document.querySelector<HTMLInputElement>('.neu input.wert')!, '5');
    const titel = document.querySelector<HTMLTextAreaElement>('textarea.titel')!;
    titel.focus();
    tippen(titel, 'Neu');
    const lauf = aktion.seiteOeffnen('Alpha.md');
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('Folgenvorschau fehlt');
    offen.antwort(false);
    expect(await lauf).toBe(false);
    flushSync();
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
    expect(sitzung.quelltext!.state.doc.toString()).toBe(START);
    expect(document.querySelector<HTMLInputElement>('.neu input.name')?.value).toBe('dauer');
    expect(fs.lesen('Start.md')).toBe(START);
  });

  it('leer: Es hält nichts auf', async () => {
    const f = await formularOeffnen();
    expect(f.name()).not.toBeNull();
    expect(await aktion.seiteOeffnen('Alpha.md')).toBe(true);
    expect(f.fs.lesen('Start.md')).toBe(START);
  });

  it('übersteht das Neuladen: Es steht wieder offen da, noch nicht hinzugefügt, mit dem Fokus', async () => {
    let anbindung = entwuerfeAnbinden(window);
    try {
      const f = await formularOeffnen();
      tippen(f.name()!, 'dauer');
      f.name()!.focus();
      document.querySelector<HTMLSelectElement>('.neu select')!.value = 'zahl';
      document.querySelector<HTMLSelectElement>('.neu select')!.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
      tippen(f.wert()!, '20');
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
      abbau?.();
      abbau = null;
      document.body.replaceChildren();
      anbindung();
      anbindung = entwuerfeAnbinden(window);
      await karteAufbauen('quelltext');
      expect([f.name()?.value, document.querySelector<HTMLSelectElement>('.neu select')?.value, f.wert()?.value]).toEqual(['dauer', 'zahl', '20']);
      expect(document.activeElement).toBe(f.name());
      expect(f.fs.lesen('Start.md')).toBe(START);
      f.wert()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      flushSync();
      expect(f.name()).toBeNull();
      expect(sitzung.quelltext!.state.doc.toString()).toBe('---\nportionen: 8\ndauer: 20\n---\nText.\n');
    } finally {
      anbindung();
    }
  });
});

describe('Speichern unter mit angefangenem Formular "Eigenschaft hinzufügen"', () => {
  /** Einzeldatei-Bereich auf `datei` (wie eine geöffnete Datei oder ein neues Ziel von "Speichern unter"). */
  async function einzel(dateien: Record<string, string>, datei: string) {
    const fs = await attrappe(dateien).bereit();
    const bereich = new OrdnerArbeitsbereich({
      id: `e-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(), einzeldatei: datei,
    });
    return { fs, bereich };
  }

  /** probe.md offen im Quelltext, das Formular ist offen; "Speichern unter" wählt kopie.md. */
  async function aufbauen() {
    const alt = await einzel({ 'probe.md': START }, 'probe.md');
    expect(await dateiOeffnen(alt.bereich)).toBe(true);
    sitzung.ansicht = 'quelltext';
    let inhalt = dokumente.zustand.aktuell!.text;
    sitzung.quelltext = {
      state: { get doc() { return { toString: () => inhalt, length: inhalt.length }; } },
      dispatch: (tr: { changes: { insert: string } }) => { inhalt = tr.changes.insert; dokumente.geaendert(() => inhalt); },
      focus: () => {},
    } as unknown as NonNullable<typeof sitzung.quelltext>;
    const instanz = mount(EigenschaftenKarte, { target: document.body });
    abbau = () => unmount(instanz);
    flushSync();
    await tick();
    document.querySelector<HTMLButtonElement>('button.hinzu')!.click();
    flushSync();
    await tick();
    const neu = await einzel({}, 'kopie.md');
    const waehlen = vi.fn(async () => ({ ok: true as const, wert: neu.bereich }));
    const vorher = einzeldateiZiele();
    einzeldateiZieleSetzen({ ...vorher, neueDateiWaehlen: waehlen });
    return {
      alt, neu, waehlen, zurueck: () => einzeldateiZieleSetzen(vorher),
      name: () => document.querySelector<HTMLInputElement>('.neu input.name'),
      wert: () => document.querySelector<HTMLInputElement>('.neu input.wert'),
      fehler: () => document.querySelector('.neu .fehler')?.textContent ?? null,
    };
  }

  it('gültig: Die Eigenschaft geht mit in die neue Datei', async () => {
    const f = await aufbauen();
    try {
      tippen(f.name()!, 'dauer');
      tippen(f.wert()!, '20 Minuten');
      expect(await speichernUnter('datei', 'kopie')).toBe(true);
      expect(f.neu.fs.lesen('kopie.md')).toBe('---\nportionen: 8\ndauer: 20 Minuten\n---\nText.\n');
      expect(arbeitsbereich.zustand.bereich).toBe(f.neu.bereich);
    } finally {
      f.zurueck();
    }
  });

  it('nur ein Wert ohne Namen, automatisches Speichern aus: Keine neue Datei, das Formular bleibt mit seinem Grund', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    const f = await aufbauen();
    try {
      tippen(f.wert()!, '20 Minuten');
      (document.activeElement as HTMLElement | null)?.blur();
      expect(await speichernUnter('datei', 'kopie')).toBe(false);
      expect(f.waehlen).not.toHaveBeenCalled();
      expect(f.neu.fs.lesen('kopie.md')).toBeUndefined();
      expect(arbeitsbereich.zustand.bereich).toBe(f.alt.bereich);
      expect(dokumente.zustand.aktuell?.pfad).toBe('probe.md');
      expect(f.wert()!.value).toBe('20 Minuten');
      expect(f.fehler()).not.toBeNull();
      expect(document.activeElement).toBe(f.name());
      expect(f.alt.fs.lesen('probe.md')).toBe(START);
    } finally {
      f.zurueck();
    }
  });
});
