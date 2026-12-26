/** Begriffe: Datei, Auflösung, Erkennen, Pflege über mehrere Seiten byte-genau, Umzüge. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { BEGRIFFE_DATEI, BegriffeDatei, zellenLesen } from '../src/kern/begriffe/tabelle';
import { Aufloeser } from '../src/kern/begriffe/aufloesung';
import { Erkenner } from '../src/kern/begriffe/erkennen';
import { findeWikiLinks } from '../src/kern/links';
import type { Begriff } from '../src/kern/vertrag';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const KOPF = '| Begriff | Ziel | Varianten | Beschreibung |\n|---|---|---|---|\n';
const b = (name: string, ziel: string, varianten: string[] = [], beschreibung = '', mappe = ''): Begriff => ({ name, ziel, varianten, beschreibung, mappe });

async function kernMit(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`,
    name: 'Test',
    art: 'browser-speicher',
    wurzel: fs.wurzel,
    faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null,
    uhr: () => fs.uhr.jetzt,
    adressen: adressenAttrappe(),
  });
  const bus = new EreignisBus<KernEreignisse>();
  const kern = new ArbeitsbereichKern(bus);
  await kern.oeffnen(bereich);
  return { fs, bereich, bus, kern };
}

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('Begriffe-Datei', () => {
  it('liest die Tabelle aus FORMAT.md', () => {
    const text = `${KOPF}| Projekt Alpha | Projekte/Alpha#Ziele | Alpha, Alphas | Unser erstes Projekt |\n| Handbuch | https://beispiel.de/handbuch | | |\n| Altes Projekt | -> Projekt Alpha | | Weiterleitung nach dem Umzug |\n`;
    expect(BegriffeDatei.lesen(text).liste()).toEqual([
      b('Projekt Alpha', 'Projekte/Alpha#Ziele', ['Alpha', 'Alphas'], 'Unser erstes Projekt'),
      b('Handbuch', 'https://beispiel.de/handbuch'),
      b('Altes Projekt', '-> Projekt Alpha', [], 'Weiterleitung nach dem Umzug'),
    ]);
  });

  it('ist robust gegen Hand-Änderungen: Spaltenfolge, fremde Spalten, Text drumherum, maskierte Pipes', () => {
    const text = '# Meine Begriffe\n\nNotiz davor.\n\nZiel | Notiz | Begriff\n:--|--|--\nA\\|B | wichtig | Erster\n | leer |\n\nDanach.\n';
    const d = BegriffeDatei.lesen(text);
    expect(d.liste()).toEqual([b('Erster', 'A|B')]);
    expect(zellenLesen('| a \\| b | c |')).toEqual(['a | b', 'c']);
    expect(d.text()).toBe(text);
  });

  it('ändert nur die betroffene Zeile, unbekannte Spalten bleiben, Zeilenenden wie gelesen', () => {
    const text = '| Begriff | Ziel | Farbe |\r\n|---|---|---|\r\n|  A |  x  | rot |\r\n| B | y | blau |\r\n';
    const d = BegriffeDatei.lesen(text);
    d.ersetzen({ name: 'b', mappe: '' }, b('B neu', 'z'));
    d.anlegen(b('C', 'w', ['c1']));
    expect(d.text()).toBe('| Begriff | Ziel | Farbe |\r\n|---|---|---|\r\n|  A |  x  | rot |\r\n| B neu | z | blau |\r\n| C | w | |\r\n');
    d.entfernen({ name: 'A', mappe: '' });
    expect(d.liste().map((x) => x.name)).toEqual(['B neu', 'C']);
  });

  it('legt die Tabelle an, wenn es keine gibt', () => {
    const d = BegriffeDatei.lesen('Nur Text');
    d.anlegen(b('A', 'x', ['a', 'b'], 'Text mit | Pipe'));
    expect(d.text()).toBe(`Nur Text\n\n${KOPF}| A | x | a, b | Text mit \\| Pipe |\n`);
    expect(BegriffeDatei.lesen(d.text()).liste()).toEqual([b('A', 'x', ['a', 'b'], 'Text mit | Pipe')]);
  });
});

describe('Auflösung', () => {
  const seiten = [
    { pfad: 'Projekte/Alpha.md', titel: 'Alpha Projekt' },
    { pfad: 'Projekte/Beta/index.md', titel: 'Beta' },
    { pfad: 'Notizen/Beta.md', titel: 'Beta' },
    { pfad: 'Start.md', titel: 'Start' },
  ];
  const eintraege = [
    { pfad: 'Handschrift', art: 'ordner' as const },
    { pfad: 'Handschrift/Stapel/Blatt.handschrift.svg', art: 'datei' as const },
    { pfad: 'Handschrift/Heft', art: 'ordner' as const },
    { pfad: 'Handschrift/Heft/heft.json', art: 'datei' as const },
  ];
  const aufloeser = (begriffe: Begriff[]) => new Aufloeser({ begriffe, seiten, eintraege });

  it('Begriffe samt Varianten vor Titel vor Pfad, Groß/Klein egal', () => {
    const a = aufloeser([b('Start', 'Projekte/Alpha#Ziele', ['Los'])]);
    expect(a.aufloesen('start').ziel).toEqual({ art: 'seite', pfad: 'Projekte/Alpha.md', anker: 'Ziele', ueber: { name: 'Start', mappe: '' } });
    expect(a.aufloesen('LOS#Mehr').ziel).toEqual({ art: 'seite', pfad: 'Projekte/Alpha.md', anker: 'Mehr', ueber: { name: 'Start', mappe: '' } });
    expect(a.aufloesen('alpha projekt').ziel).toEqual({ art: 'seite', pfad: 'Projekte/Alpha.md', anker: undefined });
    expect(a.aufloesen('Notizen/Beta').ziel).toMatchObject({ art: 'seite', pfad: 'Notizen/Beta.md' });
    expect(a.aufloesen('Projekte/Beta').ziel).toMatchObject({ art: 'seite', pfad: 'Projekte/Beta/index.md' });
    // Gleiche Titel: der kürzeste Pfad gewinnt.
    expect(a.aufloesen('Beta').ziel).toMatchObject({ pfad: 'Notizen/Beta.md' });
    expect(a.aufloesen('#Abschnitt').ziel).toEqual({ art: 'seite', pfad: '', anker: 'Abschnitt' });
  });

  it('verfolgt Ketten, erkennt Kreise und lässt Adressen extern', () => {
    const a = aufloeser([
      b('Alt', '-> Mittel'),
      b('Mittel', '-> Start'),
      b('Kreis A', '-> Kreis B'),
      b('Kreis B', '-> Kreis A'),
      b('Handbuch', 'https://beispiel.de/h'),
      b('Notiz: Montag', 'Start'),
    ]);
    expect(a.aufloesen('Alt')).toMatchObject({ ziel: { art: 'seite', pfad: 'Start.md', ueber: { name: 'Alt', mappe: '' } }, stufe: 'name' });
    expect(a.aufloesen('Alt').kette.map((x) => x.name)).toEqual(['Alt', 'Mittel']);
    expect(a.aufloesen('Kreis A').ziel).toEqual({ art: 'fehlt', ziel: 'Kreis A' });
    expect(a.aufloesen('Handbuch').ziel).toEqual({ art: 'extern', adresse: 'https://beispiel.de/h', ueber: { name: 'Handbuch', mappe: '' } });
    expect(a.aufloesen('https://x.de/a#b').ziel).toEqual({ art: 'extern', adresse: 'https://x.de/a#b' });
    expect(a.aufloesen('Notiz: Montag').ziel).toMatchObject({ art: 'seite', pfad: 'Start.md' });
  });

  it('ein Begriff ins Leere fällt auf Titel zurück, ein veralteter Pfad auf seinen letzten Teil', () => {
    const a = aufloeser([b('Start', 'Weg/Fort'), b('Umgezogen', 'Alt/Ort/Alpha Projekt')]);
    expect(a.aufloesen('Start').ziel).toMatchObject({ art: 'seite', pfad: 'Start.md' });
    expect(a.aufloesen('Umgezogen').ziel).toMatchObject({ art: 'seite', pfad: 'Projekte/Alpha.md', ueber: { name: 'Umgezogen', mappe: '' } });
    expect(a.aufloesen('Irgendwo/Start')).toMatchObject({ ziel: { art: 'seite', pfad: 'Start.md' }, stufe: 'rest' });
    expect(a.aufloesen('Gibt es nicht').ziel).toEqual({ art: 'fehlt', ziel: 'Gibt es nicht' });
  });

  it('Handschrift: Blatt und Heft mit Seite', () => {
    const a = aufloeser([b('Skizze', '~handschrift/Stapel/Blatt')]);
    expect(a.aufloesen('~handschrift/Stapel/Blatt').ziel).toEqual({ art: 'handschrift', pfad: 'Handschrift/Stapel/Blatt.handschrift.svg' });
    expect(a.aufloesen('~handschrift/Heft#Seite 3').ziel).toEqual({ art: 'handschrift', pfad: 'Handschrift/Heft', seite: 3 });
    // Ein Blatt hat Seiten, der Anker nennt die Seite.
    expect(a.aufloesen('~handschrift/Stapel/Blatt#Seite 2').ziel).toEqual({ art: 'handschrift', pfad: 'Handschrift/Stapel/Blatt.handschrift.svg', seite: 2 });
    // Nur ein Seitenanker zählt als Seite, eine Zahl in einem anderen Anker nicht.
    expect(a.aufloesen('~handschrift/Stapel/Blatt#Notiz 2024').ziel).toEqual({ art: 'handschrift', pfad: 'Handschrift/Stapel/Blatt.handschrift.svg' });
    expect(a.aufloesen('~handschrift/Stapel/Blatt#2').ziel).toEqual({ art: 'handschrift', pfad: 'Handschrift/Stapel/Blatt.handschrift.svg', seite: 2 });
    expect(a.aufloesen('Skizze').ziel).toMatchObject({ art: 'handschrift', ueber: { name: 'Skizze', mappe: '' } });
    expect(a.aufloesen('~handschrift/Fehlt').ziel.art).toBe('fehlt');
  });
});

describe('Erkennen', () => {
  const erkenner = new Erkenner([
    { wort: 'Projekt Alpha', ziel: 'Projekt Alpha' },
    { wort: 'Alpha', ziel: 'Projekt Alpha' },
    { wort: 'Größe', ziel: 'Maße' },
    { wort: 'ab', ziel: 'zu kurz' },
  ]);

  it('ganze Wörter, Umlaute, Groß/Klein egal, längster Treffer zuerst', () => {
    const text = 'Das projekt  alpha und Alphabet, GRÖSSE nicht, aber größe ja; ab nie.';
    expect(erkenner.erkennen(text).map((t) => [text.slice(t.start, t.ende), t.ziel])).toEqual([
      ['projekt  alpha', 'Projekt Alpha'],
      ['größe', 'Maße'],
    ]);
  });

  it('Wörter mit Bindestrich, Punkt und Pluszeichen (Muster im Unicode-Modus)', () => {
    const e = new Erkenner([
      { wort: 'E-Mail', ziel: 'E-Mail' },
      { wort: 'Wochen-Plan 2.0', ziel: 'Plan' },
      { wort: 'C++', ziel: 'C++' },
    ]);
    const text = 'Per e-mail den Wochen-Plan 2.0 in C++ schicken, nicht EMail.';
    expect(e.erkennen(text).map((t) => [text.slice(t.start, t.ende), t.ziel])).toEqual([
      ['e-mail', 'E-Mail'],
      ['Wochen-Plan 2.0', 'Plan'],
      ['C++', 'C++'],
    ]);
  });

  it('nie in Code, Links, Adressen, HTML oder Vorspann', () => {
    const text = '---\ntitle: Alpha\n---\n`Alpha` [Alpha](x.md) [[Alpha]] <span title="Alpha">Alpha</span> https://alpha.de/Alpha\n\n```\nAlpha\n```\nAlpha';
    const treffer = erkenner.erkennen(text);
    expect(treffer.map((t) => t.start)).toEqual([text.indexOf('>Alpha<') + 1, text.lastIndexOf('Alpha')]);
  });
});

describe('Wiki-Links in Tabellen', () => {
  it('in einer Tabellenzeile trennt \\| Ziel und Text, sonst ist es ein Zeichen des Ziels', () => {
    const text = '| a | b |\n|---|---|\n| [[Ziel\\|Text]] | [[Nur]] |\n\n[[A\\|B]] und [[C|D]]\n';
    expect(findeWikiLinks(text).map((f) => [f.ziel, f.text, f.inTabelle])).toEqual([
      ['Ziel', 'Text', true],
      ['Nur', 'Nur', true],
      ['A|B', 'A|B', false],
      ['C', 'D', false],
    ]);
    // Ohne `|` in der Trennzeile ist es eine Überschrift mit Unterstrich, keine Tabelle.
    expect(findeWikiLinks('a | [[X\\|Y]]\n---\n')[0].ziel).toBe('X|Y');
  });
});

describe('Begriffe im Arbeitsbereich', () => {
  const begriffe = `${KOPF}| Projekt Alpha | Projekte/Alpha | Alpha | Erstes |\n| Altname | -> Projekt Alpha | | |\n| Handbuch | https://beispiel.de | | |\n`;
  const dateien = {
    [BEGRIFFE_DATEI]: begriffe,
    'Projekte/Alpha.md': '# Ziele\n\nText.\n\n## Weiteres\n',
    'Projekte.md': '',
    'A.md': '---\ntitle: "[[Projekt Alpha]] im Vorspann"\n---\nSiehe [[Projekt Alpha]], [[Projekt Alpha|das Projekt]] und [[projekt alpha#Ziele]].\n\n`[[Projekt Alpha]]` bleibt.\r\nEnde ohne Umbruch',
    'B.md': 'Nur [[Projekt Alpha#Weiteres|hier]] und [[Alpha]] und [[Altname]].\n',
    'C.md': 'Ohne Link: Projekt Alpha ist gut. Alpha auch.\n',
  };

  it('liest die Datei beim Öffnen und löst auf', async () => {
    const { kern } = await kernMit(dateien);
    expect(kern.begriffe.liste().map((x) => x.name)).toEqual(['Projekt Alpha', 'Altname', 'Handbuch']);
    expect(kern.begriffe.aufloesen('Altname')).toMatchObject({ art: 'seite', pfad: 'Projekte/Alpha.md', ueber: { name: 'Altname', mappe: '' } });
    expect(kern.rueckverweise('Projekte/Alpha.md').map((t) => t.pfad)).toEqual(['A.md', 'B.md']);
    expect(kern.rueckverweise('Projekte/Alpha.md')[0].ausschnitt).toBe('Siehe Projekt Alpha, das Projekt und projekt alpha#Ziele.');
    expect(kern.abschnitte('Projekte/Alpha.md')).toEqual([
      { text: 'Ziele', anker: 'ziele', ebene: 1 },
      { text: 'Weiteres', anker: 'weiteres', ebene: 2 },
    ]);
    expect(kern.suchen('alph')[0].pfad).toBe('Projekte/Alpha.md');
  });

  it('Verwendungen, Folgen und Erwähnungen ohne Link', async () => {
    const { kern } = await kernMit(dateien);
    expect(kern.begriffe.verwendungen({ name: 'Projekt Alpha', mappe: '' }).map((f) => [f.pfad, f.anzahl])).toEqual([
      ['A.md', 3],
      ['B.md', 3],
    ]);
    expect(kern.begriffe.folgenUmbenennen({ name: 'Projekt Alpha', mappe: '' }, 'Vorhaben').map((f) => [f.pfad, f.anzahl])).toEqual([
      ['A.md', 3],
      ['B.md', 1],
    ]);
    expect(kern.begriffe.folgenEntfernen({ name: 'Altname', mappe: '' }).map((f) => f.pfad)).toEqual(['B.md']);
    const erwaehnt = kern.begriffe.erwaehnungenOhneLink('Projekte/Alpha.md');
    // In A.md steht der Titel nur in Links, Code und Vorspann.
    expect(erwaehnt.map((f) => [f.pfad, f.anzahl])).toEqual([['C.md', 2]]);
    expect(erwaehnt[0].ausschnitt).toBe('Ohne Link: Projekt Alpha ist gut.');
    expect(kern.begriffe.erkennen('Mit Alpha und Handbuch.')).toEqual([
      { start: 4, ende: 9, ziel: 'Projekt Alpha' },
      { start: 14, ende: 22, ziel: 'Handbuch' },
    ]);
  });

  it('Umbenennen ändert alle Seiten byte-genau: [[Alt]] -> [[Neu]], eigener Text bleibt', async () => {
    const { kern, fs, bus } = await kernMit(dateien);
    const gemeldet = vi.fn();
    bus.an('dateienGeschrieben', (d) => gemeldet(d.pfade));
    const r = await kern.begriffe.umbenennen({ name: 'Projekt Alpha', mappe: '' }, 'Vorhaben');
    expect(r.ok).toBe(true);
    expect(fs.lesen('A.md')).toBe(
      '---\ntitle: "[[Projekt Alpha]] im Vorspann"\n---\nSiehe [[Vorhaben]], [[Vorhaben|das Projekt]] und [[Vorhaben#Ziele|projekt alpha#Ziele]].\n\n`[[Projekt Alpha]]` bleibt.\r\nEnde ohne Umbruch',
    );
    // Variante und Weiterleitung lösen weiter über den Begriff auf und bleiben, wie sie sind.
    expect(fs.lesen('B.md')).toBe('Nur [[Vorhaben#Weiteres|hier]] und [[Alpha]] und [[Altname]].\n');
    expect(fs.lesen('C.md')).toBe(dateien['C.md']);
    expect(fs.lesen(BEGRIFFE_DATEI)).toBe(`${KOPF}| Vorhaben | Projekte/Alpha | Alpha | Erstes |\n| Altname | -> Vorhaben | | |\n| Handbuch | https://beispiel.de | | |\n`);
    expect(kern.begriffe.aufloesen('Altname')).toMatchObject({ art: 'seite', pfad: 'Projekte/Alpha.md' });
    expect(gemeldet.mock.calls.flat(2)).toEqual(expect.arrayContaining(['A.md', 'B.md', BEGRIFFE_DATEI]));
  });

  it('Umbenennen in einer Tabelle hält die Zellen ganz', async () => {
    const tabelle = '| Was | Wo |\n|---|---|\n| [[projekt alpha]] | [[Projekt Alpha\\|dort]] |\n';
    const { kern, fs } = await kernMit({ ...dateien, 'T.md': tabelle });
    expect(kern.begriffe.verwendungen({ name: 'Projekt Alpha', mappe: '' }).map((f) => f.pfad)).toContain('T.md');
    expect((await kern.begriffe.umbenennen({ name: 'Projekt Alpha', mappe: '' }, 'Vorhaben')).ok).toBe(true);
    expect(fs.lesen('T.md')).toBe('| Was | Wo |\n|---|---|\n| [[Vorhaben\\|projekt alpha]] | [[Vorhaben\\|dort]] |\n');
  });

  it('Umbenennen prüft Namen', async () => {
    const { kern } = await kernMit(dateien);
    const art = async (p: Promise<{ ok: boolean; fehler?: { art: string } }>) => {
      const r = await p;
      return r.ok ? 'ok' : r.fehler?.art;
    };
    expect(await art(kern.begriffe.umbenennen({ name: 'Gibt es nicht', mappe: '' }, 'X'))).toBe('nicht_gefunden');
    expect(await art(kern.begriffe.umbenennen({ name: 'Projekt Alpha', mappe: '' }, 'handbuch'))).toBe('existiert_schon');
    expect(await art(kern.begriffe.umbenennen({ name: 'Projekt Alpha', mappe: '' }, 'Mit [Klammer]'))).toBe('ungueltiger_name');
    expect(await art(kern.begriffe.anlegen(b('Neu', '')))).toBe('ungueltiger_name');
    expect(await art(kern.begriffe.anlegen(b('altname', 'x')))).toBe('existiert_schon');
    expect(await art(kern.begriffe.umlenken({ name: 'Projekt Alpha', mappe: '' }, '-> Altname'))).toBe('ungueltiger_name');
  });

  it('Anlegen, Umlenken, Zusammenlegen, Entfernen ändern nur die Begriffe-Datei', async () => {
    const { kern, fs } = await kernMit(dateien);
    const vorher = { a: fs.lesen('A.md'), b: fs.lesen('B.md') };
    expect((await kern.begriffe.anlegen(b('Anleitung', 'Start', ['Hilfe'], 'Für den Einstieg'))).ok).toBe(true);
    expect((await kern.begriffe.umlenken({ name: 'Anleitung', mappe: '' }, 'https://beispiel.de/start')).ok).toBe(true);
    expect(kern.begriffe.aufloesen('Hilfe')).toMatchObject({ art: 'extern', adresse: 'https://beispiel.de/start' });
    expect((await kern.begriffe.zusammenlegen({ name: 'Altname', mappe: '' }, { name: 'Projekt Alpha', mappe: '' })).ok).toBe(true);
    expect(kern.begriffe.liste().find((x) => x.name === 'Projekt Alpha')?.varianten).toEqual(['Alpha', 'Altname']);
    expect(kern.begriffe.aufloesen('Altname')).toMatchObject({ pfad: 'Projekte/Alpha.md', ueber: { name: 'Projekt Alpha', mappe: '' } });
    expect((await kern.begriffe.entfernen({ name: 'Handbuch', mappe: '' })).ok).toBe(true);
    expect(fs.lesen(BEGRIFFE_DATEI)).toBe(
      `${KOPF}| Projekt Alpha | Projekte/Alpha | Alpha, Altname | Erstes |\n| Anleitung | https://beispiel.de/start | Hilfe | Für den Einstieg |\n`,
    );
    expect({ a: fs.lesen('A.md'), b: fs.lesen('B.md') }).toEqual(vorher);
  });

  it('reagiert auf Änderungen der Datei von außen', async () => {
    const { kern, fs } = await kernMit(dateien);
    const geaendert = vi.fn();
    kern.begriffe.beiAenderung(geaendert);
    await fs.schreiben(BEGRIFFE_DATEI, `${KOPF}| Neu | Start | | |\n`);
    await kern.neuLaden();
    expect(kern.begriffe.liste().map((x) => x.name)).toEqual(['Neu']);
    expect(kern.begriffe.aufloesen('Altname').art).toBe('fehlt');
    expect(geaendert).toHaveBeenCalled();
  });

  it('prüft die Datei beim Öffnen einer Seite, weil die Ablage Änderungen in .klartext/ nicht meldet', async () => {
    const { kern, fs, bus, bereich } = await kernMit(dateien);
    await fs.schreiben(BEGRIFFE_DATEI, `${KOPF}| Neu | Start | | |\n`);
    await bus.senden('geoeffnet', { bereich, pfad: 'A.md' });
    await vi.waitFor(() => expect(kern.begriffe.liste().map((x) => x.name)).toEqual(['Neu']));
  });

  it('Seite hin und zurück umbenennen lässt keine überflüssige Weiterleitung zurück', async () => {
    const { kern, fs } = await kernMit({ 'Plan.md': '# Plan\n', 'A.md': 'Zum [[Plan]] und [[Vorhaben]].\n' });
    expect((await kern.umbenennen('Plan.md', 'Vorhaben')).ok).toBe(true);
    expect(kern.begriffe.liste().map((x) => [x.name, x.ziel])).toEqual([['Plan', 'Vorhaben']]);
    expect((await kern.umbenennen('Vorhaben.md', 'Plan')).ok).toBe(true);
    expect(kern.begriffe.liste().map((x) => [x.name, x.ziel])).toEqual([['Vorhaben', 'Plan']]);
    expect(kern.begriffe.aufloesen('Plan')).toMatchObject({ art: 'seite', pfad: 'Plan.md' });
    expect(kern.begriffe.aufloesen('Vorhaben')).toMatchObject({ art: 'seite', pfad: 'Plan.md' });
    expect(fs.lesen('A.md')).toBe('Zum [[Plan]] und [[Vorhaben]].\n');
  });

  it('Seite umbenennen legt eine Weiterleitung an; Links umschreiben ist danach ein eigener Schritt', async () => {
    const { kern, fs } = await kernMit({ 'Plan.md': '# Plan\n', 'A.md': 'Zum [[Plan]] und [[plan|Plan B]].\n', 'Ohne.md': '' });
    const folgen = kern.folgenUmbenennen('Plan.md', 'Vorhaben');
    expect(folgen.verweise).toEqual([{ pfad: 'A.md', anzahl: 2 }]);
    expect((await kern.umbenennen('Plan.md', 'Vorhaben')).ok).toBe(true);
    expect(fs.lesen('A.md')).toBe('Zum [[Plan]] und [[plan|Plan B]].\n');
    expect(kern.begriffe.aufloesen('Plan')).toMatchObject({ art: 'seite', pfad: 'Vorhaben.md' });
    // Ohne Links auf den alten Titel entsteht keine Weiterleitung.
    expect((await kern.umbenennen('Ohne.md', 'Mit Namen')).ok).toBe(true);
    expect(kern.begriffe.liste().map((x) => x.name)).toEqual(['Plan']);
    // Links umschreiben: der Begriff wird umbenannt und ist danach überflüssig.
    expect(kern.begriffe.folgenUmbenennen({ name: 'Plan', mappe: '' }, 'Vorhaben').map((f) => [f.pfad, f.anzahl])).toEqual([['A.md', 2]]);
    expect((await kern.begriffe.umbenennen({ name: 'Plan', mappe: '' }, 'Vorhaben')).ok).toBe(true);
    expect(fs.lesen('A.md')).toBe('Zum [[Vorhaben]] und [[Vorhaben|Plan B]].\n');
    expect(fs.lesen(BEGRIFFE_DATEI)).toBe(KOPF);
    expect(kern.begriffe.aufloesen('Vorhaben')).toMatchObject({ art: 'seite', pfad: 'Vorhaben.md' });
  });

  it('Verschieben ändert keine Seite mit Wiki-Links, Ziele in der Begriffe-Datei ziehen mit', async () => {
    const { kern, fs } = await kernMit(dateien);
    const vorher = { a: fs.lesen('A.md'), b: fs.lesen('B.md') };
    expect((await kern.verschieben('Projekte/Alpha.md', null)).ok).toBe(true);
    expect({ a: fs.lesen('A.md'), b: fs.lesen('B.md') }).toEqual(vorher);
    expect(fs.lesen(BEGRIFFE_DATEI)).toBe(begriffe.replace('| Projekte/Alpha |', '| Alpha |'));
    expect(kern.begriffe.aufloesen('Projekt Alpha')).toMatchObject({ art: 'seite', pfad: 'Alpha.md' });
    expect(kern.rueckverweise('Alpha.md').map((t) => t.pfad)).toEqual(['A.md', 'B.md']);
  });
});
