/**
 * Name beim Export: Der Titel aus dem Vorspann geht vor, dann der Name der Seite. Hat eine neue Seite noch
 * den vorgegebenen Namen ("Ohne Titel", "Ohne Titel 2"), nimmt der Export ihre erste Überschrift, für Dateiname und
 * Dokumenttitel von HTML, PDF, Druck und Download. Gegenproben: eine benannte Seite behält ihren Namen, Überschriften
 * in Code und Vorspann zählen nicht, wörtlicher Text bleibt bei seinem Namen, ohne Überschrift bleibt "Ohne Titel".
 * PDF und seine Bilder nehmen den Namen aus derselben Regel; der Satz selbst ist dafür eine Attrappe.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/oberflaeche/dienste/exportname', async (original) => {
  const echt = await original<typeof import('../src/oberflaeche/dienste/exportname')>();
  return { ...echt, exportDateiname: vi.fn(echt.exportDateiname) };
});
vi.mock('../src/pdf/erzeuger', async (original) => ({
  ...(await original<typeof import('../src/pdf/erzeuger')>()),
  erzeugerWaehlen: async () => ({
    kennung: 'typst-wasm',
    erzeuge: async () => ({ pdf: new Uint8Array([37]), bericht: { eintraege: [] }, normen: [] }),
  }),
}));
import { dokumente, type OffenesDokumentVoll } from '../src/kern/dokument.svelte';
import { alsDateiname, DATEINAME_HOECHSTENS_BYTES, exportTitel, istVorgabeName, NAME_AUS_UEBERSCHRIFT_HOECHSTENS } from '../src/oberflaeche/logik/exportname';
import { exportDateiname, exportTitelDerSeite, ueberschriftLesen } from '../src/oberflaeche/dienste/exportname';
import { dateiHerunterladen } from '../src/oberflaeche/dienste/export';
import { pdfErstellen } from '../src/oberflaeche/pdf/ablauf';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';

const VORGABE = 'Ohne Titel';
const md = (titel: string, text: string) => exportTitel({ titel, art: 'markdown', text }, VORGABE, ueberschriftLesen);

describe('Regel für den Exportnamen', () => {
  it('neue, unbenannte Seite: die erste Überschrift, ohne Auszeichnung', () => {
    expect(md('Ohne Titel', 'Vorweg ein Satz.\n\n## **Einkauf** für `Samstag`\n\n# Später\n')).toBe('Einkauf für Samstag');
    expect(md('Ohne Titel 2', '# Reiseplan\n')).toBe('Reiseplan');
    expect(md('', '# Reiseplan\n')).toBe('Reiseplan');
    expect(md('Ohne Titel', '# [Bericht](https://example.org) 2026\n')).toBe('Bericht 2026');
  });

  it('der Titel aus dem Vorspann geht vor, auch bei benannten Seiten', () => {
    expect(md('Ohne Titel', '---\ntitle: "Protokoll"\n---\n# Überschrift\n')).toBe('Protokoll');
    expect(md('notiz-17', '---\ntitle: Protokoll\n---\nText\n')).toBe('Protokoll');
  });

  it('Gegenprobe: eine benannte Seite behält ihren Namen', () => {
    expect(md('Projekt', '# Einleitung\n')).toBe('Projekt');
    expect(md('Ohne Titelblatt', '# Einleitung\n')).toBe('Ohne Titelblatt');
  });

  it('Gegenprobe: Überschriften in Code und Vorspann zählen nicht, ohne Überschrift bleibt der vorgegebene Name', () => {
    expect(md('Ohne Titel', '```\n# kein Titel\n```\nText\n')).toBe('Ohne Titel');
    expect(md('Ohne Titel', '---\ntags: [a]\n---\nnur Text\n')).toBe('Ohne Titel');
    expect(md('Ohne Titel 3', '#\n\nText\n')).toBe('Ohne Titel 3');
    expect(md('', '')).toBe('Ohne Titel');
  });

  it('Gegenprobe: wörtlicher Text und Handschrift haben keine Überschriften', () => {
    expect(exportTitel({ titel: 'Ohne Titel', art: 'text', text: '# keine Überschrift\n' }, VORGABE, ueberschriftLesen)).toBe('Ohne Titel');
    expect(exportTitel({ titel: 'Skizze', art: 'handschrift', text: '<svg/>' }, VORGABE, ueberschriftLesen)).toBe('Skizze');
  });

  it('ersetzt einen Punkt am Anfang und Steuerzeichen wie die übrigen verbotenen Zeichen', () => {
    expect(alsDateiname('.versteckt', VORGABE)).toBe('-versteckt');
    expect(alsDateiname('  ..htaccess', VORGABE)).toBe('-.htaccess');
    expect(alsDateiname('Plan\u0000A\u001fB\u007fC\u0085D', VORGABE)).toBe('Plan-A-B-C-D');
    expect(alsDateiname('# .Notiz', VORGABE)).toBe('# .Notiz');
    expect(md('Ohne Titel', '# .config ansehen\n')).toBe('.config ansehen');
    expect(alsDateiname(md('Ohne Titel', '# .config ansehen\n'), VORGABE)).toBe('-config ansehen');
  });

  it('Gegenprobe: Tabulator und Zeilenumbruch bleiben Leerraum, Punkte im Namen bleiben', () => {
    expect(alsDateiname('Plan\tA\r\nB', VORGABE)).toBe('Plan A B');
    expect(alsDateiname('Version 1.2.', VORGABE)).toBe('Version 1.2.');
  });

  it('kürzt lange Überschriften und macht Dateinamen sicher', () => {
    const lang = 'Wort '.repeat(60);
    expect([...md('Ohne Titel', `# ${lang}\n`)].length).toBeLessThanOrEqual(NAME_AUS_UEBERSCHRIFT_HOECHSTENS);
    expect(alsDateiname('Plan: A/B <neu>?', VORGABE)).toBe('Plan- A-B -neu--');
    expect(alsDateiname('  ', VORGABE)).toBe('Ohne Titel');
    expect(istVorgabeName('Ohne Titel 12', VORGABE)).toBe(true);
    expect(istVorgabeName('Ohne Titel x', VORGABE)).toBe(false);
  });

  it('Gegenprobe: lange Namen in Schriften mit mehr Bytes je Zeichen bleiben unter der Grenze der Dateisysteme', () => {
    const bytes = (text: string) => new TextEncoder().encode(text).length;
    // Japanisch braucht drei Bytes je Zeichen, die Familie aus Zeichen mit Verbinder 18: 100 Zeichen wären zu lang.
    for (const ueberschrift of ['東京都'.repeat(40), '👨‍👩‍👧'.repeat(30), 'Ä'.repeat(300)]) {
      const name = alsDateiname(md('Ohne Titel', `# ${ueberschrift}\n`), VORGABE);
      expect(bytes(name), ueberschrift.slice(0, 3)).toBeLessThanOrEqual(DATEINAME_HOECHSTENS_BYTES);
      expect(bytes(`${name}.html`)).toBeLessThan(255);
      // Gekürzt wird nur zwischen ganzen Zeichen: keine halbe Familie, kein verwaistes Verbindungszeichen.
      expect(ueberschrift.startsWith(name), ueberschrift.slice(0, 3)).toBe(true);
      expect(name.endsWith('\u200d')).toBe(false);
    }
    // Auch ein langer Titel aus dem Vorspann.
    expect(bytes(alsDateiname('Ü'.repeat(400), VORGABE))).toBeLessThanOrEqual(DATEINAME_HOECHSTENS_BYTES);
    // Ein Akzent als eigenes Zeichen (e + ´) bleibt beim Kürzen an seinem Buchstaben.
    const akzent = md('Ohne Titel', `# ${'x'.repeat(NAME_AUS_UEBERSCHRIFT_HOECHSTENS - 1)}e\u0301 und mehr\n`);
    expect(akzent.endsWith('e\u0301') || akzent.endsWith('x')).toBe(true);
  });
});

describe('Export der offenen Seite', () => {
  function offen(teil: Partial<OffenesDokumentVoll>): void {
    dokumente.zustand.aktuell = { pfad: undefined, titel: 'Ohne Titel', text: '', zustand: 'gespeichert', nurQuelltext: false, art: 'markdown', ...teil };
  }

  afterEach(() => {
    dokumente.zustand.aktuell = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function heruntergeladen(): string[] {
    const namen: string[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:probe', revokeObjectURL: () => undefined }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      namen.push(this.download);
    });
    return namen;
  }

  it('nimmt für PDF, HTML und Download die erste Überschrift einer neuen Seite', () => {
    sitzung.editor = null;
    sitzung.ansicht = 'bearbeiten';
    offen({ text: '# Einkauf: Samstag\n\nMilch\n' });
    expect(exportTitelDerSeite()).toBe('Einkauf: Samstag');
    expect(exportDateiname()).toBe('Einkauf- Samstag');
    const namen = heruntergeladen();
    dateiHerunterladen();
    // Auch mit Ort im Speicher des Browsers, solange sie "Ohne Titel" heißt.
    offen({ pfad: 'Ohne Titel.md', text: '# Einkauf: Samstag\n' });
    dateiHerunterladen();
    expect(namen).toEqual(['Einkauf- Samstag.md', 'Einkauf- Samstag.md']);
  });

  it('nimmt den Text der Überschrift, wie der Editor ihn zeigt: Wiki-Links mit ihrem Text, Zeichen im Wort bleiben', () => {
    sitzung.editor = null;
    const name = (text: string) => {
      offen({ text });
      return exportTitelDerSeite();
    };
    expect(name('# Notizen zu [[Projekt Alpha]]\n')).toBe('Notizen zu Projekt Alpha');
    expect(name('# [[projekt-alpha|Projekt Alpha]] Plan\n')).toBe('Projekt Alpha Plan');
    expect(exportDateiname()).toBe('Projekt Alpha Plan');
    expect(name('# snake_case_name\n')).toBe('snake_case_name');
    expect(name('# E=mc² und ~/Ordner\n')).toBe('E=mc² und ~/Ordner');
    expect(name('# Titel \\# mit Raute\n')).toBe('Titel # mit Raute');
    expect(name('# ![Logo](logo.png) Firma\n')).toBe('Firma');
    // Als Überschrift gelesen: "1. Kapitel" ist keine Liste.
    expect(name('# 1. Einleitung\n')).toBe('1. Einleitung');
    // Gegenprobe: Auszeichnung und Links bleiben ohne ihre Zeichen.
    expect(name('## **Einkauf** für `Samstag` ~~alt~~ [Plan](https://example.org)\n')).toBe('Einkauf für Samstag alt Plan');
  });

  it('PDF und seine Bilder heißen nach derselben Regel wie jeder andere Export', async () => {
    sitzung.editor = null;
    sitzung.ansicht = 'bearbeiten';
    offen({ text: '# Einkauf: Samstag\n\nMilch\n' });
    vi.mocked(exportDateiname).mockClear();
    // Die Wahl des Erzeugers fragt nach der Art des Geräts.
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const r = await pdfErstellen({ signal: new AbortController().signal, fortschritt: () => undefined });
    expect([r.stamm, r.dateiname]).toEqual(['Einkauf- Samstag', 'Einkauf- Samstag.pdf']);
    expect(exportDateiname).toHaveBeenCalledTimes(1);
  });

  it('Gegenprobe: eine benannte Seite lädt mit ihrem Dateinamen herunter', () => {
    sitzung.editor = null;
    offen({ pfad: 'Ordner/Projekt.md', titel: 'Projekt', text: '# Einleitung\n' });
    const namen = heruntergeladen();
    dateiHerunterladen();
    expect(namen).toEqual(['Projekt.md']);
    expect(exportTitelDerSeite()).toBe('Projekt');
  });
});
