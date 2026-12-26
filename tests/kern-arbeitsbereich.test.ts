import { beforeEach, describe, expect, it } from 'vitest';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import type { Knoten } from '../src/kern/vertrag';
import type { Aenderung } from '../src/ablage/schnittstelle';
import { adressenAttrappe, attrappe } from './ablage-attrappe';
import { UMZUEGE_DATEI } from '../src/kern/umzuege';

/** Dateien ohne die gemerkten Umzüge, die jeder Umbau anhängt. */
const ohneUmzuege = (pfade: string[]): string[] => pfade.filter((p) => p !== UMZUEGE_DATEI);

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

const titel = (k: Knoten[]): unknown[] => k.map((x) => (x.kinder.length ? [x.titel, titel(x.kinder)] : x.titel));

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('Arbeitsbereich: Baum und Anlegen', () => {
  it('baut den Baum beim Öffnen', async () => {
    const { kern } = await kernMit({ 'Start.md': '# Start', 'Projekt.md': '', 'Projekt/Plan.md': '---\ntitle: Der Plan\n---\n' });
    expect(titel(kern.zustand.baum)).toEqual([['Projekt', ['Der Plan']], 'Start']);
    expect(kern.eltern('Projekt/Plan.md').map((k) => k.titel)).toEqual(['Projekt']);
    expect(kern.knoten('Projekt')?.id).toBe('Projekt.md');
  });

  it('legt Seiten mit eindeutigem Namen an, Unterseiten bekommen einen Ordner', async () => {
    const { kern, fs } = await kernMit({ 'Seite.md': '' });
    const a = await kern.seiteAnlegen(null, 'Seite');
    expect(a.ok && a.wert).toBe('Seite 2.md');
    const b = await kern.seiteAnlegen('Seite.md', 'Kind: 1/2');
    expect(b.ok && b.wert).toBe('Seite/Kind- 1-2.md');
    const c = await kern.seiteAnlegen(null);
    expect(c.ok && c.wert).toBe('Ohne Titel.md');
    expect(fs.pfade()).toEqual(['Ohne Titel.md', 'Seite 2.md', 'Seite.md', 'Seite/Kind- 1-2.md']);
    expect(titel(kern.zustand.baum)).toEqual(['Ohne Titel', ['Seite', ['Kind- 1-2']], 'Seite 2']);
  });

  it('ein Bild trägt die Zeit seiner jüngsten Datei', async () => {
    const { kern, fs, bereich } = await kernMit({ 'Malerei/See/malerei.json': '{}', 'Malerei/See/ebene.png': 'x', 'Malerei/Seerose.md': '' });
    const vorher = kern.geaendert('Malerei/See');
    expect(vorher).toBeTypeOf('number');
    fs.uhr.jetzt += 60_000;
    await bereich.schreibeText('Malerei/See/malerei.json', '{"a":1}');
    await kern.neuLaden();
    expect(kern.geaendert('Malerei/See')).toBeGreaterThan(vorher as number);
    expect(kern.geaendert('Malerei/Se')).toBeUndefined();
  });

  it('meidet Namen, die mit einem Ordner verschmelzen würden', async () => {
    const { kern } = await kernMit({ 'Archiv/x.md': '' });
    const r = await kern.seiteAnlegen(null, 'Archiv');
    expect(r.ok && r.wert).toBe('Archiv 2.md');
  });

  it('zeigt alle Dateien nach Einstellung', async () => {
    const { kern } = await kernMit({ 'a.md': '', 'b.pdf': '' });
    expect(titel(kern.zustand.baum)).toEqual(['a']);
    einstellungen.alleDateien = true;
    await kern.neuLaden();
    expect(titel(kern.zustand.baum)).toEqual(['a', 'b.pdf']);
  });
});

describe('Arbeitsbereich: Umbenennen mit Linkanpassung', () => {
  const dateien = {
    'Start.md': '# Start\n\nZum [Plan](Projekt/Plan.md#ziele) und [[Projekt]] und [extern](https://x.de).\n',
    'Projekt.md': '---\ntitle: Projekt\n---\n# Projekt\n\n[Plan](Projekt/Plan.md) ![Bild](assets/bild.png)\n',
    'Projekt/Plan.md': '[Zurück](../Projekt.md)\n',
    'assets/bild.png': 'PNG',
  };

  it('zeigt die Folgen vorher', async () => {
    const { kern } = await kernMit(dateien);
    const f = kern.folgenUmbenennen('Projekt.md', 'Vorhaben');
    expect(f.dateien).toEqual(['Projekt.md', 'Projekt']);
    expect(f.verweise).toEqual(
      expect.arrayContaining([
        { pfad: 'Start.md', anzahl: 2 },
        { pfad: 'Projekt.md', anzahl: 1 },
        { pfad: 'Projekt/Plan.md', anzahl: 1 },
      ]),
    );
  });

  it('benennt Datei und Unterordner um, passt Links mit Pfad an und legt für Wiki-Links eine Weiterleitung an', async () => {
    const { kern, fs, bus } = await kernMit(dateien);
    const umzuege: unknown[] = [];
    bus.an('verschoben', (d) => void umzuege.push(...d.umzuege));
    const r = await kern.umbenennen('Projekt.md', 'Vorhaben');
    expect(r.ok && r.wert).toBe('Vorhaben.md');
    expect(ohneUmzuege(fs.pfade())).toEqual(['.klartext/begriffe.md', 'Start.md', 'Vorhaben.md', 'Vorhaben/Plan.md', 'assets/bild.png']);
    // Der Wiki-Link bleibt wörtlich; er löst über die Weiterleitung "Projekt -> Vorhaben" auf.
    expect(fs.lesen('Start.md')).toBe('# Start\n\nZum [Plan](Vorhaben/Plan.md#ziele) und [[Projekt]] und [extern](https://x.de).\n');
    expect(fs.lesen('.klartext/begriffe.md')).toBe(
      '| Begriff | Ziel | Varianten | Beschreibung |\n|---|---|---|---|\n| Projekt | Vorhaben | | Früherer Titel, nach Umbenennen |\n',
    );
    expect(kern.begriffe.aufloesen('Projekt')).toEqual({ art: 'seite', pfad: 'Vorhaben.md', anker: undefined, ueber: { name: 'Projekt', mappe: '' } });
    expect(kern.rueckverweise('Vorhaben.md').map((t) => t.pfad)).toEqual(['Vorhaben/Plan.md', 'Start.md']);
    expect(fs.lesen('Vorhaben.md')).toBe('---\ntitle: Vorhaben\n---\n# Projekt\n\n[Plan](Vorhaben/Plan.md) ![Bild](assets/bild.png)\n');
    expect(fs.lesen('Vorhaben/Plan.md')).toBe('[Zurück](../Vorhaben.md)\n');
    expect(titel(kern.zustand.baum)).toEqual(['Start', ['Vorhaben', ['Plan']]]);
    // Die Seite hat eine eigene Datei mit eigenem Schritt: Mit dem Ordner allein zöge sie nicht um.
    expect(umzuege).toEqual([
      { alt: 'Projekt.md', neu: 'Vorhaben.md' },
      { alt: 'Projekt', neu: 'Vorhaben', seiteMitDatei: true },
    ]);
  });

  it('verweigert einen Namen, den es schon gibt', async () => {
    const { kern } = await kernMit(dateien);
    const r = await kern.umbenennen('Projekt.md', 'start');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('existiert_schon');
  });

  it('nimmt den Anhangordner je Seite mit', async () => {
    einstellungen.anhangOrdner = '{seite}.assets';
    const { kern, fs } = await kernMit({ 'Notiz.md': '![x](Notiz.assets/x.png)\n', 'Notiz.assets/x.png': 'x' });
    const r = await kern.umbenennen('Notiz.md', 'Idee');
    expect(r.ok).toBe(true);
    expect(ohneUmzuege(fs.pfade())).toEqual(['Idee.assets/x.png', 'Idee.md']);
    expect(fs.lesen('Idee.md')).toBe('![x](Idee.assets/x.png)\n');
  });
});

describe('Arbeitsbereich: Verschieben', () => {
  it('verschiebt samt Unterseiten, eigenen Anhängen und passt Links an', async () => {
    const { kern, fs } = await kernMit({
      'Start.md': '[A](A.md) [Gemeinsam](assets/geteilt.png)',
      'A.md': '![eigen](assets/eigen.png) ![geteilt](assets/geteilt.png) [Kind](A/Kind.md) [Start](Start.md)',
      'A/Kind.md': '[hoch](../A.md)',
      'assets/eigen.png': 'e',
      'assets/geteilt.png': 'g',
      'Ziel.md': '',
    });
    const folgen = kern.folgenVerschieben('A.md', 'Ziel.md');
    expect(folgen.dateien).toEqual(['A.md', 'A', 'assets/eigen.png']);
    const r = await kern.verschieben('A.md', 'Ziel.md');
    expect(r.ok && r.wert).toBe('Ziel/A.md');
    expect(ohneUmzuege(fs.pfade())).toEqual(['Start.md', 'Ziel.md', 'Ziel/A.md', 'Ziel/A/Kind.md', 'Ziel/assets/eigen.png', 'assets/geteilt.png']);
    expect(fs.lesen('Ziel/A.md')).toBe('![eigen](assets/eigen.png) ![geteilt](../assets/geteilt.png) [Kind](A/Kind.md) [Start](../Start.md)');
    expect(fs.lesen('Start.md')).toBe('[A](Ziel/A.md) [Gemeinsam](assets/geteilt.png)');
    expect(fs.lesen('Ziel/A/Kind.md')).toBe('[hoch](../A.md)');
    expect(titel(kern.zustand.baum)).toEqual(['Start', ['Ziel', [['A', ['Kind']]]]]);
  });

  it('verweigert das Verschieben in die eigenen Unterseiten', async () => {
    const { kern } = await kernMit({ 'A.md': '', 'A/B.md': '' });
    const r = await kern.verschieben('A.md', 'A/B.md');
    expect(r.ok ? 'ok' : r.fehler.art).toBe('ungueltiger_name');
  });

  it('ordnet per Index um und speichert .klartext/reihenfolge.json', async () => {
    const { kern, fs } = await kernMit({ 'a.md': '', 'b.md': '', 'c.md': '' });
    const r = await kern.verschieben('c.md', null, 0);
    expect(r.ok).toBe(true);
    expect(titel(kern.zustand.baum)).toEqual(['c', 'a', 'b']);
    expect(JSON.parse(fs.lesen('.klartext/reihenfolge.json') ?? '{}')).toEqual({ '': ['c.md', 'a.md', 'b.md'] });
    await kern.umbenennen('c.md', 'z');
    expect(titel(kern.zustand.baum)).toEqual(['z', 'a', 'b']);
  });

  it('Namensgleichheit am Ziel bekommt eine Nummer', async () => {
    const { kern, fs } = await kernMit({ 'O/x.md': '1', 'x.md': '2' });
    const r = await kern.verschieben('O/x.md', null);
    expect(r.ok && r.wert).toBe('x 2.md');
    expect(ohneUmzuege(fs.pfade())).toEqual(['O/', 'x 2.md', 'x.md']);
  });
});

describe('Arbeitsbereich: Duplizieren und Papierkorb', () => {
  it('dupliziert eine Seite samt Unterseiten mit angepassten Links', async () => {
    const { kern, fs } = await kernMit({ 'A.md': '---\ntitle: Alpha\n---\n[Kind](A/K.md)', 'A/K.md': '[hoch](../A.md)' });
    const r = await kern.duplizieren('A.md');
    expect(r.ok && r.wert).toBe('A Kopie.md');
    expect(fs.lesen('A Kopie.md')).toBe('---\ntitle: Alpha Kopie\n---\n[Kind](A%20Kopie/K.md)');
    expect(fs.lesen('A Kopie/K.md')).toBe('[hoch](../A%20Kopie.md)');
    expect(fs.lesen('A.md')).toBe('---\ntitle: Alpha\n---\n[Kind](A/K.md)');
  });

  it('zeigt ins Leere zeigende Links und legt Seite samt Unterseiten in den Papierkorb', async () => {
    const { kern, fs } = await kernMit({ 'Start.md': '[A](A.md) [K](A/K.md)', 'A.md': '', 'A/K.md': '' });
    kern.favorit('A.md', true);
    const f = kern.folgenPapierkorb('A.md');
    expect(f).toEqual({ dateien: ['A.md', 'A'], verweise: [{ pfad: 'Start.md', anzahl: 2 }] });
    const r = await kern.inPapierkorb('A.md');
    expect(r.ok).toBe(true);
    expect(fs.pfade().filter((p) => !p.startsWith('.klartext'))).toEqual(['Start.md']);
    expect(fs.pfade().filter((p) => p.startsWith('.klartext/papierkorb/'))).toHaveLength(2);
    expect(titel(kern.zustand.baum)).toEqual(['Start']);
    expect(kern.zustand.favoriten).toEqual([]);
  });
});

describe('Arbeitsbereich: Suche, Favoriten, außen', () => {
  it('sucht, findet Rückverweise und Schlagwörter', async () => {
    const { kern } = await kernMit({ 'a.md': '---\ntags: [x]\n---\n# Über\nWörter mit Bären', 'b.md': '[a](a.md)' });
    expect(kern.suchen('baer')[0]).toMatchObject({ pfad: 'a.md', anker: 'über' });
    expect(kern.seitenNachTitel('a')[0].pfad).toBe('a.md');
    expect(kern.rueckverweise('a.md').map((t) => t.pfad)).toEqual(['b.md']);
    expect(kern.schlagwoerter()).toEqual([{ name: 'x', anzahl: 1 }]);
  });

  it('speichert Favoriten je Bereich in localStorage', async () => {
    const { kern, bereich } = await kernMit({ 'a.md': '' });
    kern.favorit('a.md', true);
    expect(JSON.parse(localStorage.getItem(`klartext.favoriten.${bereich.id}`) ?? '[]')).toEqual(['a.md']);
    kern.schliessen();
    await kern.oeffnen(bereich);
    expect(kern.zustand.favoriten).toEqual(['a.md']);
  });

  it('was die Ablage während eines eigenen Umbaus von außen meldet, kommt erst nach dessen Ereignis', async () => {
    const fs = await attrappe({ 'A.md': '# A', 'B.md': 'Siehe [A](A.md)' }).bereit();
    const bereich = new OrdnerArbeitsbereich({
      id: 'b-umbau',
      name: 'Test',
      art: 'browser-speicher',
      wurzel: fs.wurzel,
      faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null,
      uhr: () => fs.uhr.jetzt,
      adressen: adressenAttrappe(),
    });
    let melden: (a: Aenderung[]) => void = () => undefined;
    bereich.ueberwachen = (rueckruf) => {
      melden = rueckruf;
      return () => undefined;
    };
    const bus = new EreignisBus<KernEreignisse>();
    const kern = new ArbeitsbereichKern(bus);
    await kern.oeffnen(bereich);
    const folge: string[] = [];
    bus.an('verschoben', () => void folge.push('verschoben'));
    bus.an('aussenGeaendert', (d) => void folge.push(`aussen ${d.aenderungen.map((a) => a.art).join(' ')}`));
    // Wie die Ablage "zentral" nach einem gesendeten Umbau: Sie meldet `unklar`, noch bevor der Kern fertig ist.
    const verschieben = bereich.verschieben.bind(bereich);
    let aussen: Promise<void> = Promise.resolve();
    bereich.verschieben = async (pfad: string, ziel: string) => {
      const r = await verschieben(pfad, ziel);
      melden([{ art: 'unklar', pfad: '' }]);
      aussen = kern.aussenVerarbeiten();
      return r;
    };
    const r = await kern.umbenennen('A.md', 'Omega');
    await aussen;
    expect(r.ok).toBe(true);
    expect(folge).toEqual(['verschoben', 'aussen unklar']);
  });

  it('zieht Baum und Suche bei Änderungen von außen nach', async () => {
    const { kern, fs, bereich, bus } = await kernMit({ 'a.md': '# Alt' });
    const gemeldet: unknown[] = [];
    bus.an('aussenGeaendert', (d) => void gemeldet.push(...d.aenderungen));
    await bereich.jetztAbgleichen();
    await fs.schreiben('neu.md', '---\ntitle: Von außen\n---\nZebra');
    await bereich.jetztAbgleichen();
    await (kern as ArbeitsbereichKern).aussenVerarbeiten();
    expect(titel(kern.zustand.baum)).toEqual(['a', 'Von außen']);
    expect(kern.suchen('Zebra')[0].pfad).toBe('neu.md');
    expect(gemeldet).toEqual([{ art: 'neu', pfad: 'neu.md' }]);
  });
});

describe('Arbeitsbereich: leere Unterseiten-Ordner', () => {
  it('verschwindet nach dem Verschieben der letzten Unterseite (in den Papierkorb)', async () => {
    const { kern, fs } = await kernMit({ 'A.md': '', 'A/K.md': 'K', 'B.md': '' });
    const r = await kern.verschieben('A/K.md', null);
    expect(r.ok && r.wert).toBe('K.md');
    expect(fs.pfade().filter((p) => !p.startsWith('.klartext'))).toEqual(['A.md', 'B.md', 'K.md']);
    expect(fs.pfade().some((p) => p.startsWith('.klartext/papierkorb/') && p.endsWith('/A/'))).toBe(true);
    expect(kern.knoten('A.md')?.ordner).toBeUndefined();
  });

  it('verschwindet nach dem Papierkorb der letzten Unterseite, bleibt aber mit weiterem Inhalt', async () => {
    const { kern, fs } = await kernMit({ 'A.md': '', 'A/K.md': '', 'B.md': '', 'B/K.md': '', 'B/notiz.pdf': '' });
    expect((await kern.inPapierkorb('A/K.md')).ok).toBe(true);
    expect((await kern.inPapierkorb('B/K.md')).ok).toBe(true);
    expect(fs.pfade().filter((p) => !p.startsWith('.klartext'))).toEqual(['A.md', 'B.md', 'B/notiz.pdf']);
  });

  it('der Ordner einer Seite ohne eigene Datei bleibt (er ist die Seite)', async () => {
    const { kern, fs } = await kernMit({ 'O/x.md': '' });
    await kern.verschieben('O/x.md', null);
    expect(ohneUmzuege(fs.pfade())).toEqual(['O/', 'x.md']);
  });
});
