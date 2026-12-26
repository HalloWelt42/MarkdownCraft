/**
 * Sehr große Dateien: Stücke passen nahtlos aneinander, gleich wie sie gelesen sind, die Datei öffnet in
 * Ausschnitten statt als Dokument, und der Index zerlegt einen langen Text erst in der Tipp-Pause.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { flushSync } from 'svelte';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { ARBEITSBEREICH_GRENZEN, arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { ereignisse } from '../src/kern/ereignisse';
import * as aktion from '../src/oberflaeche/dienste/aktionen';
import { adresse, adresseStarten, seitenAdresse } from '../src/oberflaeche/dienste/adresse.svelte';
import { StueckLeser, type TextStueck } from '../src/oberflaeche/logik/lesefenster';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

function quelle(inhalt: string | Uint8Array) {
  const daten = typeof inhalt === 'string' ? new TextEncoder().encode(inhalt) : inhalt;
  const gelesen: number[] = [];
  return {
    groesse: daten.length,
    gelesen,
    async leseStueck(_pfad: string, von: number, bytes: number) {
      gelesen.push(bytes);
      return { ok: true as const, wert: { daten: daten.subarray(von, von + bytes), fassung: { geaendert: 1, groesse: daten.length } } };
    },
  };
}

async function gelesen(r: ReturnType<StueckLeser['ab']>): Promise<TextStueck> {
  const e = await r;
  if (!e.ok) throw new Error(e.fehler.art);
  return e.wert.stueck;
}

const TEXTE: Record<string, string> = {
  zeilen: Array.from({ length: 300 }, (_, i) => `Zeile ${i} mit äöüß und 😀`).join('\n'),
  leerzeilen: 'a\n\n\nb\n\n'.repeat(80),
  'eine lange Zeile': 'äöü€😀'.repeat(200),
  'lange und kurze': `${'x€'.repeat(150)}\nkurz\n${'😀'.repeat(90)}\n\nEnde\n`,
};

describe('Stücke einer großen Datei', () => {
  for (const [name, text] of Object.entries(TEXTE)) {
    for (const bytes of [16, 61, 128]) {
      it(`${name}, ${bytes} Bytes: vorwärts, rückwärts und ab jeder Stelle nahtlos`, async () => {
        const q = quelle(text);
        const l = new StueckLeser(q, 'x', bytes);
        let vor = '';
        for (let s = 0; s < q.groesse; ) {
          const t = await gelesen(l.vorwaerts(s));
          expect(t.von).toBe(s);
          expect(t.bis).toBeGreaterThan(s);
          vor += t.text;
          s = t.bis;
        }
        expect(vor).toBe(text);
        let rueck = '';
        for (let s = q.groesse; s > 0; ) {
          const t = await gelesen(l.rueckwaerts(s));
          expect(t.bis).toBe(s);
          expect(t.von).toBeLessThan(s);
          rueck = t.text + rueck;
          s = t.von;
        }
        expect(rueck).toBe(text);
        for (let s = 0; s < q.groesse; s += 7) {
          const mitte = await gelesen(l.ab(s));
          expect(mitte.text).not.toContain('\uFFFD');
          let links = '';
          for (let v = mitte.von; v > 0; ) {
            const t = await gelesen(l.rueckwaerts(v));
            links = t.text + links;
            v = t.von;
          }
          let rechts = '';
          for (let v = mitte.bis; v < q.groesse; ) {
            const t = await gelesen(l.vorwaerts(v));
            rechts += t.text;
            v = t.bis;
          }
          expect(links + mitte.text + rechts, `ab ${s}`).toBe(text);
        }
        expect(q.gelesen.every((n) => n <= bytes)).toBe(true);
      });
    }
  }

  it('Binärdaten ohne gültige Zeichen enden trotzdem', async () => {
    const q = quelle(new Uint8Array(500).fill(0x80));
    const l = new StueckLeser(q, 'x', 32);
    let runden = 0;
    for (let s = 0; s < q.groesse; runden++) s = (await gelesen(l.vorwaerts(s))).bis;
    for (let s = q.groesse; s > 0; runden++) s = (await gelesen(l.rueckwaerts(s))).von;
    expect(runden).toBeLessThan(60);
  });

  it('BOM und Zeilenenden mit Wagenrücklauf stehen nicht im Text', async () => {
    expect((await gelesen(new StueckLeser(quelle('\uFEFFa\r\nb\r\n'), 'x').ab(0))).text).toBe('a\nb\n');
  });
});

describe('Öffnen in Ausschnitten', () => {
  let abbau: (() => void)[] = [];
  const GROSS = 'Zeile\n'.repeat(400);
  const lang = `# Langer Text\n\n${'Wort '.repeat(50_000)}`;

  beforeEach(async () => {
    zuruecksetzen();
    localStorage.clear();
    sessionStorage.clear();
    einstellungen.ausschnittAbBytes = 1000;
    const fs = await attrappe({ 'Start.md': 'Text.\n', 'Gross.txt': GROSS, 'Lang.md': lang }).bereit();
    const bereich = new OrdnerArbeitsbereich({
      id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    await arbeitsbereich.oeffnen(bereich);
  });

  afterEach(() => {
    for (const ab of abbau.reverse()) ab();
    abbau = [];
    dokumente.verwerfen();
    arbeitsbereich.schliessen();
    sitzung.sonderansicht = null;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('die große Datei ist kein offenes Dokument, die vorige Seite schließt, nichts liest sie ganz', async () => {
    expect(await aktion.seiteOeffnen('Start.md')).toBe(true);
    const ganz = vi.spyOn(arbeitsbereich.zustand.bereich!, 'leseText');
    expect(await aktion.seiteOeffnen('Gross.txt')).toBe(true);
    expect(sitzung.sonderansicht).toEqual({ art: 'grosseDatei', pfad: 'Gross.txt' });
    expect(dokumente.zustand.aktuell).toBeNull();
    expect(aktion.sichtbareSeite()).toBe('Gross.txt');
    expect(ganz.mock.calls.filter(([p]) => p === 'Gross.txt')).toEqual([]);
  });

  it('"Ganz laden" öffnet sie als Dokument, die nächste Seite wie immer', async () => {
    await aktion.seiteOeffnen('Gross.txt');
    expect(await aktion.ganzLaden('Gross.txt')).toBe(true);
    expect(sitzung.sonderansicht).toBeNull();
    expect(dokumente.zustand.aktuell).toMatchObject({ pfad: 'Gross.txt', text: GROSS });
    expect(await aktion.seiteOeffnen('Start.md')).toBe(true);
    expect(dokumente.zustand.aktuell?.pfad).toBe('Start.md');
  });

  it('mit 0 in den Einstellungen lädt sie immer ganz', async () => {
    einstellungen.ausschnittAbBytes = 0;
    await aktion.seiteOeffnen('Gross.txt');
    expect(dokumente.zustand.aktuell?.pfad).toBe('Gross.txt');
  });

  it('hat die Adresse der Seite, und die Adresse führt wieder in die Ausschnitte', async () => {
    await aktion.seiteOeffnen('Start.md');
    history.replaceState(null, '', seitenAdresse('Start.md'));
    abbau.push(adresseStarten());
    await vi.waitFor(() => expect(adresse.startet).toBe(false));
    await aktion.seiteOeffnen('Gross.txt');
    flushSync();
    expect(location.pathname).toBe(new URL(seitenAdresse('Gross.txt')).pathname);
    expect(location.search).toBe('');
    await aktion.seiteOeffnen('Start.md');
    flushSync();
    aktion.zurueck();
    await vi.waitFor(() => expect(sitzung.sonderansicht).toEqual({ art: 'grosseDatei', pfad: 'Gross.txt' }));
  });

  it('folgt dem Umbenennen und schließt mit dem Papierkorb', async () => {
    await aktion.seiteOeffnen('Gross.txt');
    const bereich = arbeitsbereich.zustand.bereich!;
    await ereignisse.senden('verschoben', { bereich, umzuege: [{ alt: 'Gross.txt', neu: 'Neu/Gross.txt' }] } as never);
    expect(sitzung.sonderansicht).toEqual({ art: 'grosseDatei', pfad: 'Neu/Gross.txt' });
    await ereignisse.senden('entfernt', { bereich, pfade: ['Neu'] } as never);
    expect(sitzung.sonderansicht).toBeNull();
  });

  it('ein langer gespeicherter Text kommt in der Pause in die Suche, wer vorher fragt, bekommt ihn auch', async () => {
    const bereich = arbeitsbereich.zustand.bereich!;
    const speichern = (text: string) => ereignisse.senden('gespeichert', { bereich, pfad: 'Lang.md', text, fassung: { geaendert: 9, groesse: text.length } } as never);
    expect(lang.length).toBeGreaterThan(ARBEITSBEREICH_GRENZEN.indexSpaeterAbZeichen);
    await speichern(`${lang} Wiedehopf`);
    expect(arbeitsbereich.suchen('Wiedehopf').map((t) => t.pfad)).toEqual(['Lang.md']);
    vi.useFakeTimers();
    void speichern(`${lang} Rohrdommel`);
    void speichern('# Kurz\n\nZaunkönig');
    vi.advanceTimersByTime(ARBEITSBEREICH_GRENZEN.indexPauseMs + 10);
    vi.useRealTimers();
    expect(arbeitsbereich.suchen('Rohrdommel')).toEqual([]);
    expect(arbeitsbereich.suchen('Zaunkönig').map((t) => t.pfad)).toEqual(['Lang.md']);
  });
});
