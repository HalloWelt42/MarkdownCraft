/**
 * Begriffe je Mappe: Spalte Mappe in der Datei, Suche von der Seite des Links nach außen, Pflege über Name
 * und Mappe, Wechsel beim Verschieben mit "Ziel festhalten" und Mappen, die mit ihrem Ordner umziehen.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { BEGRIFFE_DATEI, BegriffeDatei } from '../src/kern/begriffe/tabelle';
import { Aufloeser, mappenKette, mappenKetteAb } from '../src/kern/begriffe/aufloesung';
import type { Begriff } from '../src/kern/vertrag';
import { adressenAttrappe, attrappe } from './ablage-attrappe';

const b = (name: string, ziel: string, mappe = '', varianten: string[] = [], beschreibung = ''): Begriff => ({ name, ziel, varianten, beschreibung, mappe });

const DATEI = `| Begriff | Ziel | Varianten | Beschreibung | Mappe |
|---|---|---|---|---|
| Runde | Grundregeln#Runde | | Ein Durchgang | |
| Materie | Astrax/Wirtschaft#Materie | Materien | Rohstoff für Schiffe | Astrax |
| Materie | Nebelreich/Rohstoffe#Materie | | Gesammelter Nebelstaub | Nebelreich |
| Kapazität | Astrax/Flotten#Kapazität | | Ladeplätze | Astrax |
| Kapazität | Nebelreich/Rohstoffe#Lager | | Was ein Lager fasst | Nebelreich |
`;

const SEITEN = {
  [BEGRIFFE_DATEI]: DATEI,
  'Grundregeln.md': '# Runde\n',
  'Astrax.md': '',
  'Astrax/Wirtschaft.md': '# Materie\n\nJede Flotte braucht [[Materie]].\n',
  'Astrax/Flotten.md': '# Kapazität\n',
  'Astrax/Handelsrouten.md': 'Routen bringen [[Materie]], jede hat eine [[Kapazität]], überzählige [[Materien|Materie]] bleibt. Eine [[Runde]].\n',
  'Nebelreich.md': '',
  'Nebelreich/Rohstoffe.md': '# Materie\n\n# Lager\n\nNebel sammelt [[Materie]].\n',
  'Oben.md': 'Ganz oben: [[Materie]] und [[Runde]].\n',
};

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
  return { fs, kern, bus };
}

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('Begriffe-Datei mit Mappe', () => {
  it('liest die Spalte Mappe, derselbe Name in zwei Mappen bleibt getrennt', () => {
    const liste = BegriffeDatei.lesen(DATEI).liste();
    expect(liste.map((x) => [x.name, x.mappe])).toEqual([
      ['Runde', ''], ['Materie', 'Astrax'], ['Materie', 'Nebelreich'], ['Kapazität', 'Astrax'], ['Kapazität', 'Nebelreich'],
    ]);
  });

  it('die Spalte entsteht erst mit dem ersten Begriff für eine Mappe, die Zeilen davor bleiben byte-genau', () => {
    const alt = '| Begriff | Ziel | Varianten | Beschreibung |\n|---|---|---|---|\n| Runde | Grundregeln | | |\n';
    const d = BegriffeDatei.lesen(alt);
    d.anlegen(b('Plan', 'Ziel'));
    expect(d.text()).not.toContain('Mappe');
    d.anlegen(b('Materie', 'Astrax/Wirtschaft', 'Astrax'));
    const zeilen = d.text().split('\n');
    expect(zeilen[0]).toBe('| Begriff | Ziel | Varianten | Beschreibung | Mappe |');
    expect(zeilen[2]).toBe('| Runde | Grundregeln | | |');
    expect(BegriffeDatei.lesen(d.text()).liste().map((x) => [x.name, x.mappe])).toEqual([['Runde', ''], ['Plan', ''], ['Materie', 'Astrax']]);
  });

  it('ändert und entfernt über Name und Mappe, der Namensvetter bleibt', () => {
    const d = BegriffeDatei.lesen(DATEI);
    expect(d.ersetzen({ name: 'materie', mappe: 'nebelreich' }, b('Materie', 'Nebelreich/Rohstoffe', 'Nebelreich'))).toBe(true);
    expect(d.entfernen({ name: 'Materie', mappe: 'Astrax' })).toBe(true);
    expect(d.liste().filter((x) => x.name === 'Materie').map((x) => [x.ziel, x.mappe])).toEqual([['Nebelreich/Rohstoffe', 'Nebelreich']]);
  });
});

describe('Suche von der Seite nach außen', () => {
  it('Kette der Mappen einer Seite', () => {
    expect(mappenKette('Astrax/Flotten/Schiffe.md')).toEqual(['Astrax/Flotten/Schiffe', 'Astrax/Flotten', 'Astrax', '']);
    expect(mappenKette('Oben.md')).toEqual(['Oben', '']);
    expect(mappenKette(undefined)).toEqual(['']);
    expect(mappenKetteAb('Astrax/Flotten')).toEqual(['Astrax/Flotten', 'Astrax', '']);
  });

  const a = new Aufloeser({
    begriffe: [
      b('Materie', 'Bereich/Materie'),
      b('Materie', 'Astrax/Wirtschaft#Materie', 'Astrax', ['Stoff']),
      b('Materie', 'Nebelreich/Rohstoffe#Materie', 'Nebelreich'),
      b('Materie', 'Astrax/Flotten/Ladung', 'Astrax/Flotten'),
      b('Stoff', 'Bereich/Stoff'),
      b('Rohstoff', '-> Materie', 'Nebelreich'),
      b('Grundstoff', '-> Materie'),
    ],
    seiten: ['Bereich/Materie.md', 'Astrax/Wirtschaft.md', 'Nebelreich/Rohstoffe.md', 'Astrax/Flotten/Ladung.md', 'Bereich/Stoff.md'].map((pfad) => ({ pfad, titel: pfad.slice(pfad.lastIndexOf('/') + 1, -3) })),
    eintraege: [],
  });
  const ziel = (roh: string, von?: string) => {
    const z = a.aufloesen(roh, mappenKette(von)).ziel;
    return z.art === 'seite' ? `${z.pfad}#${z.anker ?? ''}` : z.art;
  };

  it('innerste Mappe zuerst, dann nach außen, zuletzt der ganze Bereich', () => {
    expect(ziel('Materie', 'Astrax/Handelsrouten.md')).toBe('Astrax/Wirtschaft.md#Materie');
    expect(ziel('Materie', 'Astrax/Flotten/Schiffe.md')).toBe('Astrax/Flotten/Ladung.md#');
    expect(ziel('Materie', 'Nebelreich/Karte.md')).toBe('Nebelreich/Rohstoffe.md#Materie');
    expect(ziel('Materie', 'Oben.md')).toBe('Bereich/Materie.md#');
    expect(ziel('Materie')).toBe('Bereich/Materie.md#');
  });

  it('Varianten zählen auf jeder Stufe: die Variante der Mappe vor dem Namen im Bereich', () => {
    expect(ziel('Stoff', 'Astrax/Handelsrouten.md')).toBe('Astrax/Wirtschaft.md#Materie');
    expect(ziel('Stoff', 'Nebelreich/Karte.md')).toBe('Bereich/Stoff.md#');
  });

  it('eine Weiterleitung sucht von der Mappe ihres Begriffs aus', () => {
    expect(ziel('Rohstoff', 'Nebelreich/Karte.md')).toBe('Nebelreich/Rohstoffe.md#Materie');
    // Im Bereich angelegt: Sie findet den Bereich, auch wenn der Link in Astrax steht.
    expect(ziel('Grundstoff', 'Astrax/Handelsrouten.md')).toBe('Bereich/Materie.md#');
    // Ein Begriff aus Nebelreich gilt in Astrax nicht.
    expect(ziel('Rohstoff', 'Astrax/Handelsrouten.md')).toBe('fehlt');
  });

  it('nennt den Begriff samt Mappe, über den der Link ging', () => {
    const z = a.aufloesen('Materie', mappenKette('Astrax/Handelsrouten.md')).ziel;
    expect(z.art !== 'fehlt' && z.ueber).toEqual({ name: 'Materie', mappe: 'Astrax' });
  });
});

describe('Begriffe je Mappe im Arbeitsbereich', () => {
  it('löst je Seite auf, Rückverweise und Verwendungen trennen die Mappen', async () => {
    const { kern } = await kernMit(SEITEN);
    expect(kern.begriffe.aufloesen('Materie', 'Astrax/Handelsrouten.md')).toMatchObject({ pfad: 'Astrax/Wirtschaft.md', anker: 'Materie' });
    expect(kern.begriffe.aufloesen('Materie', 'Nebelreich/Rohstoffe.md')).toMatchObject({ pfad: 'Nebelreich/Rohstoffe.md', anker: 'Materie' });
    expect(kern.begriffe.aufloesen('Materie', 'Oben.md')).toMatchObject({ art: 'fehlt' });
    expect(kern.rueckverweise('Nebelreich/Rohstoffe.md').map((t) => t.pfad)).toEqual([]);
    expect(kern.rueckverweise('Astrax/Wirtschaft.md').map((t) => t.pfad)).toEqual(['Astrax/Handelsrouten.md']);
    expect(kern.begriffe.verwendungen({ name: 'Materie', mappe: 'Astrax' }).map((f) => [f.pfad, f.anzahl])).toEqual([
      ['Astrax/Handelsrouten.md', 2],
      ['Astrax/Wirtschaft.md', 1],
    ]);
    expect(kern.begriffe.verwendungen({ name: 'Materie', mappe: 'Nebelreich' }).map((f) => f.pfad)).toEqual(['Nebelreich/Rohstoffe.md']);
    expect(kern.begriffe.mappen()).toEqual(['Astrax', 'Nebelreich']);
    expect(kern.begriffe.mappeVon('Astrax/Wirtschaft.md')).toBe('Astrax');
    expect(kern.begriffe.mappeVon('Oben.md')).toBe('');
    expect(kern.begriffe.erkennen('Materie und Kapazität', 'Astrax/Flotten.md').map((t) => t.ziel)).toEqual(['Materie', 'Kapazität']);
  });

  it('Anlegen: derselbe Name in einer anderen Mappe geht, in derselben nicht', async () => {
    const { kern, fs } = await kernMit(SEITEN);
    expect((await kern.begriffe.anlegen(b('Runde', 'Astrax/Wirtschaft', 'Astrax'))).ok).toBe(true);
    const r = await kern.begriffe.anlegen(b('runde', 'Grundregeln', ''));
    expect(r.ok ? 'ok' : r.fehler.art).toBe('existiert_schon');
    expect(fs.lesen(BEGRIFFE_DATEI)).toContain('| Runde | Astrax/Wirtschaft | | | Astrax |');
  });

  it('Umbenennen ändert nur Links, die diesen Begriff finden', async () => {
    const { kern, fs } = await kernMit(SEITEN);
    expect(kern.begriffe.folgenUmbenennen({ name: 'Materie', mappe: 'Astrax' }, 'Erz').map((f) => f.pfad)).toEqual(['Astrax/Handelsrouten.md', 'Astrax/Wirtschaft.md']);
    expect((await kern.begriffe.umbenennen({ name: 'Materie', mappe: 'Astrax' }, 'Erz')).ok).toBe(true);
    expect(fs.lesen('Astrax/Wirtschaft.md')).toContain('[[Erz]]');
    expect(fs.lesen('Nebelreich/Rohstoffe.md')).toContain('[[Materie]]');
    expect(kern.begriffe.liste().filter((x) => x.name === 'Materie').map((x) => x.mappe)).toEqual(['Nebelreich']);
  });

  it('Andere Mappe: Vorschau der Links, die danach anders auflösen, dann umgestellt', async () => {
    const { kern, fs } = await kernMit(SEITEN);
    const k = { name: 'Kapazität', mappe: 'Astrax' };
    expect(kern.begriffe.folgenMappeAendern(k, '').map((f) => f.pfad)).toEqual([]);
    // Nach Nebelreich: Astrax findet keine Materie mehr, Nebelreich hätte zwei. Die Vorschau nennt alle, Ändern geht nicht.
    expect(kern.begriffe.folgenMappeAendern({ name: 'Materie', mappe: 'Astrax' }, 'Nebelreich').map((f) => f.pfad)).toEqual([
      'Astrax/Handelsrouten.md', 'Nebelreich/Rohstoffe.md', 'Astrax/Wirtschaft.md',
    ]);
    const r = await kern.begriffe.mappeAendern({ name: 'Materie', mappe: 'Astrax' }, 'Nebelreich');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('existiert_schon');
    expect(kern.begriffe.folgenMappeAendern({ name: 'Runde', mappe: '' }, 'Astrax').map((f) => f.pfad)).toEqual(['Oben.md']);
    expect((await kern.begriffe.mappeAendern({ name: 'Runde', mappe: '' }, 'Astrax')).ok).toBe(true);
    expect(fs.lesen(BEGRIFFE_DATEI)).toContain('| Runde | Grundregeln#Runde | | Ein Durchgang | Astrax |');
  });

  it('Zusammenlegen nur mit einem Begriff, der von der eigenen Mappe aus gilt', async () => {
    const { kern } = await kernMit(SEITEN);
    const r = await kern.begriffe.zusammenlegen({ name: 'Kapazität', mappe: 'Astrax' }, { name: 'Materie', mappe: 'Nebelreich' });
    expect(r.ok ? 'ok' : r.fehler.art).toBe('ungueltiger_name');
    expect((await kern.begriffe.zusammenlegen({ name: 'Kapazität', mappe: 'Astrax' }, { name: 'Runde', mappe: '' })).ok).toBe(true);
  });

  it('Verschieben: Links, die andere Begriffe finden, folgen der neuen Mappe oder halten ihr Ziel fest', async () => {
    const { kern, fs } = await kernMit(SEITEN);
    const wechsel = kern.begriffWechselVerschieben('Astrax/Handelsrouten.md', 'Nebelreich.md');
    expect(wechsel.map((w) => [w.ziel, w.anzahl, w.vorher.art === 'seite' && w.vorher.pfad, w.nachher.art === 'seite' && w.nachher.pfad])).toEqual([
      ['Materie', 1, 'Astrax/Wirtschaft.md', 'Nebelreich/Rohstoffe.md'],
      ['Kapazität', 1, 'Astrax/Flotten.md', 'Nebelreich/Rohstoffe.md'],
      ['Materien', 1, 'Astrax/Wirtschaft.md', false],
    ]);
    const r = await kern.verschieben('Astrax/Handelsrouten.md', 'Nebelreich.md', undefined, wechsel);
    expect(r.ok && r.wert).toBe('Nebelreich/Handelsrouten.md');
    expect(fs.lesen('Nebelreich/Handelsrouten.md')).toBe(
      'Routen bringen [[Astrax/Wirtschaft#Materie|Materie]], jede hat eine [[Astrax/Flotten#Kapazität|Kapazität]], überzählige [[Astrax/Wirtschaft#Materie|Materie]] bleibt. Eine [[Runde]].\n',
    );
    // Ohne Begriffswechsel (Runde gilt überall) fragt nichts.
    expect(kern.begriffWechselVerschieben('Oben.md', 'Astrax.md').map((w) => w.ziel)).toEqual(['Materie']);
    expect(kern.begriffWechselVerschieben('Grundregeln.md', 'Astrax.md')).toEqual([]);
  });

  it('meldet festgehaltene Seiten erst nach dem Umzug, damit eine offene Seite unter dem neuen Pfad nachlädt', async () => {
    const { kern, bus } = await kernMit(SEITEN);
    const folge: string[] = [];
    bus.an('verschoben', () => void folge.push('verschoben'));
    bus.an('dateienGeschrieben', (d) => void folge.push(`geschrieben ${d.pfade.join(',')}`));
    const wechsel = kern.begriffWechselVerschieben('Astrax/Handelsrouten.md', 'Nebelreich.md');
    await kern.verschieben('Astrax/Handelsrouten.md', 'Nebelreich.md', undefined, wechsel);
    expect(folge).toEqual(['verschoben', 'geschrieben Nebelreich/Handelsrouten.md']);
    expect(kern.begriffe.aufloesen('Astrax/Wirtschaft#Materie', 'Nebelreich/Handelsrouten.md')).toMatchObject({ pfad: 'Astrax/Wirtschaft.md' });
  });

  it('eine umbenannte Mappe nimmt ihre Begriffe mit', async () => {
    const { kern, fs } = await kernMit(SEITEN);
    expect((await kern.umbenennen('Astrax.md', 'Sternenreich')).ok).toBe(true);
    expect(kern.begriffe.liste().filter((x) => x.name === 'Materie').map((x) => [x.mappe, x.ziel])).toEqual([
      ['Sternenreich', 'Sternenreich/Wirtschaft#Materie'],
      ['Nebelreich', 'Nebelreich/Rohstoffe#Materie'],
    ]);
    expect(kern.begriffe.aufloesen('Materie', 'Sternenreich/Handelsrouten.md')).toMatchObject({ pfad: 'Sternenreich/Wirtschaft.md' });
    expect(fs.lesen(BEGRIFFE_DATEI)).toContain('| Materie | Sternenreich/Wirtschaft#Materie | Materien | Rohstoff für Schiffe | Sternenreich |');
  });
});
