/**
 * Exportdialog für PDF und PNG aus Sicht der Bedienung: Ergebnis und Tasten folgen dem gewählten
 * Dateityp, und jede Taste tut, was sie sagt. Satz, Vorschau und Bilder sind Attrappen, damit sich zählen lässt, wie
 * oft gesetzt und gezeichnet wird.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync, mount, unmount } from 'svelte';
import type { PdfFertig } from '../src/oberflaeche/pdf/ablauf';
import type { PdfVorschau } from '../src/pdf/vorschau';

const attrappen = vi.hoisted(() => ({
  pdfErstellen: vi.fn(),
  vorschauOeffnen: vi.fn(),
  seitenbilderErstellen: vi.fn(),
  dateiAusgeben: vi.fn(),
}));
vi.mock('../src/oberflaeche/pdf/ablauf', () => ({ pdfErstellen: attrappen.pdfErstellen }));
vi.mock('../src/pdf/vorschau', () => ({ vorschauOeffnen: attrappen.vorschauOeffnen }));
vi.mock('../src/export/seitenbilder', () => ({ seitenbilderErstellen: attrappen.seitenbilderErstellen }));
vi.mock('../src/oberflaeche/dienste/ausgabe', async (original) => ({
  ...(await original<typeof import('../src/oberflaeche/dienste/ausgabe')>()),
  dateiAusgeben: attrappen.dateiAusgeben,
}));

import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import type { SeitenDateityp } from '../src/export/png';
import PdfExport from '../src/oberflaeche/dialoge/PdfExport.svelte';
import { T } from '../src/texte/huelle';
import { TEXTE_PDF as P } from '../src/texte/pdf';

const fertig = (): PdfFertig => ({
  pdf: new Uint8Array(1000),
  stamm: 'Bericht',
  dateiname: 'Bericht.pdf',
  bericht: { eintraege: [] },
  ort: 'typst-wasm',
  normen: [],
});

const vorschau = (): PdfVorschau => ({
  seiten: 2,
  zeichnen: async () => undefined,
  verhaeltnis: async () => Math.SQRT2,
  freigeben: () => undefined,
  masse: async () => ({ breite: 595, hoehe: 842 }),
  alsPng: async () => new Uint8Array(1),
  alsJpeg: async () => new Uint8Array(1),
});

let offen: ReturnType<typeof mount> | null = null;

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  attrappen.pdfErstellen.mockImplementation(async () => fertig());
  attrappen.vorschauOeffnen.mockImplementation(async () => vorschau());
  attrappen.seitenbilderErstellen.mockImplementation(async (_quelle: unknown, stamm: string, dpi: number) => ({
    datei: new File([new Uint8Array(dpi)], `${stamm}.zip`, { type: 'application/zip' }),
    seiten: 2,
    breite: Math.round((595 / 72) * dpi),
    hoehe: Math.round((842 / 72) * dpi),
  }));
});

afterEach(() => {
  if (offen) unmount(offen);
  offen = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function oeffnen(dateityp: SeitenDateityp): void {
  offen = mount(PdfExport, { target: document.body, props: { dateityp } });
  flushSync();
}

/** Wartet, bis der Dialog nicht mehr arbeitet. */
async function ruhe(): Promise<void> {
  await vi.waitFor(() => {
    flushSync();
    if (document.querySelector('.ergebnis .fa-spin')) throw new Error('läuft noch');
  });
}

const tasten = () => [...document.querySelectorAll('footer.fuss button')].map((b) => b.textContent?.trim());
const ergebnis = () => document.querySelector('.ergebnis')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function klicken(text: string): Promise<void> {
  const knopf = [...document.querySelectorAll('footer.fuss button')].find((b) => b.textContent?.trim() === text);
  if (!(knopf instanceof HTMLButtonElement)) throw new Error(`keine Taste "${text}" in ${JSON.stringify(tasten())}`);
  knopf.click();
  await ruhe();
}

function dateitypWaehlen(art: SeitenDateityp): void {
  const knopf = [...document.querySelectorAll('[role=radio]')].find((b) => b.textContent === P.dialog.dateitypen[art]);
  if (!(knopf instanceof HTMLButtonElement)) throw new Error(`kein Dateityp ${art}`);
  knopf.click();
  flushSync();
}

function aufloesungWaehlen(dpi: number): void {
  const feld = document.querySelector('#png-aufloesung');
  if (!(feld instanceof HTMLSelectElement)) throw new Error('keine Auflösung');
  feld.value = String(dpi);
  feld.dispatchEvent(new Event('change', { bubbles: true }));
  flushSync();
}

describe('Exportdialog: Ergebnis und Tasten folgen dem Dateityp', () => {
  it('nach PNG auf PDF umgeschaltet: PDF-Ergebnis, Speichern gibt das PDF aus, "Neu erstellen" setzt neu', async () => {
    oeffnen('png');
    await klicken(P.dialog.erstellenPng);
    expect(ergebnis()).toContain('2 Bilder im ZIP');

    dateitypWaehlen('pdf');
    expect(ergebnis()).toContain(P.dialog.orte['typst-wasm']);
    expect(ergebnis()).not.toContain('Bilder');
    expect(tasten()).toEqual([T.dialog.schliessen, P.dialog.neuErstellen, T.ausgabe.herunterladen]);

    await klicken(T.ausgabe.herunterladen);
    const [datei, titel] = attrappen.dateiAusgeben.mock.calls[0] as [File, string];
    expect([datei.name, datei.type, titel]).toEqual(['Bericht.pdf', 'application/pdf', P.dialog.speichernTitel]);

    expect(attrappen.pdfErstellen).toHaveBeenCalledTimes(1);
    await klicken(P.dialog.neuErstellen);
    expect(attrappen.pdfErstellen).toHaveBeenCalledTimes(2);
  });

  it('und zurück auf PNG: die Bilder von vorhin, Speichern gibt das ZIP aus', async () => {
    oeffnen('png');
    await klicken(P.dialog.erstellenPng);
    dateitypWaehlen('pdf');
    dateitypWaehlen('png');
    expect(ergebnis()).toContain('Bilder im ZIP');
    await klicken(T.ausgabe.herunterladen);
    const [datei, titel] = attrappen.dateiAusgeben.mock.calls[0] as [File, string];
    expect([datei.name, titel]).toEqual(['Bericht.zip', P.dialog.speichernTitelPng]);
    expect(attrappen.seitenbilderErstellen).toHaveBeenCalledTimes(1);
  });

  it('scheitert die Vorschau, setzt der nächste Klick auf "PNG erstellen" dort neu an, ohne das PDF neu zu setzen', async () => {
    attrappen.vorschauOeffnen.mockRejectedValueOnce(new Error('kein Speicher'));
    oeffnen('png');
    await klicken(P.dialog.erstellenPng);
    expect(ergebnis()).toContain(P.meldung.bilderFehler);
    expect(tasten()).toEqual([T.dialog.schliessen, P.dialog.erstellenPng]);

    await klicken(P.dialog.erstellenPng);
    expect(attrappen.vorschauOeffnen).toHaveBeenCalledTimes(2);
    expect(attrappen.seitenbilderErstellen).toHaveBeenCalledTimes(1);
    expect(ergebnis()).toContain('2 Bilder im ZIP');
    expect(document.querySelectorAll('.seiten canvas')).toHaveLength(2);
    expect(attrappen.pdfErstellen).toHaveBeenCalledTimes(1);
  });

  it('ein Wechsel von Dateityp oder Auflösung setzt das PDF nicht neu, ein anderes Seitenbild schon', async () => {
    oeffnen('pdf');
    await klicken(P.dialog.erstellen);
    dateitypWaehlen('png');
    await klicken(P.dialog.erstellenPng);
    aufloesungWaehlen(96);
    expect(tasten()).toEqual([T.dialog.schliessen, P.dialog.erstellenPng]);
    await klicken(P.dialog.erstellenPng);
    expect(attrappen.seitenbilderErstellen.mock.calls.map((aufruf) => aufruf[2])).toEqual([150, 96]);
    dateitypWaehlen('pdf');
    expect(tasten()).toEqual([T.dialog.schliessen, P.dialog.neuErstellen, T.ausgabe.herunterladen]);
    expect(attrappen.pdfErstellen).toHaveBeenCalledTimes(1);
    expect(attrappen.vorschauOeffnen).toHaveBeenCalledTimes(1);

    // Gegenprobe: Ein anderes Format macht das PDF alt, und "Neu erstellen" setzt es neu.
    einstellungen.pdfFormat = 'a5';
    flushSync();
    expect(ergebnis()).toContain(P.dialog.veraltet);
    expect(tasten()).toEqual([T.dialog.schliessen, P.dialog.neuErstellen]);
    await klicken(P.dialog.neuErstellen);
    expect(attrappen.pdfErstellen).toHaveBeenCalledTimes(2);
  });
});
