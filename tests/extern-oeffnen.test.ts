/**
 * Öffnen nach außen: Links aus Seiten, Hilfe und Medien gehen nur mit http, https und mailto hinaus, eigene
 * Anzeigeadressen der App (blob:, asset:) öffnen wie bisher. Gegenproben: file, javascript (auch verschleiert), data,
 * Schemata anderer Programme und Adressen ohne Schema öffnen nicht, und eine Meldung sagt warum. Die Liste teilt die
 * Oberfläche mit der App für den Rechner (`src-tauri/src/aussen.rs`, dort eigene Tests).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { AUSSEN_SCHEMATA, anzeigeErlaubt, EIGENE_SCHEMATA, externErlaubt, externGesperrtMeldung, schemaVon } from '../src/kern/extern';
import { editorKontext } from '../src/oberflaeche/editorKontext';
import { hilfeKontext } from '../src/oberflaeche/hilfe/kontext';
import { anzeigeOeffnen } from '../src/oberflaeche/dienste/extern';
import { linkZielOeffnen } from '../src/oberflaeche/dienste/aktionen';
import { meldungen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { MedienDienst } from '../src/editor/erweiterungen/medien/dienst';
import { aussenMeldungenAnmelden, AUSSEN_EREIGNISSE } from '../src/oberflaeche/tauri/aussen';
import { KERN_TEXTE } from '../src/texte/kern';
import { kontextAttrappe } from './medien-hilfen';

const GESPERRT = [
  'file:///home/ich/geheim.txt',
  'javascript:alert(1)',
  ' JavaScript:alert(1)',
  'java\tscript:alert(1)',
  'data:text/html,<b>x</b>',
  'vscode://file/etc/hosts',
  'smb://server/freigabe',
  'ftp://example.org/datei',
  '//example.org/ohne-schema',
  '',
];

describe('Regel', () => {
  it('http, https und mailto gehen hinaus, eigene Anzeigeadressen nur als Anzeige', () => {
    expect(AUSSEN_SCHEMATA).toEqual(['http', 'https', 'mailto']);
    for (const a of ['https://example.org/a?b=1', 'HTTP://example.org', 'mailto:jemand@example.org']) {
      expect(externErlaubt(a), a).toBe(true);
      expect(anzeigeErlaubt(a), a).toBe(true);
    }
    expect(EIGENE_SCHEMATA).toEqual(['blob', 'asset']);
    for (const a of ['blob:http://localhost:5173/1234', 'asset://localhost/%2FUsers%2Fbild.png']) {
      expect(externErlaubt(a), a).toBe(false);
      expect(anzeigeErlaubt(a), a).toBe(true);
    }
  });

  it('Gegenprobe: alles andere bleibt zu, auch verschleiert', () => {
    for (const a of GESPERRT) {
      expect(externErlaubt(a), a).toBe(false);
      expect(anzeigeErlaubt(a), a).toBe(false);
    }
    expect(schemaVon('java\tscript:alert(1)')).toBe('javascript');
    expect(schemaVon('Seite.md')).toBeNull();
  });

  it('die Meldung nennt das Schema und was erlaubt ist', () => {
    expect(externGesperrtMeldung('file:///x')).toBe(
      'Diesen Link öffnet MarkdownCraft nicht, weil er mit "file:" beginnt. Nach außen öffnet MarkdownCraft nur Links mit http, https oder mailto.',
    );
    expect(externGesperrtMeldung('//example.org')).toBe(
      'Diesen Link öffnet MarkdownCraft nicht, weil ihm die Art fehlt, etwa "https:". Nach außen öffnet MarkdownCraft nur Links mit http, https oder mailto.',
    );
  });

  it('Oberfläche und App für den Rechner lesen dieselbe Liste', () => {
    const rust = readFileSync('src-tauri/src/aussen.rs', 'utf-8');
    expect(rust).toContain('include_str!("../../src/kern/extern-schemata.json")');
    expect(rust).toContain(`"${AUSSEN_EREIGNISSE.gesperrt}"`);
    expect(rust).toContain(`"${AUSSEN_EREIGNISSE.fehler}"`);
    expect(rust).toContain(`"${AUSSEN_EREIGNISSE.ladenGesperrt}"`);
    const quellen = ['src/oberflaeche/editorKontext.ts', 'src/oberflaeche/dienste/aktionen.ts', 'src/oberflaeche/hilfe/kontext.ts'];
    for (const q of quellen) expect(readFileSync(q, 'utf-8'), q).not.toContain('window.open(');
  });
});

describe('Öffnen in der Oberfläche', () => {
  let geoeffnet: string[] = [];

  beforeEach(() => {
    geoeffnet = [];
    meldungen.liste = [];
    vi.spyOn(window, 'open').mockImplementation((adresse) => {
      geoeffnet.push(String(adresse));
      return null;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    meldungen.liste = [];
  });

  const texte = () => meldungen.liste.map((m) => m.text);

  it('Links aus Seiten: erlaubte in einem neuen Tab', () => {
    editorKontext.linkOeffnen('https://example.org/');
    editorKontext.linkOeffnen('mailto:jemand@example.org');
    linkZielOeffnen({ art: 'extern', adresse: 'http://example.org/' });
    expect(geoeffnet).toEqual(['https://example.org/', 'mailto:jemand@example.org', 'http://example.org/']);
    expect(texte()).toEqual([]);
  });

  it('Gegenprobe: Links aus Seiten, Begriffen und Hilfe mit anderem Schema öffnen nicht und melden es', () => {
    editorKontext.linkOeffnen('file:///etc/passwd');
    linkZielOeffnen({ art: 'extern', adresse: 'javascript:alert(1)' });
    hilfeKontext('start.md').linkOeffnen('vscode://datei');
    expect(geoeffnet).toEqual([]);
    expect(texte()).toEqual([externGesperrtMeldung('file:///etc/passwd'), externGesperrtMeldung('javascript:x'), externGesperrtMeldung('vscode://x')]);
  });

  it('Dateien im Bereich öffnen mit ihrer Anzeigeadresse, fremde Schemata nicht', () => {
    expect(anzeigeOeffnen('blob:http://localhost/1')).toBe(true);
    expect(anzeigeOeffnen('file:///x')).toBe(false);
    expect(geoeffnet).toEqual(['blob:http://localhost/1']);
    expect(texte()).toEqual([externGesperrtMeldung('file:///x')]);
  });

  it('Medien: "In neuem Fenster" nur mit erlaubter oder eigener Adresse', async () => {
    const k = kontextAttrappe();
    k.anzeigeUrl = async (verweis) => (/^[a-z]+:/i.test(verweis) ? verweis : `blob:test/${verweis}`);
    const dienst = new MedienDienst(k);
    await dienst.oeffnen('assets/bild.png');
    await dienst.oeffnen('https://example.org/bild.png');
    await dienst.oeffnen('javascript:alert(1)');
    expect(geoeffnet).toEqual(['blob:test/assets/bild.png', 'https://example.org/bild.png']);
    expect(k.meldungen).toEqual([{ text: externGesperrtMeldung('javascript:x'), art: 'info' }]);
  });
});

describe('Meldungen der App für den Rechner', () => {
  it('gesperrte Adresse und Fehler des Systems kommen als verständliche Meldung', async () => {
    const hoerer = new Map<string, (nutzlast: string) => void>();
    let abgemeldet = 0;
    const tauri = {
      hoeren: async <T,>(ereignis: string, rueckruf: (n: T) => void) => {
        hoerer.set(ereignis, rueckruf as (n: string) => void);
        return () => void abgemeldet++;
      },
    };
    const gemeldet: [string, string][] = [];
    const ab = await aussenMeldungenAnmelden(tauri, (text, art) => void gemeldet.push([text, art]));
    hoerer.get(AUSSEN_EREIGNISSE.gesperrt)!('smb://server/x');
    hoerer.get(AUSSEN_EREIGNISSE.fehler)!('mailto:a@b.c');
    hoerer.get(AUSSEN_EREIGNISSE.ladenGesperrt)!('https://werbung.example.org/rahmen?x=1');
    hoerer.get(AUSSEN_EREIGNISSE.ladenGesperrt)!('file:///etc/passwd');
    expect(gemeldet).toEqual([
      [externGesperrtMeldung('smb://x'), 'info'],
      [KERN_TEXTE.externFehler, 'fehler'],
      ['Eine fremde Seite wollte sich in MarkdownCraft öffnen (werbung.example.org). MarkdownCraft hat das gesperrt.', 'info'],
      ['Eine fremde Seite wollte sich in MarkdownCraft öffnen. MarkdownCraft hat das gesperrt.', 'info'],
    ]);
    ab();
    expect(abgemeldet).toBe(3);
  });
});
