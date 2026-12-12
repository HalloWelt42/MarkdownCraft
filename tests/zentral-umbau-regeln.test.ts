/**
 * Regeln der vorgemerkten Umbauten ohne Dienst: Projektion, Reihenfolge, offene Einträge, Namen, Erwartung
 * des Papierkorbs und welche Wahl es gibt; dazu der Ausgang mit einem Dienst, der Umbauten ablehnt.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { DienstEintrag } from '../src/ablage/zentral-dienst';
import { SyncDienst } from '../src/ablage/zentral-dienst';
import { Ausgang } from '../src/ablage/zentral-ausgang';
import { arbeitsspeicherZwischenspeicher, type AusgangEintrag, type Umbau } from '../src/ablage/zentral-zwischenspeicher';
import {
  abbilden,
  erwartetFuerDienst,
  erwartetUnter,
  freierZusatz,
  gruppen,
  mitZusatz,
  offenerEintrag,
  projizieren,
  seiteOhneTextZiehtMit,
  spiegelHerkunft,
  wahlen,
  wartetAuf,
  zielpfade,
  zuruecknehmbar,
} from '../src/ablage/zentral-umbau';

const datei = (pfad: string, fassung = `f-${pfad}`): DienstEintrag => ({ pfad, name: pfad.split('/').pop()!, art: 'datei', groesse: 1, geaendert: 1, fassung });
const ordner = (pfad: string): DienstEintrag => ({ pfad, name: pfad.split('/').pop()!, art: 'ordner', groesse: 0, geaendert: 1 });

let folge = 0;
const text = (pfad: string, t = 'x', mehr: Partial<AusgangEintrag> = {}): AusgangEintrag => ({
  bereich: 'nas:1', pfad, geraet: 'g', nummer: 0, folge: ++folge, seit: 0, zeit: 0, art: 'text', text: t, ...mehr,
});
const umbau = (pfad: string, u: Umbau, vorgang?: string): AusgangEintrag => ({
  bereich: 'nas:1', pfad, geraet: 'g', nummer: 0, folge: ++folge, seit: 0, zeit: 0, art: 'umbau', umbau: u,
  ...(vorgang ? { vorgang: { id: vorgang, art: 'umbenennen', titel: 'A', ziel: 'B' } } : {}),
});

describe('Projektion', () => {
  const baum = [datei('A.md'), ordner('A'), datei('A/x.md'), datei('C.md')];

  it('spielt Umbauten in ihrer Reihenfolge ab und merkt, woher der Inhalt kommt', () => {
    const vor = text('A.md', 'vor dem Umbau');
    const m = projizieren(baum, [vor, umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' }), umbau('A', { aktion: 'verschieben', ziel: 'B' }), umbau('C.md', { aktion: 'papierkorb' })]);
    expect([...m.keys()].sort()).toEqual(['B', 'B.md', 'B/x.md']);
    expect(m.get('B.md')).toMatchObject({ vorgemerkt: true, inhalt: { art: 'eintrag', eintrag: vor } });
    expect(m.get('B/x.md')).toMatchObject({ vorgemerkt: false, inhalt: { art: 'speicher', pfad: 'A/x.md' } });
  });

  it('eine Kopie hat den Inhalt zur Zeit des Kopierens; spätere Änderungen am Original nicht', () => {
    const vor = text('A.md', 'beim Kopieren');
    const nach = text('A.md', 'danach');
    const m = projizieren(baum, [vor, umbau('A.md', { aktion: 'kopieren', ziel: 'K.md' }), nach]);
    expect(m.get('K.md')).toMatchObject({ kopie: true, vorgemerkt: true, inhalt: { eintrag: vor } });
    expect(m.get('A.md')).toMatchObject({ inhalt: { eintrag: nach } });
  });

  it('neue Dateien bringen ihre Ordner mit; ein belegtes Ziel lässt die Projektion, wie sie ist', () => {
    const m = projizieren(baum, [text('Neu/Unter.md'), umbau('C.md', { aktion: 'verschieben', ziel: 'A.md' })]);
    expect(m.get('Neu')).toMatchObject({ art: 'ordner', vorgemerkt: true });
    expect(m.get('C.md')?.inhalt).toEqual({ art: 'speicher', pfad: 'C.md' });
    expect(m.get('A.md')?.inhalt).toEqual({ art: 'speicher', pfad: 'A.md' });
  });
});

describe('Reihenfolge und offene Einträge', () => {
  it('wartet nur auf Früheres, das denselben Pfad berührt, und auf Umbauten derselben Handlung', () => {
    const verschieben = umbau('A', { aktion: 'verschieben', ziel: 'B' }, 'v1');
    expect(wartetAuf(text('B/neu.md'), verschieben)).toBe(true);
    expect(wartetAuf(text('A/alt.md'), verschieben)).toBe(true);
    expect(wartetAuf(text('Anderes.md'), verschieben)).toBe(false);
    expect(wartetAuf(text('A.md'), verschieben)).toBe(false);
    expect(wartetAuf(umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' }, 'v1'), verschieben)).toBe(true);
  });

  it('ein Schreibvorgang nimmt Neueres nur auf, solange kein späterer Umbau seinen Pfad berührt', () => {
    const t = text('A.md');
    expect(offenerEintrag([t, umbau('Z.md', { aktion: 'papierkorb' })], 'A.md')).toBe(t);
    expect(offenerEintrag([t, umbau('A.md', { aktion: 'papierkorb' })], 'A.md')).toBeUndefined();
    expect(offenerEintrag([t, umbau('A.md', { aktion: 'kopieren', ziel: 'K.md' })], 'A.md')).toBeUndefined();
  });
});

describe('Spiegel der Seiten', () => {
  const k = (seite: string) => `.klartext/kommentare/${seite}.json`;
  const nie = () => false;

  it('ein Kommentar wartet auf den Umbau seiner Seite, auch auf den Ordner ihrer Seite ohne Text', () => {
    expect(wartetAuf(text(k('B.md')), umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' }))).toBe(true);
    expect(wartetAuf(text(k('Neu.md')), umbau('Ordner', { aktion: 'verschieben', ziel: 'Neu' }))).toBe(true);
    expect(wartetAuf(text(k('Neu/Kind.md')), umbau('Ordner', { aktion: 'verschieben', ziel: 'Neu' }))).toBe(true);
    expect(wartetAuf(umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' }), text(k('A.md')))).toBe(true);
    expect(wartetAuf(text(k('Anderes.md')), umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' }))).toBe(false);
    const t = text(k('A.md'));
    expect(offenerEintrag([t, umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' })], k('A.md'))).toBeUndefined();
    expect(offenerEintrag([t, umbau('Z.md', { aktion: 'papierkorb' })], k('A.md'))).toBe(t);
  });

  it('beim Umschreiben folgt ein Pfad im Spiegel seiner Seite', () => {
    expect(abbilden(k('B.md'), [{ alt: 'B.md', neu: 'B 2.md' }])).toBe(k('B 2.md'));
    expect(abbilden('.klartext/kommentare/B', [{ alt: 'B', neu: 'B 2' }])).toBe('.klartext/kommentare/B 2');
    expect(abbilden('.klartext/begriffe.md', [{ alt: 'B', neu: 'B 2' }])).toBe('.klartext/begriffe.md');
  });

  it('ohne Netz: der Inhalt kommt vom alten Ort, aus dem Ausgang oder es gibt noch keinen', () => {
    const zuB = umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' });
    expect(spiegelHerkunft([zuB], k('B.md'), nie)).toEqual({ art: 'speicher', pfad: k('A.md') });
    const geschrieben = text(k('A.md'), 'vor dem Umbenennen');
    expect(spiegelHerkunft([geschrieben, zuB], k('B.md'), nie)).toEqual({ art: 'eintrag', eintrag: geschrieben });
    const ordner = umbau('Projekte', { aktion: 'verschieben', ziel: 'Archiv' });
    expect(spiegelHerkunft([ordner], k('Archiv/Plan.md'), nie)).toEqual({ art: 'speicher', pfad: k('Projekte/Plan.md') });
    expect(spiegelHerkunft([umbau('A.md', { aktion: 'kopieren', ziel: 'K.md' })], k('K.md'), nie)).toEqual({ art: 'ohne' });
    const angelegt = text('Neu.md', '', { nurAnlegen: true, vorgang: { id: 'v', art: 'seite', titel: 'Neu' } });
    expect(spiegelHerkunft([angelegt], k('Neu.md'), nie)).toEqual({ art: 'ohne' });
    expect(spiegelHerkunft([umbau('a.md', { aktion: 'verschieben', ziel: 'A.md' })], k('A.md'), nie)).toEqual({ art: 'speicher', pfad: k('a.md') });
    expect(spiegelHerkunft([umbau('C.md', { aktion: 'papierkorb' })], k('C.md'), nie)).toEqual({ art: 'speicher', pfad: k('C.md') });
  });

  it('die Seite ohne Text zieht nur mit, wenn an keinem Ort eine Seite mit Text liegt', () => {
    const zuNeu = umbau('Ordner', { aktion: 'verschieben', ziel: 'Neu' });
    expect(spiegelHerkunft([zuNeu], k('Neu.md'), () => true)).toEqual({ art: 'speicher', pfad: k('Ordner.md') });
    expect(spiegelHerkunft([zuNeu], k('Neu.md'), nie)).toEqual({ art: 'speicher', pfad: k('Neu.md') });
    const ohneText = projizieren([ordner('Ordner'), datei('Ordner/x.md')], [zuNeu]);
    expect(seiteOhneTextZiehtMit(ohneText, 'Ordner', 'Neu')).toBe(true);
    const mitText = projizieren([ordner('Ordner'), datei('Ordner/x.md'), datei('Ordner.md')], [zuNeu]);
    expect(seiteOhneTextZiehtMit(mitText, 'Ordner', 'Neu')).toBe(false);
    expect(seiteOhneTextZiehtMit(projizieren([datei('A.md')], [umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' })]), 'A.md', 'B.md')).toBe(false);
  });
});

describe('Ziele einer Annahme', () => {
  it('nur Umbauten nach dem Eintrag zählen: verschoben gilt allein der neue Ort, kopiert beide, im Papierkorb keiner', () => {
    const vorher = umbau('A.md', { aktion: 'verschieben', ziel: 'Alt.md' });
    const e = text('A.md');
    const liste = [
      vorher,
      e,
      umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' }),
      umbau('B.md', { aktion: 'kopieren', ziel: 'K.md' }),
      umbau('B.md', { aktion: 'verschieben', ziel: 'C.md' }),
    ];
    expect(zielpfade(liste, e)).toEqual(['K.md', 'C.md']);
    expect(zielpfade([...liste, umbau('C.md', { aktion: 'papierkorb' })], e)).toEqual(['K.md']);
    const inOrdner = text('O/x.md');
    expect(zielpfade([inOrdner, umbau('O', { aktion: 'verschieben', ziel: 'P' })], inOrdner)).toEqual(['P/x.md']);
  });
});

describe('Namen und Erwartung', () => {
  it('Zusatz vor der Endung, bei Handschrift vor der doppelten, bei Ordnern am Ende', () => {
    expect(mitZusatz('Einkauf.md', 2, false)).toBe('Einkauf 2.md');
    expect(mitZusatz('Notizen/Skizze.handschrift.svg', 3, false)).toBe('Notizen/Skizze 3.handschrift.svg');
    expect(mitZusatz('Version 1.2', 2, true)).toBe('Version 1.2 2');
    const belegt = new Set(['einkauf 2.md']);
    expect(freierZusatz([{ pfad: 'Einkauf.md', ordner: false }, { pfad: 'Einkauf', ordner: true }], (p) => belegt.has(p.toLowerCase()))).toBe(3);
  });

  it('ein Papierkorb erwartet die Fassungen beim Dienst, bei eigenen Schreibvorgängen deren Antwort, bei Kopien jede', () => {
    const t = text('A/x.md');
    const m = projizieren([ordner('A'), datei('A/x.md'), datei('A/y.png', 'f-y'), datei('Q.md', 'f-q')], [t, umbau('Q.md', { aktion: 'kopieren', ziel: 'A/q.md' })]);
    const erwartet = erwartetUnter(m, 'A');
    expect(erwartet).toEqual({ 'A/x.md': { eintrag: t.folge }, 'A/y.png': { fassung: 'f-y' }, 'A/q.md': { jede: true } });
    expect(erwartetFuerDienst(erwartet)).toEqual({ 'A/x.md': '?', 'A/y.png': 'f-y', 'A/q.md': '*' });
  });
});

describe('Wahl', () => {
  it('neue Seiten lassen sich nie verwerfen, ein Verschieben nur, solange am alten Ort nichts Neues steht', () => {
    const seite = text('Neu.md', 'x', { nurAnlegen: true, vorgang: { id: 's', art: 'seite', titel: 'Neu' } });
    const v = umbau('A.md', { aktion: 'verschieben', ziel: 'B.md' }, 'v');
    const alle = [seite, v];
    const [gs, gv] = gruppen(alle);
    expect(zuruecknehmbar(gs, alle)).toBe(false);
    expect(wahlen(gv, alle)).toEqual(['wiederholen', 'verwerfen']);
    const danach = [...alle, text('A.md', 'neue Seite am alten Ort')];
    expect(wahlen(gruppen(danach)[1], danach)).toEqual(['wiederholen']);
    expect(wahlen({ ...gs, zusammenstoss: { art: 'ziel_belegt', pfad: 'Neu.md' } }, alle)).toEqual(['neuer_name', 'zusammenfuehren']);
    expect(wahlen({ ...gv, zusammenstoss: { art: 'quelle_weg', pfad: 'A.md', verbleib: { art: 'papierkorb' } } }, alle)).toEqual(['verwerfen']);
  });
});

describe('Ausgang mit Umbauten', () => {
  const angehalten: Ausgang[] = [];
  afterEach(() => {
    for (const a of angehalten.splice(0)) a.anhalten();
  });

  const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });

  it('ein Zusammenstoß wird nie verworfen: er bleibt über einen Neustart, Abhängiges wartet, Unabhängiges geht', async () => {
    const gesendet: string[] = [];
    const abrufen: typeof fetch = async (eingabe, init) => {
      const url = new URL(String(eingabe));
      if (url.pathname.endsWith('/verschieben')) return json({ art: 'existiert_schon', meldung: 'belegt', pfad: 'B.md' }, 409);
      if (url.pathname.endsWith('/baum')) return json([]);
      const pfad = url.searchParams.get('pfad') ?? '';
      const { text: t } = JSON.parse(String(init?.body)) as { text: string };
      gesendet.push(pfad);
      return json({ fassung: `f-${t.length}`, text: t, zusammengefuehrt: false, bereich_fassung: 1 });
    };
    const speicher = arbeitsspeicherZwischenspeicher();
    const ausgang = (geraet: string) => {
      const a = new Ausgang({ dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet, abrufen }), speicher, sperren: null, wiederholenAbMs: 60_000 });
      angehalten.push(a);
      return a;
    };
    const a = ausgang('a');
    await a.sofortUmbauen('nas:1', (k) => k.anhaengen({ bereich: 'nas:1', pfad: 'A.md', art: 'umbau', umbau: { aktion: 'verschieben', ziel: 'B.md' } }));
    await a.einreihen({ bereich: 'nas:1', pfad: 'B.md', art: 'text', text: 'nach dem Umbenennen' });
    await a.einreihen({ bereich: 'nas:1', pfad: 'Anderes.md', art: 'text', text: 'unabhängig' });
    await a.allesSenden();
    expect(gesendet).toEqual(['Anderes.md']);
    expect(a.liste().map((e) => [e.pfad, e.zusammenstoss?.art])).toEqual([
      ['A.md', 'ziel_belegt'],
      ['B.md', undefined],
    ]);
    expect(a.wartetAufWahl(a.liste()[1])).toBe(true);
    a.anhalten();
    const b = ausgang('b');
    await b.geladen();
    expect(b.liste().map((e) => [e.pfad, e.zusammenstoss?.art])).toEqual([
      ['A.md', 'ziel_belegt'],
      ['B.md', undefined],
    ]);
  });

  it('eine neue Seite, deren Antwort verloren ging, wiederholt genau diese Sendung, bevor Weitergeschriebenes hinausgeht', async () => {
    // Ob der Dienst die Seite angelegt hat, steht erst mit der Antwort fest. Die Wiederholung trägt dieselbe
    // Kennung und denselben Inhalt; das Weitergeschriebene beruht danach auf ihr und ist kein Zusammenstoß.
    type Koerper = { text: string; nur_anlegen?: boolean; basis_text?: string; sendung?: string };
    const koerper: Koerper[] = [];
    let erstes = true;
    const abrufen: typeof fetch = async (_eingabe, init) => {
      const k = JSON.parse(String(init?.body)) as Koerper;
      koerper.push(k);
      if (erstes) {
        erstes = false;
        throw new TypeError('Verbindung riss beim Senden ab');
      }
      return json({ fassung: `f-${k.text.length}`, text: k.text, zusammengefuehrt: false, bereich_fassung: 1 });
    };
    const a = new Ausgang({ dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen }), speicher: arbeitsspeicherZwischenspeicher(), sperren: null, wiederholenAbMs: 60_000 });
    angehalten.push(a);
    await a.einreihen({ bereich: 'nas:1', pfad: 'Neu.md', art: 'text', text: 'a', nurAnlegen: true, vorgang: { id: 's', art: 'seite', titel: 'Neu' } });
    expect((await a.senden('nas:1', 'Neu.md')).art).toBe('wartet');
    expect(a.liste()[0].offen).toMatchObject({ inhalt: { text: 'a', nur_anlegen: true } });
    await a.einreihen({ bereich: 'nas:1', pfad: 'Neu.md', art: 'text', text: 'ab' });
    a.jetztVersuchen();
    await a.allesSenden();
    expect(koerper.map((k) => [k.text, k.nur_anlegen, k.basis_text])).toEqual([
      ['a', true, undefined],
      ['a', true, undefined],
      ['ab', undefined, 'a'],
    ]);
    expect(koerper[1].sendung).toBe(koerper[0].sendung);
    expect(koerper[2].sendung).not.toBe(koerper[0].sendung);
    expect(a.liste()).toEqual([]);
  });
});
