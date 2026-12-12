/**
 * Die Kommentare einer Seite liegen in ihrem Spiegel unter `.klartext/kommentare/` und ziehen mit ihr
 * um. Das hält die Ablage nach, im selben Zug wie den Umbau (`ablage/begleitdateien.ts`); hier für Ordner im Browser,
 * über den Kern wie in der Oberfläche und an der Ablage selbst. Die Ablage "zentral" prüfen `zentral-begleitdateien.test.ts`
 * und `dienst/tests/test_begleitdateien.py`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('svelte', () => import('../node_modules/svelte/src/index-client.js' + ''));
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { begleitPfad, spiegelUmzuege, seiteImSpiegel } from '../src/ablage/begleitdateien';
import { ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { DokumentKern } from '../src/kern/dokument.svelte';
import { zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { neuerVorgang } from '../src/kern/vorgang';
import { adressenAttrappe, attrappe, type AttrappenOptionen } from './ablage-attrappe';

const kommentare = (text: string) => `{"fassung": 1\n,"k-1": {"anker": {"zitat": "x", "vorher": "", "nachher": "", "stelle": 0}, "autor": "A", "erstellt": "t", "text": "${text}"}\n}\n`;
const datei = (seite: string) => begleitPfad('kommentare', seite);

async function kernMit(dateien: Record<string, string>, o: AttrappenOptionen = {}) {
  const fs = await attrappe(dateien, o).bereit();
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
  return { fs, kern, bereich, bus };
}

const imPapierkorb = (pfade: string[]) => pfade.filter((p) => p.startsWith('.klartext/papierkorb/'));
const imSpiegel = (pfade: string[]) => pfade.filter((p) => p.startsWith('.klartext/kommentare/'));

beforeEach(() => {
  zuruecksetzen();
  localStorage.clear();
});

describe('Regeln des Spiegels', () => {
  it('Datei und Ordner ziehen mit, die Seite ohne Text eines Ordners nur auf Wunsch, nichts unter .klartext', () => {
    expect(spiegelUmzuege('A.md', 'B.md')).toEqual([
      { alt: datei('A.md'), neu: datei('B.md') },
      { alt: '.klartext/kommentare/A.md', neu: '.klartext/kommentare/B.md' },
    ]);
    expect(spiegelUmzuege('Ordner', 'Neu', true)[2]).toEqual({ alt: datei('Ordner.md'), neu: datei('Neu.md') });
    expect(spiegelUmzuege('.klartext/begriffe.md', 'x.md')).toEqual([]);
  });

  it('ein Pfad im Spiegel gehört zu seiner Seite und lässt sich auf eine andere abbilden', () => {
    const d = seiteImSpiegel(datei('Ordner/Kind.md'));
    expect(d && { seite: d.seite, datei: d.datei, zurueck: d.zurueck('Neu/Kind.md') }).toEqual({ seite: 'Ordner/Kind.md', datei: true, zurueck: datei('Neu/Kind.md') });
    const o = seiteImSpiegel('.klartext/kommentare/Ordner');
    expect(o && { seite: o.seite, datei: o.datei }).toEqual({ seite: 'Ordner', datei: false });
    expect(seiteImSpiegel('.klartext/begriffe.md')).toBeNull();
    expect(seiteImSpiegel('A.md')).toBeNull();
  });
});

describe('Kommentare ziehen mit der Seite (Ordner im Browser)', () => {
  it('nimmt die Kommentare beim Umbenennen mit, samt Unterseiten; am alten Ort bleibt nichts', async () => {
    const { kern, fs } = await kernMit({
      'A.md': 'x',
      'A/K.md': 'x',
      [datei('A.md')]: kommentare('eins'),
      [datei('A/K.md')]: kommentare('kind'),
    });
    const r = await kern.umbenennen('A.md', 'B');
    expect(r.ok && r.wert).toBe('B.md');
    expect(fs.lesen(datei('B.md'))).toBe(kommentare('eins'));
    expect(fs.lesen(datei('B/K.md'))).toBe(kommentare('kind'));
    expect(imSpiegel(fs.pfade()).sort()).toEqual([datei('B.md'), datei('B/K.md')]);
  });

  it('nimmt die Kommentare beim Verschieben mit', async () => {
    const { kern, fs } = await kernMit({ 'A.md': 'x', 'Ziel.md': '', [datei('A.md')]: kommentare('eins') });
    const r = await kern.verschieben('A.md', 'Ziel.md');
    expect(r.ok && r.wert).toBe('Ziel/A.md');
    expect(fs.lesen(datei('Ziel/A.md'))).toBe(kommentare('eins'));
    expect(fs.lesen(datei('A.md'))).toBeUndefined();
  });

  it('legt alte Kommentare am Ziel beiseite, bevor die umziehenden kommen', async () => {
    const { kern, fs } = await kernMit({ 'A.md': 'x', [datei('A.md')]: kommentare('neu'), [datei('B.md')]: kommentare('alt') });
    expect((await kern.umbenennen('A.md', 'B')).ok).toBe(true);
    expect(fs.lesen(datei('B.md'))).toBe(kommentare('neu'));
    const beiseite = imPapierkorb(fs.pfade());
    expect(beiseite).toHaveLength(1);
    expect(beiseite[0]).toMatch(/^\.klartext\/papierkorb\/[^/]+\/\.klartext\/kommentare\/B\.md\.json$/);
    expect(fs.lesen(beiseite[0])).toBe(kommentare('alt'));
  });

  it('eine Seite ohne eigene Kommentare übernimmt am Ziel keine fremden', async () => {
    const { kern, fs } = await kernMit({ 'A.md': 'x', [datei('B.md')]: kommentare('alt') });
    expect((await kern.umbenennen('A.md', 'B')).ok).toBe(true);
    expect(fs.lesen(datei('B.md'))).toBeUndefined();
    expect(imPapierkorb(fs.pfade()).map((p) => fs.lesen(p))).toEqual([kommentare('alt')]);
  });

  it('Ordner umbenennen nimmt alle Kommentare darin mit, auch von Seiten ohne lesbaren Text (Fall 5)', async () => {
    const { kern, fs } = await kernMit({
      'Projekte/Plan.md': 'x',
      'Projekte/Liste.txt': 'eins',
      'Projekte/Skizze.pdf': '%PDF',
      [datei('Projekte/Plan.md')]: kommentare('plan'),
      [datei('Projekte/Liste.txt')]: kommentare('liste'),
      [datei('Projekte/Skizze.pdf')]: kommentare('pdf'),
    });
    expect((await kern.umbenennen('Projekte', 'Archiv')).ok).toBe(true);
    expect(fs.lesen(datei('Archiv/Plan.md'))).toBe(kommentare('plan'));
    expect(fs.lesen(datei('Archiv/Liste.txt'))).toBe(kommentare('liste'));
    expect(fs.lesen(datei('Archiv/Skizze.pdf'))).toBe(kommentare('pdf'));
    expect(imSpiegel(fs.pfade()).filter((p) => p.includes('Projekte'))).toEqual([]);
  });

  it('die Seite ohne Text eines Ordners nimmt ihre Kommentare mit dem Ordner mit', async () => {
    const { kern, fs } = await kernMit({ 'Ordner/Kind.md': 'x', [datei('Ordner.md')]: kommentare('ordnerseite') });
    expect((await kern.umbenennen('Ordner', 'Neu')).ok).toBe(true);
    expect(fs.lesen(datei('Neu.md'))).toBe(kommentare('ordnerseite'));
    expect(fs.lesen(datei('Ordner.md'))).toBeUndefined();
  });

  it('eine Seite im Papierkorb findet ihre Kommentare auch nach dem Umbenennen ihres Ordners (Fall 7)', async () => {
    const { kern, fs } = await kernMit({ 'Projekte/Alt.md': 'x', 'Projekte/Plan.md': 'x', [datei('Projekte/Alt.md')]: kommentare('alt') });
    expect((await kern.inPapierkorb('Projekte/Alt.md')).ok).toBe(true);
    expect(fs.lesen(datei('Projekte/Alt.md'))).toBe(kommentare('alt'));
    expect((await kern.umbenennen('Projekte', 'Archiv')).ok).toBe(true);
    // Zurückholen in den Ordner unter seinem neuen Namen (wie es der Papierkorb des Speichers tut).
    expect(fs.lesen(datei('Archiv/Alt.md'))).toBe(kommentare('alt'));
  });

  it('lässt die Kommentare im Papierkorb liegen, damit eine zurückgeholte Seite sie wiederfindet', async () => {
    const { kern, fs } = await kernMit({ 'A.md': 'x', [datei('A.md')]: kommentare('eins') });
    expect((await kern.inPapierkorb('A.md')).ok).toBe(true);
    expect(fs.lesen(datei('A.md'))).toBe(kommentare('eins'));
  });

  it('legt die Kommentare einer gelöschten Seite beiseite, wenn eine neue Seite den Pfad bekommt', async () => {
    const { kern, fs } = await kernMit({ [datei('Neu.md')]: kommentare('alt') });
    const r = await kern.seiteAnlegen(null, 'Neu');
    expect(r.ok && r.wert).toBe('Neu.md');
    expect(fs.lesen(datei('Neu.md'))).toBeUndefined();
    expect(imPapierkorb(fs.pfade()).map((p) => fs.lesen(p))).toEqual([kommentare('alt')]);
  });

  it('gibt einer Kopie keine fremden Kommentare, auch keine ihrer Unterseiten', async () => {
    const { kern, fs } = await kernMit({
      'A.md': 'x',
      'A/K.md': 'x',
      [datei('A.md')]: kommentare('eins'),
      [datei('A Kopie.md')]: kommentare('alt'),
      [datei('A Kopie/K.md')]: kommentare('alt kind'),
    });
    const r = await kern.duplizieren('A.md');
    expect(r.ok && r.wert).toBe('A Kopie.md');
    expect(fs.lesen(datei('A.md'))).toBe(kommentare('eins'));
    expect(fs.lesen(datei('A Kopie.md'))).toBeUndefined();
    expect(fs.lesen(datei('A Kopie/K.md'))).toBeUndefined();
    expect(imPapierkorb(fs.pfade()).map((p) => fs.lesen(p)).sort()).toEqual([kommentare('alt'), kommentare('alt kind')].sort());
  });

  it('nimmt die Kommentare beim Umbenennen nur in Groß- und Kleinschreibung mit und lässt nichts stehen (Fall 6)', async () => {
    const { kern, fs } = await kernMit({ 'a.md': 'x', [datei('a.md')]: kommentare('eins') }, { grossKleinEgal: true });
    expect((await kern.umbenennen('a.md', 'A')).ok).toBe(true);
    expect(fs.lesen(datei('A.md'))).toBe(kommentare('eins'));
    expect(imSpiegel(fs.pfade())).toEqual([datei('A.md')]);
    expect(imPapierkorb(fs.pfade())).toEqual([]);
  });

  it('schreibt nichts, wenn eine Seite keine Kommentare hat', async () => {
    const { kern, fs } = await kernMit({ 'A.md': 'x' });
    await kern.umbenennen('A.md', 'B');
    expect(imSpiegel(fs.pfade())).toEqual([]);
  });
});

describe('Die Ablage hält den Spiegel selbst nach', () => {
  it('Verschieben an der Ablage nimmt ihn mit, ohne Kern und ohne Suchindex', async () => {
    const { bereich, fs } = await kernMit({ 'A.md': 'x', [datei('A.md')]: kommentare('eins') });
    expect((await bereich.verschieben('A.md', 'B.md')).ok).toBe(true);
    expect(fs.lesen(datei('B.md'))).toBe(kommentare('eins'));
  });

  it('nur eine neue Seite (mit Handlung) beginnt ohne Spiegel, ein erstes Speichern behält ihn', async () => {
    const { bereich, fs } = await kernMit({ [datei('Neu.md')]: kommentare('alt'), [datei('Ordner.md')]: kommentare('ordnerseite'), 'Ordner/K.md': 'x' });
    expect((await bereich.schreibeText('Ordner.md', 'Text', { neu: true })).ok).toBe(true);
    expect(fs.lesen(datei('Ordner.md'))).toBe(kommentare('ordnerseite'));
    expect((await bereich.schreibeText('Neu.md', '', { neu: true, vorgang: neuerVorgang('seite', 'Neu') })).ok).toBe(true);
    expect(fs.lesen(datei('Neu.md'))).toBeUndefined();
  });

  it('scheitert der Spiegel, gilt der Umzug der Seite trotzdem; der Spiegel bleibt, wo er ist', async () => {
    const { bereich, fs } = await kernMit({ 'A.md': 'x', [datei('A.md')]: kommentare('eins') });
    const original = bereich['spiegel'].verschieben;
    bereich['spiegel'].verschieben = async () => {
      throw new Error('gesperrt');
    };
    const r = await bereich.verschieben('A.md', 'B.md');
    bereich['spiegel'].verschieben = original;
    expect(r.ok).toBe(true);
    expect(fs.lesen('B.md')).toBe('x');
    expect(fs.lesen(datei('A.md'))).toBe(kommentare('eins'));
  });
});

describe('Speichern in einen anderen Bereich (Fall 4)', () => {
  it('die Seite entsteht dort neu und beginnt ohne die Kommentare einer früheren gleichen Namens', async () => {
    const quelle = await kernMit({ 'A.md': 'Text A' });
    const ziel = await kernMit({ [datei('A.md')]: kommentare('von früher') });
    const dok = new DokumentKern({ arbeitsbereich: quelle.kern, bus: quelle.bus, adressen: adressenAttrappe() });
    await dok.oeffnen('A.md');
    const r = await dok.inBereichSichern(ziel.bereich, 'A.md');
    expect(r.ok).toBe(true);
    expect(ziel.fs.lesen('A.md')).toBe('Text A');
    expect(ziel.fs.lesen(datei('A.md'))).toBeUndefined();
    expect(imPapierkorb(ziel.fs.pfade()).map((p) => ziel.fs.lesen(p))).toEqual([kommentare('von früher')]);
  });
});
