/**
 *, Baustein 3: Schreibt ein Tab hinter einem Umbau weiter, bevor der Dienst über den Text davor entschieden hat
 * (am neuen Ort, in einer Kopie), beruht das Spätere auf dem zuletzt bestätigten Stand, nie auf dem offenen Text. Nimmt
 * der Dienst den Text an, steigt die Basis des Späteren mit (der Umbau geht erst danach hinaus und nimmt ihn mit);
 * lehnt er ab, bleibt sie, und das Spätere bringt die Änderung noch einmal. Einträge älterer Bauten, die den offenen
 * Text als Basis nennen, werden beim Laden überführt.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Ausgang, type GeraeteSperren } from '../src/ablage/zentral-ausgang';
import { SyncDienst } from '../src/ablage/zentral-dienst';
import { arbeitsspeicherZwischenspeicher, ausgangSchluessel, type AusgangEintrag, type Umbau, type ZentralZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });

const angehalten: { anhalten(): void }[] = [];
afterEach(() => {
  for (const a of angehalten.splice(0)) a.anhalten();
});

interface Gesendet {
  was: string;
  basisText?: string;
  basis?: string;
}

/**
 * Dienst, der Umbauten annimmt und Texte, außer an Pfaden in `ablehnen` (413). Hält fest, was hinausging (Texte mit
 * Basis). `waehrend` läuft einmal, während der nächste Text unterwegs ist.
 */
function dienst() {
  const gesendet: Gesendet[] = [];
  const zustand: { ablehnen: Set<string>; waehrend?: (pfad: string) => Promise<unknown> } = { ablehnen: new Set() };
  const abrufen: typeof fetch = async (eingabe, init) => {
    const url = new URL(String(eingabe));
    const aktion = url.pathname.split('/').pop() ?? '';
    if (['verschieben', 'kopieren', 'papierkorb'].includes(aktion)) {
      const rumpf = JSON.parse(String(init?.body)) as Record<string, unknown>;
      gesendet.push({ was: `${aktion}:${String(rumpf.pfad ?? rumpf.von)}` });
      return json({ bereich_fassung: 2, pfad: String(rumpf.nach ?? rumpf.pfad) });
    }
    if (aktion === 'baum') return json([]);
    const pfad = url.searchParams.get('pfad') ?? '';
    const { text, basis, basis_text } = JSON.parse(String(init?.body)) as { text: string; basis?: string; basis_text?: string };
    gesendet.push({ was: `${pfad}:${text}`, ...(basis_text !== undefined ? { basisText: basis_text } : {}), ...(basis ? { basis } : {}) });
    const waehrend = zustand.waehrend;
    zustand.waehrend = undefined;
    await waehrend?.(pfad);
    if (zustand.ablehnen.has(pfad)) return json({ art: 'zu_gross', meldung: 'zu groß', pfad, grenze: 10, groesse: 20 }, 413);
    return json({ fassung: `f-${text.length}`, text, zusammengefuehrt: false, bereich_fassung: 1 });
  };
  return { abrufen, gesendet, zustand };
}

/** Tabs auf einem Speicher: Ein Tab gilt als laufend, bis er angehalten wird (wie die Web Locks); eine Uhr für alle. */
const laufend = new Set<string>();
const sperren: GeraeteSperren = {
  halten: (g) => (laufend.add(g), () => laufend.delete(g)),
  uebernehmen: async (g, arbeit) => (laufend.has(g) ? false : (await arbeit(), true)),
};
let zeit = 1_000;

function ausgang(abrufen: typeof fetch, speicher: ZentralZwischenspeicher = arbeitsspeicherZwischenspeicher(), geraet = 'g') {
  const dienst = new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet, abrufen });
  const a = new Ausgang({ dienst, speicher, sperren, uhr: () => ++zeit, wiederholenAbMs: 5, wiederholenBisMs: 5 });
  angehalten.push(a);
  return a;
}

async function senden(a: Ausgang) {
  await a.allesSenden();
  await a.allesSenden();
}

const umbauen = (a: Ausgang, pfad: string, umbau: Umbau) =>
  a.sofortUmbauen('nas:1', (k) => k.anhaengen({ bereich: 'nas:1', pfad, art: 'umbau', umbau, vorgang: { id: `${umbau.aktion}-${pfad}`, art: 'verschieben', titel: pfad } }));

const text = (pfad: string, t: string, mehr: { basis?: string; basisText?: string; kette?: string } = {}) => ({ bereich: 'nas:1', pfad, art: 'text' as const, text: t, ...mehr });

describe('Späteres hinter einem Umbau beruht auf dem, was der Dienst angenommen hat', () => {
  it('Umbenennen: angenommen, der Text am neuen Ort beruht danach auf dem angenommenen Text', async () => {
    const d = dienst();
    const a = ausgang(d.abrufen);
    await a.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    await umbauen(a, 'A.md', { aktion: 'verschieben', ziel: 'B.md' });
    // Der Kern nennt den bestätigten Stand, nicht den offenen Text.
    await a.einreihen(text('B.md', 'eins und zwei', { basisText: 'null' }));
    await senden(a);
    expect(d.gesendet).toEqual([
      { was: 'A.md:eins', basisText: 'null', basis: 'f0' },
      { was: 'verschieben:A.md' },
      { was: 'B.md:eins und zwei', basisText: 'eins' },
    ]);
    expect(a.liste()).toEqual([]);
  });

  it('Umbenennen: abgelehnt, die Basis bleibt, und der Text am neuen Ort bringt die Änderung noch einmal', async () => {
    const d = dienst();
    d.zustand.ablehnen.add('A.md');
    const a = ausgang(d.abrufen);
    await a.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    await umbauen(a, 'A.md', { aktion: 'verschieben', ziel: 'B.md' });
    await a.einreihen(text('B.md', 'eins und zwei', { basisText: 'null' }));
    await senden(a);
    expect(d.gesendet).toEqual([
      { was: 'A.md:eins', basisText: 'null', basis: 'f0' },
      { was: 'verschieben:A.md' },
      { was: 'B.md:eins und zwei', basisText: 'null' },
    ]);
    // Der abgelehnte Text ist überholt: derselbe Tab hat ihn am neuen Ort weitergeschrieben.
    expect(a.liste()).toEqual([]);
  });

  it('Kopieren: die Kopie entsteht aus dem angenommenen Text, Getipptes in ihr beruht danach auf ihm', async () => {
    const d = dienst();
    const a = ausgang(d.abrufen);
    await a.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    await umbauen(a, 'A.md', { aktion: 'kopieren', ziel: 'K.md' });
    await a.einreihen(text('K.md', 'eins und Kopie', { basisText: 'null' }));
    // Eine Kopie ist ein eigener Inhalt: eigene Kette, aber ihre Basis hängt an der Quelle.
    const [quelle, , kopie] = a.liste('nas:1');
    expect([kopie.kette === quelle.kette, kopie.kopieVon]).toEqual([false, quelle.kette]);
    await senden(a);
    expect(d.gesendet).toEqual([
      { was: 'A.md:eins', basisText: 'null', basis: 'f0' },
      { was: 'kopieren:A.md' },
      { was: 'K.md:eins und Kopie', basisText: 'eins' },
    ]);
  });

  it('Kopieren: Quelle abgelehnt, die Kopie entsteht aus dem bestätigten Stand und bekommt die Änderung mit dem Getippten', async () => {
    const d = dienst();
    d.zustand.ablehnen.add('A.md');
    const a = ausgang(d.abrufen);
    await a.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    await umbauen(a, 'A.md', { aktion: 'kopieren', ziel: 'K.md' });
    await a.einreihen(text('K.md', 'eins und Kopie', { basisText: 'null' }));
    await senden(a);
    expect(d.gesendet.at(-1)).toEqual({ was: 'K.md:eins und Kopie', basisText: 'null' });
    // Die Quelle bleibt gehalten an ihrem Ort; die Kopie überholt sie nicht.
    expect(a.liste().map((e) => [e.pfad, e.text, e.zusammenstoss?.art])).toEqual([['A.md', 'eins', 'abgelehnt']]);
  });

  it('Sendung unterwegs beim Umbenennen und Weitergetipptes: die Basis steigt mit jeder Annahme', async () => {
    const d = dienst();
    const a = ausgang(d.abrufen);
    await a.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    d.zustand.waehrend = async () => {
      await a.einreihen(text('A.md', 'eins zwei', { basisText: 'null' }));
      await umbauen(a, 'A.md', { aktion: 'verschieben', ziel: 'B.md' });
      await a.einreihen(text('B.md', 'eins zwei drei', { basisText: 'null' }));
    };
    await senden(a);
    expect(d.gesendet).toEqual([
      { was: 'A.md:eins', basisText: 'null', basis: 'f0' },
      { was: 'A.md:eins zwei', basisText: 'eins', basis: 'f-4' },
      { was: 'verschieben:A.md' },
      { was: 'B.md:eins zwei drei', basisText: 'eins zwei' },
    ]);
  });

  it('Was auf einem anderen Stand beruht, behält seine Basis', async () => {
    const d = dienst();
    const a = ausgang(d.abrufen);
    await a.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    await umbauen(a, 'A.md', { aktion: 'verschieben', ziel: 'B.md' });
    await a.einreihen(text('B.md', 'fremd und mehr', { basisText: 'fremd' }));
    await senden(a);
    expect(d.gesendet.at(-1)).toEqual({ was: 'B.md:fremd und mehr', basisText: 'fremd' });
  });

  it('Einträge eines älteren Baus, die den offenen Text als Basis nennen, beruhen nach dem Laden auf dessen Basis', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', ...e }) as AusgangEintrag;
    const eintraege = [
      alt(1, { text: 'eins', basis: 'f0', basisText: 'null' }),
      alt(2, { art: 'umbau', umbau: { aktion: 'verschieben', ziel: 'B.md' } }),
      alt(3, { pfad: 'B.md', text: 'eins und zwei', basisText: 'eins' }),
      alt(4, { art: 'umbau', umbau: { aktion: 'kopieren', ziel: 'K.md' }, pfad: 'B.md' }),
      alt(5, { pfad: 'K.md', text: 'eins und zwei, Kopie', basisText: 'eins und zwei' }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const d = dienst();
    const a = ausgang(d.abrufen, speicher);
    await a.geladen();
    expect(a.liste('nas:1').map((e) => [e.pfad, e.art === 'umbau' ? undefined : e.basisText])).toEqual([
      ['A.md', 'null'],
      ['A.md', undefined],
      ['B.md', 'null'],
      ['B.md', undefined],
      ['K.md', 'null'],
    ]);
    // Am neuen Ort dieselbe Kette, die Kopie mit ihrer Herkunft: Die Annahme hebt beide an.
    const [quelle, , neu, , kopie] = a.liste('nas:1');
    expect(quelle.kette).toBeTruthy();
    expect([neu.kette, kopie.kopieVon]).toEqual([quelle.kette, quelle.kette]);
    await senden(a);
    expect(d.gesendet.map((g) => [g.was, g.basisText])).toEqual([
      ['A.md:eins', 'null'],
      ['verschieben:A.md', undefined],
      ['B.md:eins und zwei', 'eins'],
      ['kopieren:B.md', undefined],
      ['K.md:eins und zwei, Kopie', 'eins und zwei'],
    ]);
  });

  it('Zwei Einträge eines älteren Baus für dieselbe Datei, der zweite auf dem ersten: eine Kette, die Basis steigt mit der Annahme', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', ...e }) as AusgangEintrag;
    for (const e of [alt(1, { text: 'eins', basis: 'f0', basisText: 'null' }), alt(2, { text: 'eins zwei', basisText: 'eins' })]) {
      await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    }
    const d = dienst();
    const a = ausgang(d.abrufen, speicher);
    await a.geladen();
    const [erster, zweiter] = a.liste('nas:1');
    expect([zweiter.basisText, zweiter.kette === erster.kette && !!erster.kette]).toEqual(['null', true]);
    await senden(a);
    expect(d.gesendet.map((g) => [g.was, g.basisText])).toEqual([
      ['A.md:eins', 'null'],
      ['A.md:eins zwei', 'eins'],
    ]);
  });

  it('Eine Sendung ohne Antwort hinter dem Umbau bleibt samt Basis, wie sie hinausging, auch wenn der Text davor angenommen wird', async () => {
    // Ein Zustand im Gerät, den nur ein früherer Ablauf hinterlässt: Der Text am neuen Ort ging schon einmal ohne Antwort
    // hinaus. Seine Wiederholung trägt die alte Basis; der Eintrag nennt dieselbe, solange sie aussteht.
    const speicher = arbeitsspeicherZwischenspeicher();
    const eintrag = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'vorher', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', kette: 'k', basisBestaetigt: true, ...e }) as AusgangEintrag;
    const eintraege = [
      eintrag(1, { text: 'eins', basis: 'f0', basisText: 'null' }),
      eintrag(2, { art: 'umbau', umbau: { aktion: 'verschieben', ziel: 'B.md' }, kette: undefined, basisBestaetigt: undefined }),
      eintrag(3, { pfad: 'B.md', text: 'eins und zwei', basisText: 'null', offen: { kennung: 's-b', inhalt: { text: 'eins und zwei', basis_text: 'null' }, eintragText: 'eins und zwei' } }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const d = dienst();
    const a = ausgang(d.abrufen, speicher);
    const beiWiederholung: (string | undefined)[] = [];
    d.zustand.waehrend = async () => {
      d.zustand.waehrend = async () => {
        beiWiederholung.push(a.liste('nas:1').find((e) => e.pfad === 'B.md' && e.art === 'text')?.basisText);
      };
    };
    await a.geladen();
    await senden(a);
    expect(d.gesendet.map((g) => [g.was, g.basisText])).toEqual([
      ['A.md:eins', 'null'],
      ['verschieben:A.md', undefined],
      ['B.md:eins und zwei', 'null'],
    ]);
    expect(beiWiederholung).toEqual(['null']);
  });

  it('Überführt wird nur unter den Einträgen eines Tabs eines älteren Baus: ein anderer Tab und Einträge dieses Baus behalten ihre Basis', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const eintrag = (folge: number, geraet: string, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet, nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', ...e }) as AusgangEintrag;
    const eintraege = [
      eintrag(1, 'alt-1', { text: 'eins', basis: 'f0', basisText: 'null' }),
      // Ein anderer Tab desselben älteren Baus beruht zufällig auf demselben Text.
      eintrag(2, 'alt-2', { text: 'eins und zwei', basisText: 'eins' }),
      // Ein Tab dieses Baus: Seine Basis ist bestätigt, auch wenn sie gleich lautet.
      eintrag(3, 'neu-1', { text: 'eins und drei', basisText: 'eins', kette: 'k3', basisBestaetigt: true }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const a = ausgang(dienst().abrufen, speicher);
    await a.geladen();
    expect(a.liste('nas:1').map((e) => [e.text, e.basisText, e.basisBestaetigt])).toEqual([
      ['eins', 'null', true],
      ['eins und zwei', 'eins', true],
      ['eins und drei', 'eins', true],
    ]);
    const [erster, zweiter, dritter] = a.liste('nas:1');
    expect([zweiter.kette === erster.kette && !!erster.kette, dritter.kette]).toEqual([false, 'k3']);
  });

  it('Ein anderer Tab eines älteren Baus behält seine Basis, auch wenn er zuerst übernommen wird', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const eintrag = (folge: number, geraet: string, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet, nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', ...e }) as AusgangEintrag;
    const eintraege = [
      // Der andere Tab schrieb zuerst (anderswo) und wird deshalb zuerst übernommen.
      eintrag(1, 'alt-2', { pfad: 'C.md', text: 'drei', basisText: 'zwei' }),
      eintrag(2, 'alt-1', { text: 'eins', basis: 'f0', basisText: 'null' }),
      eintrag(3, 'alt-2', { text: 'eins und zwei', basisText: 'eins' }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const a = ausgang(dienst().abrufen, speicher);
    await a.geladen();
    expect(a.liste('nas:1').map((e) => [e.text, e.basisText])).toEqual([
      ['drei', 'zwei'],
      ['eins', 'null'],
      ['eins und zwei', 'eins'],
    ]);
  });

  it('Einträge mit dem Merkmal dieses Baus werden nie überführt, auch wenn ihre Basis dem offenen Text davor gleicht', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const eintrag = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'neu-0', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', basisBestaetigt: true, ...e }) as AusgangEintrag;
    const eintraege = [
      eintrag(1, { text: 'eins', basis: 'f0', basisText: 'null', kette: 'k1' }),
      eintrag(2, { art: 'umbau', umbau: { aktion: 'verschieben', ziel: 'B.md' }, basisBestaetigt: undefined }),
      // Der Dienst lieferte diesem Tab "eins" (von einem anderen Gerät): Die Basis ist bestätigt.
      eintrag(3, { pfad: 'B.md', text: 'eins und zwei', basisText: 'eins', kette: 'k2' }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const a = ausgang(dienst().abrufen, speicher, 'neu-1');
    await a.geladen();
    expect(a.liste('nas:1').map((e) => [e.pfad, e.art === 'umbau' ? '-' : e.basisText])).toEqual([
      ['A.md', 'null'],
      ['A.md', '-'],
      ['B.md', 'eins'],
    ]);
  });

  it('Älterer Bau, das Gerät läuft beim Übernehmen voll: der nächste Start überführt nach dem Tab, der schrieb', async () => {
    // Der erste Start legt nur den ersten Eintrag unter neuem Namen ab; Umbau und Text am neuen Ort bleiben unter altem,
    // die Überführung bleibt im Arbeitsspeicher. Der nächste Start findet zwei Namen, aber denselben Tab.
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', ...e }) as AusgangEintrag;
    const eintraege = [
      alt(1, { text: 'eins', basis: 'f0', basisText: 'null' }),
      alt(2, { art: 'umbau', umbau: { aktion: 'verschieben', ziel: 'B.md' } }),
      alt(3, { pfad: 'B.md', text: 'eins und zwei', basisText: 'eins' }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const ablegen = speicher.ausgang.schreiben;
    let platz = 1;
    speicher.ausgang = { ...speicher.ausgang, schreiben: (k, e) => (platz-- > 0 ? ablegen(k, e) : Promise.reject(new DOMException('voll', 'QuotaExceededError'))) };
    const d = dienst();
    d.zustand.ablehnen.add('A.md');
    const netz = { an: false };
    const abrufen: typeof fetch = async (eingabe, init) => {
      if (!netz.an) throw new TypeError('Netz aus');
      return d.abrufen(eingabe, init);
    };
    const erster = ausgang(abrufen, speicher, 'neu-1');
    await erster.geladen();
    expect((await speicher.ausgang.alle()).map((e) => [e.geraet, e.pfad, e.basisText]).sort()).toEqual([
      ['alt', 'A.md', undefined],
      ['alt', 'B.md', 'eins'],
      ['neu-1', 'A.md', 'null'],
    ]);
    erster.anhalten();
    laufend.delete('alt');
    const zweiter = ausgang(abrufen, speicher, 'neu-2');
    await zweiter.geladen();
    netz.an = true;
    await senden(zweiter);
    // "eins" lehnt der Dienst ab; am neuen Ort gilt deshalb weiter "null", und die Änderung kommt mit.
    expect(d.gesendet.map((g) => [g.was, g.basisText])).toEqual([
      ['A.md:eins', 'null'],
      ['verschieben:A.md', undefined],
      ['B.md:eins und zwei', 'null'],
    ]);
  });

  it.each([
    ['eingereiht', (a: Ausgang, t: ReturnType<typeof text>) => a.einreihen(t)],
    ['im Ausgang angehängt', (a: Ausgang, t: ReturnType<typeof text>) => a.umbauen('nas:1', (k) => k.anhaengen(t))],
  ])('Ein Text dieses Baus (%s) trägt das Merkmal: ein späterer Start überführt ihn nie', async (_wie, schreiben) => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const netz = { an: false };
    const abrufen: typeof fetch = async () => {
      if (!netz.an) throw new TypeError('Netz aus');
      return json({});
    };
    const t1 = ausgang(abrufen, speicher, 'tab-1');
    await t1.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    await umbauen(t1, 'A.md', { aktion: 'verschieben', ziel: 'B.md' });
    // Der Dienst lieferte "eins" von einem anderen Gerät: Die Basis am neuen Ort ist bestätigt. Derselbe Tab schreibt in
    // derselben Kette weiter; nur das Merkmal hält die Überführung ab.
    const kette = t1.liste('nas:1')[0].kette;
    await schreiben(t1, text('B.md', 'eins und zwei', { basisText: 'eins', kette }));
    t1.anhalten();
    const t2 = ausgang(abrufen, speicher, 'tab-2');
    await t2.geladen();
    expect(t2.liste('nas:1').map((e) => [e.pfad, e.art === 'umbau' ? '-' : e.basisText])).toEqual([
      ['A.md', 'null'],
      ['A.md', '-'],
      ['B.md', 'eins'],
    ]);
  });

  it('Eine Annahme vor dem Einreihen hebt die Basis nur, wenn die genannte Basis die des angenommenen Eintrags war', async () => {
    const d = dienst();
    const a = ausgang(d.abrufen);
    const { eintrag: auf } = await a.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    await senden(a);
    expect(a.liste('nas:1')).toEqual([]);
    const { eintrag: fremd } = await a.einreihen(text('A.md', 'anders und zwei', { basisText: 'anders' }), auf);
    expect(fremd.basisText).toBe('anders');
    await senden(a);
    const { eintrag: darauf } = await a.einreihen(text('A.md', 'eins und drei', { basis: 'f0', basisText: 'null' }), auf);
    expect([darauf.basisText, darauf.basis]).toEqual(['eins', undefined]);
  });

  it('Zwei Tabs, die ein früherer Bau unter einem Namen übernahm, trennt ihre Kette: der zweite behält seine Basis', async () => {
    // Tab 1 sandte "eins" ohne Antwort (der Dienst schrieb es) und tippte weiter; Tab 2 las "eins" vom Dienst und tippte
    // darauf. Ein Start eines früheren Baus übernahm beide unter seinem Namen, ohne den Tab festzuhalten.
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt-uebernommen', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', ...e }) as AusgangEintrag;
    const eintraege = [
      alt(1, { text: 'eins weiter', basisText: 'null', kette: 'k-tab1', offen: { kennung: 's-1', inhalt: { text: 'eins', basis_text: 'null' }, eintragText: 'eins' } }),
      alt(2, { text: 'eins und vier', basisText: 'eins', kette: 'k-tab2' }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const d = dienst();
    const a = ausgang(d.abrufen, speicher, 'neu-1');
    await a.geladen();
    expect(a.liste('nas:1').map((e) => [e.basisText, e.kette])).toEqual([
      ['null', 'k-tab1'],
      ['eins', 'k-tab2'],
    ]);
    await senden(a);
    // Ginge Tab 2 auf "eins weiter" hinaus, nähme der Dienst "weiter" als von ihm entfernt heraus.
    expect(d.gesendet.find((g) => g.was === 'A.md:eins und vier')?.basisText).toBe('eins');
  });

  it('Über eine Kopie hinweg trennt die Kette keine Tabs: auch derselbe Tab beginnt dort eine neue', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', ...e }) as AusgangEintrag;
    const eintraege = [
      alt(1, { text: 'eins', basis: 'f0', basisText: 'null', kette: 'k1' }),
      alt(2, { art: 'umbau', umbau: { aktion: 'kopieren', ziel: 'K.md' } }),
      alt(3, { pfad: 'K.md', text: 'eins, Kopie', basisText: 'eins', kette: 'k2' }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const a = ausgang(dienst().abrufen, speicher, 'neu-1');
    await a.geladen();
    const kopie = a.liste('nas:1').at(-1)!;
    expect([kopie.basisText, kopie.kopieVon]).toEqual(['null', 'k1']);
  });

  it('Zwei Einträge derselben Kette, beim Übernehmen zusammengefasst, behalten den Tab, der sie schrieb', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, e: Partial<AusgangEintrag>): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad: 'A.md', kette: 'k', ...e }) as AusgangEintrag;
    const eintraege = [
      alt(1, { text: 'eins', basis: 'f0', basisText: 'null' }),
      alt(2, { art: 'umbau', umbau: { aktion: 'verschieben', ziel: 'B.md' }, kette: undefined }),
      // Der frühere Bau nahm "eins" als Basis, bevor der Dienst antwortete.
      alt(3, { pfad: 'B.md', text: 'eins und zwei', basisText: 'eins' }),
      alt(4, { pfad: 'B.md', text: 'eins und zwei und drei', basisText: 'eins und zwei' }),
    ];
    for (const e of eintraege) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const d = dienst();
    d.zustand.ablehnen.add('A.md');
    const a = ausgang(d.abrufen, speicher, 'neu-1');
    await a.geladen();
    expect(a.liste('nas:1').map((e) => [e.pfad, e.ursprung])).toEqual([
      ['A.md', 'alt'],
      ['A.md', 'alt'],
      ['B.md', 'alt'],
    ]);
    await senden(a);
    // "eins" lehnt der Dienst ab; am neuen Ort gilt deshalb weiter "null", und alles Getippte kommt mit.
    expect(d.gesendet.find((g) => g.was.startsWith('B.md:'))).toEqual({ was: 'B.md:eins und zwei und drei', basisText: 'null' });
  });

  it('Ein anderer Tab kopiert und schreibt, ohne den offenen Text zu kennen: seine Basis bleibt', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const d = dienst();
    const netz = { an: false };
    const abrufen: typeof fetch = async (eingabe, init) => {
      if (!netz.an) throw new TypeError('Netz aus');
      return d.abrufen(eingabe, init);
    };
    const t1 = ausgang(abrufen, speicher, 'tab-1');
    await t1.einreihen(text('A.md', 'eins', { basis: 'f0', basisText: 'null' }));
    const t2 = ausgang(abrufen, speicher, 'tab-2');
    await t2.geladen();
    await umbauen(t2, 'A.md', { aktion: 'kopieren', ziel: 'K.md' });
    await t2.einreihen(text('K.md', 'null und Kopie', { basisText: 'null' }));
    t1.anhalten();
    t2.anhalten();
    netz.an = true;
    const t3 = ausgang(abrufen, speicher, 'tab-3');
    await t3.geladen();
    await senden(t3);
    expect(d.gesendet.map((g) => [g.was, g.basisText])).toEqual([
      ['A.md:eins', 'null'],
      ['kopieren:A.md', undefined],
      ['K.md:null und Kopie', 'null'],
    ]);
  });
});
