/**
 *, Stufe 4: Hefte mit festen Seiten. Format von `heft.json` (Lesen, Schreiben, unbekannte Angaben bleiben),
 * Seitenmaße je Format und Lage, feste Seite im Format `.handschrift.svg` (Rundlauf, wächst nicht), Reihenfolge der
 * Seiten (nicht genannte hinten, fehlende ohne Wirkung), Heft im Seitenbaum und in der Sicht des Bereichs, Vorschau der
 * ganzen Seite, Anker "Seite 3". Dazu die Handlungen über die Ablage: anlegen, einfügen, umstellen, Papierkorb mit
 * Bestätigung, unlesbare `heft.json` wird nie überschrieben.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import {
  hatLage, heftLesen, heftNeu, heftSchreiben, neuerSeitenName, ohneSeite, seiteAnStelle, seiteAusAnker, seiteNeu, seitenMass, seitenOrdnen,
} from '../src/handschrift/heft';
import { strichGestuft, type Strich } from '../src/handschrift/modell';
import { befehlHinzu, Verlauf } from '../src/handschrift/verlauf';
import { vorschauSvg } from '../src/handschrift/vorschau';
import { arbeitsbereich, ArbeitsbereichKern } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { EreignisBus, type KernEreignisse } from '../src/kern/ereignisse';
import { bereichEintraege, heftImOrdner, heftSeitenOrdnen, heftVonSeite, istHeftKnoten, istStapelKnoten, sortieren } from '../src/kern/handschrift';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { meldungen, meldungSchliessen } from '../src/oberflaeche/zustand/meldungen.svelte';
import { sichtbareZeilen, ablageZiel } from '../src/oberflaeche/logik/baum';
import { T } from '../src/texte/huelle';
import { adressenAttrappe, attrappe } from './ablage-attrappe';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const geoeffnet: string[] = [];
vi.mock('../src/oberflaeche/dienste/aktionen', async (original) => ({
  ...(await original<typeof import('../src/oberflaeche/dienste/aktionen')>()),
  seiteOeffnen: async (pfad: string) => {
    geoeffnet.push(pfad);
    return true;
  },
  handschriftOeffnen: async () => {},
}));

const heftAktion = await import('../src/oberflaeche/handschrift/heft');
const { hefte } = await import('../src/oberflaeche/handschrift/hefte.svelte');

function strich(y: number, id = `s-${y}`): Strich {
  return strichGestuft({
    id, werkzeug: 'fueller', farbe: 'text', staerke: 3.5, beginn: 1_764_700_000_000, ohneDruck: false,
    punkte: [{ x: 40, y, t: 0, druck: 0.5, azimut: 0.5, hoehe: 1.2 }, { x: 200, y: y + 4, t: 30, druck: 0.6, azimut: 0.5, hoehe: 1.2 }],
  });
}

function seite(...ys: number[]): string {
  const b = seiteNeu(heftNeu({ format: 'a5', lage: 'hoch', papier: papierAusDatei({ art: 'liniert' }) }));
  b.striche.push(...ys.map((y) => strich(y)));
  return blattSchreiben(b);
}

const A = 'seite-a.handschrift.svg';
const B = 'seite-b.handschrift.svg';
const C = 'seite-c.handschrift.svg';

function heftText(seiten: string[], fremd: Record<string, unknown> = {}): string {
  return heftSchreiben({ ...heftNeu({ format: 'a5', lage: 'hoch', papier: papierAusDatei({ art: 'kariert' }) }, seiten), fremd });
}

const BESTAND = {
  'Start.md': '# Start\n\n[[~handschrift/Besprechung#Seite 2]]\n',
  'Handschrift/Einkauf.handschrift.svg': seite(150),
  'Handschrift/Ideen/Garten.handschrift.svg': seite(150),
  'Handschrift/Besprechung/heft.json': heftText([C, A, B]),
  [`Handschrift/Besprechung/${A}`]: seite(150),
  [`Handschrift/Besprechung/${B}`]: seite(150, 230),
  [`Handschrift/Besprechung/${C}`]: seite(),
};

async function ordnerBereich(dateien: Record<string, string>) {
  const fs = await attrappe(dateien).bereit();
  const bereich = new OrdnerArbeitsbereich({
    id: `b-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
    beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
  });
  return { fs, bereich };
}

describe('heft.json', () => {
  it('liest und schreibt Format, Lage, Papier und Reihenfolge, eine Seite je Zeile', () => {
    const text = heftText([A, B]);
    expect(text).toContain(`\n    "${A}",\n    "${B}"\n`);
    const h = heftLesen(text);
    expect(h.ok && h.heft).toMatchObject({ fassung: 1, format: 'a5', lage: 'hoch', papier: { vorlage: 'kariert', werte: {} }, seiten: [A, B] });
    expect(h.ok && heftSchreiben(h.heft)).toBe(text);
  });

  it('unbekannte Angaben bleiben erhalten, Unsinn wird zur Vorgabe, Pfade und Doppelte zählen nicht', () => {
    const h = heftLesen(JSON.stringify({ format: 'b7', lage: 'schief', papier: { art: 'gold', zeilenhoehe: 9999 }, seiten: [A, A, '../x.handschrift.svg', 'a/b.handschrift.svg', 7, 'bild.png', B], farbe: 'rot' }));
    if (!h.ok) throw new Error('unlesbar');
    expect(h.heft).toMatchObject({ format: 'a5', lage: 'hoch', papier: { vorlage: 'liniert', werte: { abstand: 34 } }, seiten: [A, B], fremd: { farbe: 'rot' } });
    expect(heftSchreiben(h.heft)).toContain('"farbe": "rot"');
  });

  it('kein JSON oder kein Objekt ist unlesbar', () => {
    expect(heftLesen('{ kaputt').ok).toBe(false);
    expect(heftLesen('[1, 2]').ok).toBe(false);
  });

  it('Quadrat hat keine Lage', () => {
    expect(hatLage('quadrat')).toBe(false);
    expect(heftNeu({ format: 'quadrat', lage: 'quer', papier: papierAusDatei({ art: 'blanko' }) }).lage).toBe('hoch');
    const h = heftLesen(JSON.stringify({ format: 'quadrat', lage: 'quer' }));
    expect(h.ok && h.heft.lage).toBe('hoch');
  });
});

describe('Seitenmaße und feste Seite', () => {
  it('A5 hoch ist so breit wie ein neues Blatt, A4 im selben Maßstab größer, quer gedreht', () => {
    expect(seitenMass('a5', 'hoch')).toEqual({ breite: 800, hoehe: 1135 });
    expect(seitenMass('a5', 'quer')).toEqual({ breite: 1135, hoehe: 800 });
    expect(seitenMass('a4', 'hoch')).toEqual({ breite: 1135, hoehe: 1605 });
    expect(seitenMass('quadrat', 'hoch')).toEqual({ breite: 800, hoehe: 800 });
  });

  it('eine feste Seite kommt unverändert durch Schreiben und Lesen, ein endloses Blatt schreibt kein "fest"', () => {
    const text = seite(150, 230);
    expect(text).toContain('"fest":true');
    const r = blattLesen(text);
    if (!r.ok) throw new Error('unlesbar');
    expect(r.blatt).toMatchObject({ fest: true, breite: 800, hoehe: 1135 });
    expect(blattSchreiben(r.blatt)).toBe(text);
    const endlos = blattLesen(blattSchreiben({ ...r.blatt, fest: false }));
    expect(endlos.ok && endlos.blatt.fest).toBe(false);
    expect(blattSchreiben({ ...r.blatt, fest: false })).not.toContain('"fest"');
  });

  it('eine feste Seite wächst weder beim Schreiben noch beim Lesen', () => {
    const r = blattLesen(seite());
    if (!r.ok) throw new Error('unlesbar');
    const b = r.blatt;
    new Verlauf().ausfuehren(b, befehlHinzu([strich(1120), { ...strich(300, 's-rechts'), punkte: [{ x: 790, y: 300, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 1500, y: 300, t: 9, druck: 0.5, azimut: 0, hoehe: 1 }] }]));
    expect([b.breite, b.hoehe]).toEqual([800, 1135]);
    const wieder = blattLesen(blattSchreiben(b));
    expect(wieder.ok && [wieder.blatt.breite, wieder.blatt.hoehe]).toEqual([800, 1135]);
  });

  it('neue Seiten tragen eine Kennung statt einer Nummer', () => {
    const a = neuerSeitenName();
    expect(a).toMatch(/^seite-[0-9a-f-]{36}\.handschrift\.svg$/);
    expect(neuerSeitenName()).not.toBe(a);
  });

  it('Seitenzahl aus dem Anker', () => {
    expect(seiteAusAnker('Seite 3')).toBe(3);
    expect(seiteAusAnker('3')).toBe(3);
    expect(seiteAusAnker(2)).toBe(2);
    expect(seiteAusAnker('Anfang')).toBeUndefined();
    expect(seiteAusAnker('seite-3')).toBe(3);
    // Englisch geschriebene Links gelten auch.
    expect(seiteAusAnker('Page 3')).toBe(3);
    expect(seiteAusAnker('page-2')).toBe(2);
    expect(seiteAusAnker('Page 2 below')).toBeUndefined();
    expect(seiteAusAnker('Notiz 2024')).toBeUndefined();
    expect(seiteAusAnker('Seite 2 unten')).toBeUndefined();
    expect(seiteAusAnker('Seite 0')).toBeUndefined();
    expect(seiteAusAnker(undefined)).toBeUndefined();
  });

  it('die Vorschau zeigt eine feste Seite ganz, das Deckblatt mit Rücken', () => {
    const r = blattLesen(seite(150));
    if (!r.ok) throw new Error('unlesbar');
    const v = vorschauSvg(r.blatt, 'k');
    expect(v.fest).toBe(true);
    expect(v.laenger).toBe(false);
    expect(v.svg).toContain('preserveAspectRatio="xMidYMid meet"');
    expect(v.svg).toContain('width="800" height="1135"');
    expect(v.svg).not.toContain('fill:var(--kt-linie-stark)"/></svg></svg>');
    expect(vorschauSvg(r.blatt, 'k', { ruecken: true }).svg).toContain('width="20" height="1135" style="fill:var(--kt-linie-stark)"');
  });
});

describe('Reihenfolge der Seiten', () => {
  it('genannte zuerst in ihrer Reihenfolge, nicht genannte hinten, fehlende zählen nicht', () => {
    expect(seitenOrdnen({ seiten: [C, 'weg.handschrift.svg', A] }, [A, B, C])).toEqual([C, A, B]);
    expect(seitenOrdnen(null, [A, B])).toEqual([A, B]);
  });

  it('einfügen, verschieben und entfernen schreiben die ganze wirksame Reihenfolge', () => {
    const h = heftNeu({ format: 'a5', lage: 'hoch', papier: papierAusDatei({ art: 'liniert' }) }, [A]);
    expect(seiteAnStelle(h, [A, B], C, 1).seiten).toEqual([A, C, B]);
    expect(seiteAnStelle(h, [A, B, C], C, 0).seiten).toEqual([C, A, B]);
    expect(seiteAnStelle(h, [A, B, C], A, 9).seiten).toEqual([B, C, A]);
    expect(ohneSeite(h, [A, B, C], B).seiten).toEqual([A, C]);
  });

  it('Gegenprüfung: ein Name, dessen Datei gerade fehlt, behält beim Schreiben seine Stelle', () => {
    const X = 'seite-x.handschrift.svg';
    const h = heftNeu({ format: 'a5', lage: 'hoch', papier: papierAusDatei({ art: 'liniert' }) }, [A, X, B]);
    const ordnung = seitenOrdnen(h, [A, B]);
    expect(ordnung).toEqual([A, B]);
    expect(seiteAnStelle(h, [...ordnung, C], C, 1).seiten).toEqual([A, C, X, B]);
    expect(seiteAnStelle(h, ordnung, B, 0).seiten).toEqual([B, A, X]);
    expect(seiteAnStelle(h, ordnung, A, -3).seiten).toEqual([A, X, B]);
    expect(ohneSeite(h, ordnung, A).seiten).toEqual([X, B]);
    // Kommt die Datei wieder, steht die Seite an ihrer alten Stelle.
    expect(seiteAnStelle(h, [...ordnung, C], C, 2).seiten).toEqual([A, X, B, C]);
    expect(seitenOrdnen(seiteAnStelle(h, [...ordnung, C], C, 1), [A, B, C, X])).toEqual([A, C, X, B]);
  });
});

describe('Heft im Seitenbaum und im Bereich', () => {
  async function kern() {
    const { bereich } = await ordnerBereich(BESTAND);
    const k = new ArbeitsbereichKern(new EreignisBus<KernEreignisse>());
    await k.oeffnen(bereich);
    return k;
  }

  it('ein Ordner mit heft.json ist ein Heft, kein Stapel; seine Seiten folgen heft.json', async () => {
    const k = await kern();
    const knoten = k.knoten('Handschrift/Besprechung');
    expect(istHeftKnoten(knoten)).toBe(true);
    expect(knoten && istStapelKnoten(knoten)).toBe(false);
    const eintraege = bereichEintraege(k.zustand.baum);
    expect(eintraege.map((e) => `${e.art}:${e.titel}`)).toEqual(expect.arrayContaining(['heft:Besprechung', 'stapel:Ideen', 'blatt:Einkauf']));
    const heft = heftImOrdner(k.zustand.baum, 'Handschrift/Besprechung');
    if (!heft) throw new Error('Heft fehlt');
    const h = heftLesen(BESTAND['Handschrift/Besprechung/heft.json']);
    expect(heftSeitenOrdnen(heft, h.ok ? h.heft : null).map((b) => b.datei.split('/').pop())).toEqual([C, A, B]);
    expect(heftVonSeite(k.zustand.baum, `Handschrift/Besprechung/${A}`)?.id).toBe('Handschrift/Besprechung');
    expect(heftVonSeite(k.zustand.baum, 'Handschrift/Ideen/Garten.handschrift.svg')).toBeUndefined();
    expect(k.fassungVon('Handschrift/Besprechung/heft.json')).toBeTruthy();
  });

  it('Seiten eines Hefts stehen nicht in der Suche, ihr Stand ist bekannt', async () => {
    const k = await kern();
    expect(k.seitenNachTitel('seite').map((t) => t.pfad)).toEqual([]);
    expect(k.geaendert(`Handschrift/Besprechung/${A}`)).toBeTypeOf('number');
    expect(k.seitenNachTitel('Einkauf').map((t) => t.pfad)).toContain('Handschrift/Einkauf.handschrift.svg');
  });

  it('nach Art: Stapel, dann Hefte, dann Blätter', async () => {
    const k = await kern();
    expect(sortieren(bereichEintraege(k.zustand.baum), 'art', () => undefined).map((e) => e.art)).toEqual(['stapel', 'heft', 'blatt']);
  });

  it('im Baum eine Zeile ohne Unterseiten; ziehen in ein Heft geht nicht', async () => {
    const k = await kern();
    const zeilen = sichtbareZeilen(k.zustand.baum, new Set(['Handschrift', 'Handschrift/Besprechung']));
    const zeile = zeilen.find((z) => z.knoten.id === 'Handschrift/Besprechung');
    expect(zeile?.hatKinder).toBe(false);
    expect(zeilen.some((z) => z.knoten.id.startsWith('Handschrift/Besprechung/'))).toBe(false);
    if (!zeile) throw new Error('Zeile fehlt');
    expect(ablageZiel(k.zustand.baum, 'Handschrift/Einkauf.handschrift.svg', zeile, 'kind')).toBeNull();
  });
});

describe('Handlungen eines Hefts über die Ablage', () => {
  async function oeffnen(dateien: Record<string, string> = BESTAND) {
    const { fs, bereich } = await ordnerBereich(dateien);
    await arbeitsbereich.oeffnen(bereich);
    geoeffnet.length = 0;
    return { fs, bereich };
  }

  const reihenfolge = (fs: { lesen(p: string): string | undefined }) => {
    const h = heftLesen(fs.lesen('Handschrift/Besprechung/heft.json') ?? '');
    return h.ok ? h.heft.seiten : null;
  };

  afterEach(() => {
    for (const m of [...meldungen.liste]) meldungSchliessen(m.id);
    dokumente.verwerfen();
    arbeitsbereich.schliessen();
  });

  it('Heft anlegen: Ordner, heft.json und eine feste erste Seite im gewählten Format; sie öffnet', async () => {
    const { fs } = await oeffnen({ 'Start.md': '# Start\n' });
    expect(await heftAktion.heftAnlegen('Reise', { format: 'a4', lage: 'quer', papier: papierAusDatei({ art: 'punktiert' }) })).toBe(true);
    const h = heftLesen(fs.lesen('Handschrift/Reise/heft.json') ?? '');
    if (!h.ok) throw new Error('heft.json fehlt');
    expect(h.heft).toMatchObject({ format: 'a4', lage: 'quer', papier: { vorlage: 'punkte' } });
    expect(h.heft.seiten).toHaveLength(1);
    const r = blattLesen(fs.lesen(`Handschrift/Reise/${h.heft.seiten[0]}`) ?? '');
    expect(r.ok && r.blatt).toMatchObject({ fest: true, breite: 1605, hoehe: 1135, papier: { vorlage: 'punkte' } });
    expect(geoeffnet).toEqual([`Handschrift/Reise/${h.heft.seiten[0]}`]);
    expect(istHeftKnoten(arbeitsbereich.knoten('Handschrift/Reise'))).toBe(true);
  });

  it('Seite einfügen an einer Stelle: Datei im Format des Hefts, Reihenfolge in heft.json, sie öffnet', async () => {
    const { fs } = await oeffnen();
    expect(await heftAktion.seiteEinfuegen('Handschrift/Besprechung', 1)).toBe(true);
    const seiten = reihenfolge(fs);
    expect(seiten).toHaveLength(4);
    expect([seiten?.[0], seiten?.[2], seiten?.[3]]).toEqual([C, A, B]);
    const neu = seiten?.[1] ?? '';
    expect(neu).toMatch(/^seite-/);
    const r = blattLesen(fs.lesen(`Handschrift/Besprechung/${neu}`) ?? '');
    expect(r.ok && r.blatt).toMatchObject({ fest: true, breite: 800, hoehe: 1135, papier: { vorlage: 'kariert' } });
    expect(geoeffnet.at(-1)).toBe(`Handschrift/Besprechung/${neu}`);
  });

  it('Seite verschieben schreibt die neue Reihenfolge; dieselbe Stelle schreibt nichts', async () => {
    const { fs } = await oeffnen();
    await hefte.laden('Handschrift/Besprechung');
    expect(await heftAktion.seiteVerschieben(`Handschrift/Besprechung/${B}`, 0)).toBe(true);
    expect(reihenfolge(fs)).toEqual([B, C, A]);
    const vorher = fs.lesen('Handschrift/Besprechung/heft.json');
    expect(await heftAktion.seiteVerschieben(`Handschrift/Besprechung/${B}`, 0)).toBe(false);
    expect(fs.lesen('Handschrift/Besprechung/heft.json')).toBe(vorher);
  });

  it('Seite in den Papierkorb erst nach Bestätigung mit Bild und Datei; abgebrochen bleibt alles', async () => {
    const { fs } = await oeffnen();
    await hefte.laden('Handschrift/Besprechung');
    const weg = heftAktion.seiteWegwerfen(`Handschrift/Besprechung/${A}`);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Bestätigung');
    expect(offen.anfrage.titel).toBe('Seite 2 aus "Besprechung" in den Papierkorb?');
    expect(offen.anfrage.text).toMatch(/^Die Seite dahinter rückt nach vorn\. Die Dateien kommen/);
    expect(offen.anfrage.bild?.svg).toContain('<path');
    expect(offen.anfrage.angaben?.map((a) => a.wert)).toContain(`Handschrift/Besprechung/${A}`);
    offen.antwort(false);
    expect(await weg).toBe(false);
    expect(fs.lesen(`Handschrift/Besprechung/${A}`)).toBeTruthy();
    expect(reihenfolge(fs)).toEqual([C, A, B]);
  });

  it('bestätigt: Datei im Papierkorb, heft.json ohne sie, die Meldung nennt die Seite', async () => {
    const { fs } = await oeffnen();
    await hefte.laden('Handschrift/Besprechung');
    const weg = heftAktion.seiteWegwerfen(`Handschrift/Besprechung/${A}`);
    await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
    const offen = dialoge.offen;
    if (offen?.art !== 'bestaetigen') throw new Error('keine Bestätigung');
    offen.antwort(true);
    expect(await weg).toBe(true);
    expect(fs.lesen(`Handschrift/Besprechung/${A}`)).toBeUndefined();
    expect(fs.pfade().some((p) => p.startsWith('.klartext/papierkorb/') && p.endsWith(A))).toBe(true);
    expect(reihenfolge(fs)).toEqual([C, B]);
    expect(meldungen.liste.some((m) => m.text === 'Seite 2 liegt im Papierkorb')).toBe(true);
  });

  it('offene Seite mit Ungespeichertem: erst die Frage zum Papierkorb; abgebrochen bleibt die Änderung', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    try {
      const { fs } = await oeffnen();
      const datei = `Handschrift/Besprechung/${A}`;
      expect((await dokumente.oeffnen(datei)).ok).toBe(true);
      await hefte.laden('Handschrift/Besprechung');
      const neu = seite(150, 300, 420);
      dokumente.geaendert(() => neu);
      const weg = heftAktion.seiteWegwerfen(datei);
      await vi.waitFor(() => expect(dialoge.offen).not.toBeNull());
      const frage = dialoge.offen;
      if (frage?.art !== 'bestaetigen') throw new Error(`erst kam "${frage?.art}"`);
      frage.antwort(false);
      expect(await weg).toBe(false);
      expect(dialoge.offen).toBeNull();
      expect(dokumente.zustand.aktuell?.pfad).toBe(datei);
      expect(dokumente.hatUngespeichertes()).toBe(true);
      expect(fs.lesen(datei)).not.toBe(neu);
    } finally {
      zuruecksetzen();
    }
  });

  it('offene Seite mit Ungespeichertem, Papierkorb bestätigt, Frage zum Speichern abgebrochen: alles bleibt', async () => {
    einstellungen.autoSpeichern.vorgabe.an = false;
    try {
      const { fs } = await oeffnen();
      const datei = `Handschrift/Besprechung/${A}`;
      expect((await dokumente.oeffnen(datei)).ok).toBe(true);
      await hefte.laden('Handschrift/Besprechung');
      const neu = seite(150, 300, 420);
      dokumente.geaendert(() => neu);
      const weg = heftAktion.seiteWegwerfen(datei);
      await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
      const frage = dialoge.offen;
      if (frage?.art !== 'bestaetigen') throw new Error('keine Bestätigung');
      frage.antwort(true);
      await vi.waitFor(() => expect(dialoge.offen?.art).toBe('ungesichert'));
      const rueck = dialoge.offen;
      if (rueck?.art !== 'ungesichert') throw new Error('keine Rückfrage');
      rueck.antwort('abbrechen');
      expect(await weg).toBe(false);
      expect(dokumente.zustand.aktuell?.pfad).toBe(datei);
      expect(dokumente.hatUngespeichertes()).toBe(true);
      expect(fs.lesen(datei)).toBeTruthy();
      expect(reihenfolge(fs)).toEqual([C, A, B]);
    } finally {
      zuruecksetzen();
    }
  });

  it('offene Seite, automatisches Speichern an, Papierkorb abgebrochen: gesichert, offen, Heft unverändert', async () => {
    einstellungen.autoSpeichern.vorgabe.an = true;
    einstellungen.autoSpeichern.vorgabe.nachMs = 100000;
    try {
      const { fs } = await oeffnen();
      const datei = `Handschrift/Besprechung/${A}`;
      expect((await dokumente.oeffnen(datei)).ok).toBe(true);
      await hefte.laden('Handschrift/Besprechung');
      const heftVorher = fs.lesen('Handschrift/Besprechung/heft.json');
      const neu = seite(150, 300, 420);
      dokumente.geaendert(() => neu);
      const weg = heftAktion.seiteWegwerfen(datei);
      await vi.waitFor(() => expect(dialoge.offen?.art).toBe('bestaetigen'));
      // Das Bild in der Frage zeigt den gesicherten Stand: Die Seite ist schon gesichert.
      expect(fs.lesen(datei)).toBe(neu);
      const frage = dialoge.offen;
      if (frage?.art !== 'bestaetigen') throw new Error('keine Bestätigung');
      frage.antwort(false);
      expect(await weg).toBe(false);
      expect(fs.lesen(datei)).toBe(neu);
      expect(dokumente.zustand.aktuell?.pfad).toBe(datei);
      expect(dokumente.hatUngespeichertes()).toBe(false);
      expect(fs.lesen('Handschrift/Besprechung/heft.json')).toBe(heftVorher);
    } finally {
      zuruecksetzen();
    }
  });

  it('eine unlesbare heft.json wird nie überschrieben', async () => {
    const { fs } = await oeffnen({ ...BESTAND, 'Handschrift/Besprechung/heft.json': '{ kaputt' });
    expect(await heftAktion.seiteVerschieben(`Handschrift/Besprechung/${B}`, 0)).toBe(false);
    expect(await heftAktion.seiteEinfuegen('Handschrift/Besprechung', 0)).toBe(false);
    expect(fs.lesen('Handschrift/Besprechung/heft.json')).toBe('{ kaputt');
    expect(meldungen.liste.some((m) => m.text.includes('heft.json in "Besprechung" ist beschädigt'))).toBe(true);
  });

  it('Gegenprüfung: fehlt eine Seitendatei gerade, bleibt ihr Name beim Einfügen in heft.json', async () => {
    const X = 'seite-x.handschrift.svg';
    const { fs } = await oeffnen({ ...BESTAND, 'Handschrift/Besprechung/heft.json': heftText([C, X, A, B]) });
    expect(await heftAktion.seiteEinfuegen('Handschrift/Besprechung', 2)).toBe(true);
    const seiten = reihenfolge(fs) ?? [];
    expect(seiten).toHaveLength(5);
    expect([seiten[0], seiten[1], seiten[2], seiten[4]]).toEqual([C, X, A, B]);
  });

  it('Gegenprüfung: ändert ein anderes Gerät heft.json zwischen Lesen und Schreiben, bleiben beide Änderungen', async () => {
    const { fs, bereich } = await oeffnen();
    await hefte.laden('Handschrift/Besprechung');
    const lesen = bereich.leseText.bind(bereich);
    let einmal = true;
    bereich.leseText = async (pfad) => {
      const r = await lesen(pfad);
      if (einmal && pfad === 'Handschrift/Besprechung/heft.json') {
        einmal = false;
        // Das andere Gerät stellt B nach vorn, nachdem dieses Gerät gelesen hat.
        await fs.schreiben(pfad, heftText([B, C, A]));
      }
      return r;
    };
    expect(await heftAktion.seiteEinfuegen('Handschrift/Besprechung', 3)).toBe(true);
    const seiten = reihenfolge(fs) ?? [];
    expect(seiten).toHaveLength(4);
    expect(seiten.slice(0, 3)).toEqual([B, C, A]);
    expect(seiten[3]).toMatch(/^seite-/);
    expect(new Set(seiten).size).toBe(4);
  });

  it('der Link [[~handschrift/Besprechung#Seite 2]] trifft die zweite Seite des Hefts', async () => {
    await oeffnen();
    expect(await hefte.seitenDatei('Handschrift/Besprechung', 2)).toBe(`Handschrift/Besprechung/${A}`);
    expect(await hefte.seitenDatei('Handschrift/Besprechung', 9)).toBe(`Handschrift/Besprechung/${B}`);
    expect(await hefte.seitenDatei('Handschrift/Besprechung', undefined)).toBe(`Handschrift/Besprechung/${C}`);
  });
});

describe('Texte der Hefte, wie man sie einem Kollegen sagt (Gegenprüfung)', () => {
  const h = T.handschrift;
  /** Jeder Satz, den die Hefte neu schreiben; Funktionen mit Beispielwerten. */
  const saetze: Record<string, string> = {
    heftLeer: h.heftLeer,
    seiteText1: h.seiteText(1),
    seiteText3: h.seiteText(3),
    heftText00: h.heftText(0, 0),
    heftText02: h.heftText(0, 2),
    heftText10: h.heftText(1, 0),
    heftText30: h.heftText(3, 0),
    heftText31: h.heftText(3, 1),
    heftUnlesbar: h.heftUnlesbar('Besprechung'),
    heftGeaendert: h.heftGeaendert,
    seiteImPapierkorb: h.seiteImPapierkorb(2),
    ohneNetzTitel: T.netz.ohneNetzTitel,
  };

  it('kein Etikett mit Doppelpunkt, kein Semikolon, keine gestelzten Wörter, kein Ding, das geht', () => {
    const verboten = /[:;]|\b(Fassung|Ablage|bereitsteh\w*|tun|machen|geht in den|gehen in den|gehen mit|geht mit|lässt sich)\b/i;
    for (const [name, satz] of Object.entries(saetze)) expect(satz, name).not.toMatch(verboten);
  });

  it('Menüs nennen, was du tust, und Hinweise reden mit dir', () => {
    expect([h.nachVorn, h.nachHinten]).toEqual(['Nach vorn schieben', 'Nach hinten schieben']);
    expect(h.heftUnlesbar('Besprechung')).toMatch(/\bDeine\b.*\bkannst du\b/);
    expect(T.netz.ohneNetzTitel).toMatch(/^Du hast gerade kein Netz\. Schreib einfach weiter/);
    expect(h.seiteText(0)).toBe('');
  });

  it('die Hilfe zu Heften redet mit dir, ohne Etikett und Semikolon', () => {
    // Hefte stehen als eigene Unterseite im Kapitel Handschrift.
    const hefte = readFileSync('src/inhalte/hilfe/hefte.md', 'utf-8');
    expect(hefte).toMatch(/^kapitel: handschrift$/m);
    expect(hefte).not.toMatch(/^Aufruf:|^Tipps:|;|wächst nicht|zoomen auch/m);
    expect(hefte).toContain('Tippe auf den Pfeil neben "Neu" und dann auf "Heft"');
    const hilfe = readFileSync('src/inhalte/hilfe/handschrift.md', 'utf-8');
    const telefon = hilfe.slice(hilfe.indexOf('## Am Telefon'));
    expect(telefon.split('\n## ')[0]).not.toMatch(/;|gibt es dort nicht/);
  });

  it('keine toten Texte der Hefte', () => {
    expect(Object.keys(h)).not.toEqual(expect.arrayContaining(['nurBlaetterAufStapel']));
    expect(Object.keys(h)).not.toContain('formatText');
    expect(Object.keys(h)).not.toContain('formatAngabe');
  });
});
