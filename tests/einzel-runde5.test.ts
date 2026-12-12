/**
 *, Runde 5: Einzelmodus ohne Seitenleiste, gleichnamige Seiten mit anderer Endung, wörtlicher Text in Ansicht,
 * Befehlen, Adresse, Export und Suche, Mod+S bei einem Dokument ohne Ort, Texte der Startseite nach der Ablage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EntwurfBereich, FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import type { Ablage, Arbeitsbereich, Eintrag } from '../src/ablage/schnittstelle';
import { gut } from '../src/ablage/schnittstelle';
import { arbeitsbereich, ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { dokumente, type OffenesDokumentVoll } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { anzeigeTitel, baueBaum, gleichnamigeSeiten, type BaumOptionen } from '../src/kern/seitenbaum';
import { Aufloeser, seitenZielPfad } from '../src/kern/begriffe/aufloesung';
import { SuchIndex } from '../src/kern/suche';
import { befehl, registrieren } from '../src/kern/befehle';
import { knotenAnzeige, sichtbareZeilen } from '../src/oberflaeche/logik/baum';
import { adresseBilden, ortAusZustand } from '../src/oberflaeche/logik/adresse';
import { ansichtMoeglich, gezeigteAnsicht, naechsteAnsicht, wirksameAnsicht } from '../src/oberflaeche/kopf/ansichten';
import { aktuellerText, inhaltsText, reinTextAnmelden, vonAussenSetzen } from '../src/oberflaeche/dienste/text';
import { dateiHerunterladen } from '../src/oberflaeche/dienste/export';
import { bereicheImBrowser } from '../src/oberflaeche/dienste/ablage';
import { oeffnetAlsDokument } from '../src/oberflaeche/dienste/aktionen';
import { einzeldateiZiele, einzeldateiZieleSetzen, speichern } from '../src/oberflaeche/start/oeffnen';
import { einzelModus } from '../src/oberflaeche/zustand/modus';
import { gliederungMoeglich, leisteMoeglich, leisteSichtbar } from '../src/oberflaeche/zustand/flaechen';
import { sitzung } from '../src/oberflaeche/zustand/sitzung.svelte';
import { huellenBefehle } from '../src/oberflaeche/befehle';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const BAUM: BaumOptionen = { alleDateien: false, anhangOrdner: 'assets', reihenfolge: {}, meta: () => undefined };

function eintraege(pfade: string[]): Eintrag[] {
  return pfade.map((p) => (p.endsWith('/') ? { pfad: p.slice(0, -1), name: p.slice(0, -1).split('/').pop() ?? '', art: 'ordner' } : { pfad: p, name: p.split('/').pop() ?? '', art: 'datei' }));
}

function offen(dok: Partial<OffenesDokumentVoll>): void {
  dokumente.zustand.aktuell = {
    pfad: 'probe.txt', titel: 'probe', text: '', zustand: 'gespeichert', nurQuelltext: true, art: 'text', ...dok,
  };
}

beforeEach(() => {
  zuruecksetzen();
  sitzung.ansicht = 'bearbeiten';
  sitzung.speichernUnterOffen = false;
  sitzung.darstellungOffen = false;
});

afterEach(() => {
  dokumente.zustand.aktuell = null;
  arbeitsbereich.schliessen();
});

describe('Gleicher Name, andere Endung', () => {
  it('beide Dateien sind Seiten mit vollem Pfad als Kennung, angezeigt mit Endung', () => {
    const baum = baueBaum(eintraege(['probe.md', 'probe.txt', 'anders.txt']), BAUM);
    expect(baum.map((k) => k.id)).toEqual(['anders.txt', 'probe.md', 'probe.txt']);
    const gleich = gleichnamigeSeiten(baum);
    expect([...gleich].sort()).toEqual(['probe.md', 'probe.txt']);
    expect(baum.map((k) => anzeigeTitel(k, gleich))).toEqual(['anders', 'probe.md', 'probe.txt']);
    expect(sichtbareZeilen(baum, new Set()).map((z) => z.name)).toEqual(['anders', 'probe.md', 'probe.txt']);
    expect(knotenAnzeige(baum, 'probe.txt')).toBe('probe.txt');
    expect(knotenAnzeige(baum, 'anders.txt')).toBe('anders');
  });

  it('der Unterseiten-Ordner gehört der Markdown-Datei, die Textdatei bleibt eigene Seite', () => {
    const baum = baueBaum(eintraege(['probe.txt', 'probe.md', 'probe/', 'probe/kind.md']), BAUM);
    expect(baum.map((k) => [k.id, k.ordner, k.kinder.length])).toEqual([['probe.md', 'probe', 1], ['probe.txt', undefined, 0]]);
  });

  it('ohne Kollision bleibt der Titel ohne Endung, auch in tieferen Ebenen je Reihe', () => {
    const baum = baueBaum(eintraege(['a/', 'a/probe.md', 'probe.txt', 'a.md']), BAUM);
    const zeilen = sichtbareZeilen(baum, new Set(['a.md']));
    expect(zeilen.map((z) => z.name)).toEqual(['a', 'probe', 'probe']);
  });

  it('Auflösung: ohne Endung Markdown, mit Endung die Textdatei; Zielpfad trifft genau', () => {
    const a = new Aufloeser({
      begriffe: [],
      seiten: [{ pfad: 'probe.txt', titel: 'probe' }, { pfad: 'probe.markdown', titel: 'probe' }, { pfad: 'probe.md', titel: 'probe' }],
      eintraege: [],
    });
    expect(a.aufloesen('probe').ziel).toMatchObject({ art: 'seite', pfad: 'probe.md' });
    expect(a.aufloesen('probe.txt').ziel).toMatchObject({ art: 'seite', pfad: 'probe.txt' });
    expect(a.aufloesen('probe.markdown').ziel).toMatchObject({ art: 'seite', pfad: 'probe.markdown' });
    expect(seitenZielPfad('probe.txt')).toBe('probe.txt');
    expect(seitenZielPfad('Ordner/Plan.md')).toBe('Ordner/Plan');
    expect(seitenZielPfad('Ordner/index.md')).toBe('Ordner');
    expect(a.aufloesen(seitenZielPfad('probe.txt')).ziel).toMatchObject({ pfad: 'probe.txt' });
  });

  it('Bereich: beide Seiten im Baum, Umbenennen fasst die Textdatei nicht an', async () => {
    const roh = '[Probe](probe.md) [[probe]]\r\n';
    const fs = await attrappe({ 'probe.md': '# Probe\n', 'probe.txt': roh, 'b.md': '[Probe](probe.md)\n' }).bereit();
    const bereich: Arbeitsbereich = new OrdnerArbeitsbereich({
      id: 'o', name: 'Ordner', art: 'browser-ordner', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
      uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    const ab = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
    await ab.oeffnen(bereich);
    expect(ab.zustand.baum.map((k) => k.id)).toEqual(['b.md', 'probe.md', 'probe.txt']);
    expect(ab.folgenUmbenennen('probe.md', 'Neu').verweise.map((v) => v.pfad)).toEqual(['b.md']);
    const r = await ab.umbenennen('probe.md', 'Neu');
    expect(r.ok).toBe(true);
    expect(fs.lesen('probe.txt')).toBe(roh);
    expect(fs.lesen('b.md')).toBe('[Probe](Neu.md)\n');
    expect(ab.rueckverweise('Neu.md').map((t) => t.pfad)).toEqual(['b.md']);
  });

  it('Unterseiten der Textdatei landen nie im Ordner der gleichnamigen Markdown-Seite', async () => {
    const fs = await attrappe({ 'probe.md': '# Probe\n', 'probe.txt': 'Text\n', 'probe/kind.md': '# Kind\n', 'b.md': '# B\n' }).bereit();
    const bereich: Arbeitsbereich = new OrdnerArbeitsbereich({
      id: 'o', name: 'Ordner', art: 'browser-ordner', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER, beobachter: null,
      uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    const ab = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
    await ab.oeffnen(bereich);
    const anlegen = await ab.seiteAnlegen('probe.txt', 'Neu');
    expect(anlegen.ok ? anlegen.wert : anlegen.fehler.art).toBe('existiert_schon');
    const schieben = await ab.verschieben('b.md', 'probe.txt');
    expect(schieben.ok ? schieben.wert : schieben.fehler.art).toBe('existiert_schon');
    expect(fs.lesen('b.md')).toBe('# B\n');
    expect((await ab.seiteAnlegen('probe.md', 'Neu')).ok).toBe(true);
  });
});

describe('Suche: Text ist kein Markdown', () => {
  it('kein Vorspann, keine Überschriften, keine Links; der ganze Text ist durchsuchbar', () => {
    const index = new SuchIndex({ ortVon: () => '' });
    const a = index.setzen('notiz.txt', '﻿---\r\ntitle: Anders\r\n---\r\n# Rauten [[Ziel]] Wortlaut\r\n');
    expect(a).toMatchObject({ schlagwoerter: [], ueberschriften: [], links: [] });
    expect(a.titel).toBeUndefined();
    expect(a.klartext.startsWith('---\ntitle: Anders')).toBe(true);
    expect(index.titel('notiz.txt')).toBe('notiz');
    index.setzen('seite.md', '[[Ziel]]\n');
    expect(index.linkSeiten()).toEqual(['seite.md']);
    expect(index.suchen('Wortlaut').map((t) => t.pfad)).toEqual(['notiz.txt']);
    expect(index.suchen('Anders').map((t) => t.pfad)).toEqual(['notiz.txt']);
  });
});

describe('Text: Ansichten', () => {
  const text = { art: 'text', nurQuelltext: true } as const;
  const md = { art: 'markdown', nurQuelltext: false } as const;
  const gross = { art: 'markdown', nurQuelltext: true } as const;

  it('Lesen geht bei Text, Quelltext nicht; Bearbeiten ist dort der Texteditor', () => {
    expect(ansichtMoeglich(text, 'lesen')).toBe(true);
    expect(ansichtMoeglich(text, 'bearbeiten')).toBe(true);
    expect(ansichtMoeglich(text, 'quelltext')).toBe(false);
    expect(wirksameAnsicht(text, 'lesen')).toBe('lesen');
    expect(wirksameAnsicht(text, 'bearbeiten')).toBe('quelltext');
    expect(wirksameAnsicht(text, 'quelltext')).toBe('quelltext');
    expect(ansichtMoeglich(gross, 'lesen')).toBe(false);
    expect(wirksameAnsicht(gross, 'lesen')).toBeNull();
  });

  it('Mod+Shift+M wechselt bei Text zwischen Bearbeiten und Lesen, bei Markdown durch alle drei', () => {
    expect(naechsteAnsicht(text, 'quelltext')).toBe('lesen');
    expect(naechsteAnsicht(text, 'lesen')).toBe('quelltext');
    expect(naechsteAnsicht(md, 'bearbeiten')).toBe('lesen');
    expect(naechsteAnsicht(md, 'lesen')).toBe('quelltext');
    expect(naechsteAnsicht(md, 'quelltext')).toBe('bearbeiten');
    expect(naechsteAnsicht(gross, 'quelltext')).toBe('quelltext');
  });

  it('Adresse: Text zeigt kein ?ansicht=quelltext, Lesen bleibt teilbar', () => {
    const ort = (ansicht: 'bearbeiten' | 'lesen' | 'quelltext') =>
      adresseBilden(ortAusZustand({ speicher: 'lokal', bereich: 'b', seite: 'probe.txt', ansicht: gezeigteAnsicht(text, ansicht) }));
    expect(ort('quelltext')).toBe('/lokal/b/probe.txt');
    expect(ort('lesen')).toBe('/lokal/b/probe.txt?ansicht=lesen');
  });

  it('Befehle ohne Sinn bei Text sind nicht verfügbar, Lesen schon', async () => {
    // Die Ansicht wechselt erst, wenn laufende Eingaben im Seitenkopf abgeschlossen sind.
    const abgeschlossen = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
    const ab = registrieren(...huellenBefehle());
    try {
      offen({});
      const geht = (id: string) => befehl(id)?.verfuegbar?.() ?? true;
      expect(geht('ansicht.lesen')).toBe(true);
      expect(geht('ansicht.bearbeiten')).toBe(true);
      expect(geht('ansicht.quelltext')).toBe(false);
      expect(geht('ansicht.gliederung')).toBe(false);
      expect(geht('datei.alsMarkdown')).toBe(false);
      expect(gliederungMoeglich()).toBe(false);
      befehl('ansicht.lesen')?.ausfuehren();
      await abgeschlossen();
      expect(sitzung.ansicht).toBe('lesen');
      befehl('ansicht.wechseln')?.ausfuehren();
      await abgeschlossen();
      expect(sitzung.ansicht).toBe('quelltext');
      offen({ art: 'markdown', nurQuelltext: false, pfad: 'a.md' });
      expect(geht('ansicht.quelltext')).toBe(true);
      expect(geht('ansicht.gliederung')).toBe(true);
      expect(geht('datei.alsMarkdown')).toBe(true);
    } finally {
      ab();
    }
  });
});

describe('Text: echter Inhalt über die Textfläche', () => {
  const DATEI = '﻿eins\r\nzwei\r\n';

  it('aktuellerText liefert BOM und CRLF in Bearbeiten und Lesen, ohne Fläche den gespeicherten Text', () => {
    offen({ text: 'alt' });
    expect(aktuellerText()).toBe('alt');
    let stand = DATEI;
    const gesetzt: string[] = [];
    const ab = reinTextAnmelden({ holen: () => stand, setzen: (t) => gesetzt.push(t) });
    sitzung.ansicht = 'quelltext';
    expect(aktuellerText()).toBe(DATEI);
    sitzung.ansicht = 'lesen';
    stand = `${DATEI}drei`;
    expect(aktuellerText()).toBe(`${DATEI}drei`);
    expect(inhaltsText()).toBe(`${DATEI}drei`);
    vonAussenSetzen('neu\r\n');
    expect(gesetzt).toEqual(['neu\r\n']);
    ab();
    expect(aktuellerText()).toBe('alt');
  });

  it('Export lädt Text als .txt mit unverändertem Inhalt', async () => {
    const blobs: Blob[] = [];
    const namen: string[] = [];
    const erstellen = vi.fn((b: Blob) => (blobs.push(b), 'blob:probe'));
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: erstellen, revokeObjectURL: vi.fn() }));
    const klick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      namen.push(this.download);
    });
    try {
      offen({ pfad: undefined, titel: 'Einkauf' });
      const ab = reinTextAnmelden({ holen: () => DATEI, setzen: () => undefined });
      dateiHerunterladen();
      ab();
      expect(namen).toEqual(['Einkauf.txt']);
      expect(blobs[0].type).toBe('text/plain;charset=utf-8');
      expect(Array.from(new Uint8Array(await blobs[0].arrayBuffer())).slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
      expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blobs[0].arrayBuffer())).toBe(DATEI);
      offen({ pfad: 'daten.json' });
      dateiHerunterladen();
      expect(namen[1]).toBe('daten.json');
    } finally {
      klick.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('Textdateien im Baum öffnen als Dokument, Bilder nicht', () => {
    const knoten = (id: string) => ({ id, art: 'datei' as const, titel: id, kinder: [] });
    expect(oeffnetAlsDokument(knoten('protokoll.log'))).toBe(true);
    expect(oeffnetAlsDokument(knoten('daten.json'))).toBe(true);
    expect(oeffnetAlsDokument(knoten('bild.png'))).toBe(false);
  });
});

describe('Einzelmodus und Speichern', () => {
  it('ohne Ordner keine Seitenleiste und kein Umschalten, die Einstellung bleibt', async () => {
    const ab = registrieren(...huellenBefehle());
    try {
      await arbeitsbereich.oeffnen(new EntwurfBereich('entwurf-1', 'Neu'));
      expect(einzelModus()).toBe(true);
      expect(leisteMoeglich()).toBe(false);
      expect(leisteSichtbar()).toBe(false);
      expect(befehl('ansicht.leiste')?.verfuegbar?.()).toBe(false);
      expect(befehl('navigation.begriffe')?.verfuegbar?.()).toBe(false);
      expect(einstellungen.leisteOffen).toBe(true);
    } finally {
      ab();
    }
  });

  it('Mod+S bei einem Dokument ohne Ort öffnet "Speichern unter", mit Ort wird gespeichert', async () => {
    const vorher = einzeldateiZiele();
    einzeldateiZieleSetzen({ imSpeicherAnlegen: async () => gut(new EntwurfBereich('x', 'x')) });
    const sichern = vi.spyOn(dokumente, 'jetztSpeichern').mockResolvedValue();
    try {
      offen({ pfad: undefined });
      await speichern();
      expect(sitzung.speichernUnterOffen).toBe(true);
      expect(sichern).not.toHaveBeenCalled();
      sitzung.speichernUnterOffen = false;
      offen({ pfad: 'probe.txt' });
      await speichern();
      expect(sitzung.speichernUnterOffen).toBe(false);
      expect(sichern).toHaveBeenCalledTimes(1);
      einzeldateiZieleSetzen({});
      offen({ pfad: undefined });
      await speichern();
      expect(sitzung.speichernUnterOffen).toBe(false);
    } finally {
      sichern.mockRestore();
      einzeldateiZieleSetzen(vorher);
    }
  });
});

describe('Startseite: Texte nach der Ablage', () => {
  it('Bereiche im Browser nur bei Browser-Ablagen, in der App als Ordner', () => {
    const mit = (art: Ablage['art']) => ({ art }) as Ablage;
    expect(bereicheImBrowser(mit('browser-ordner'))).toBe(true);
    expect(bereicheImBrowser(mit('browser-speicher'))).toBe(true);
    expect(bereicheImBrowser(mit('tauri'))).toBe(false);
  });
});
