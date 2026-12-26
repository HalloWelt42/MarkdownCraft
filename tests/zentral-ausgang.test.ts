/**
 * Ausgang und Ereignisstrom der Ablage "zentral" ohne echten Dienst: hängende Einträge, Tabs mit gemeinsamer
 * Datenbank, stiller Ereignisstrom, Anzeige für den Datenkern.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { ablehnungVon, Ausgang, type GeraeteSperren, type NeuerEintrag } from '../src/ablage/zentral-ausgang';
import { SyncDienst } from '../src/ablage/zentral-dienst';
import { ZentralAnschluss, ZentralArbeitsbereich } from '../src/ablage/zentral';
import { arbeitsspeicherZwischenspeicher, dateiSchluessel, type ZentralZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';
import { ausgangVon } from '../src/ablage/ausgang-anzeige';
import type { SseRueckrufe } from '../src/ablage/sse';
import { OrdnerArbeitsbereich, FAEHIGKEITEN_ORDNER } from '../src/ablage/gemeinsam';
import { adressenAttrappe, attrappe } from './ablage-attrappe';
import { warteBis } from './zentral-hilfe';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });

/** Dienst, der Texte annimmt; einzelne Pfade antworten mit festen Fehlern. */
function dienstAttrappe(fehler: Record<string, () => Response> = {}): { abrufen: typeof fetch; gesendet: string[] } {
  const gesendet: string[] = [];
  const abrufen: typeof fetch = async (eingabe, init) => {
    const pfad = new URL(String(eingabe)).searchParams.get('pfad') ?? '';
    if (fehler[pfad]) return fehler[pfad]();
    const { text } = JSON.parse(String(init?.body)) as { text: string };
    gesendet.push(pfad);
    return json({ fassung: `f-${pfad}-${text.length}`, text, zusammengefuehrt: false, bereich_fassung: 1 });
  };
  return { abrufen, gesendet };
}

const angehalten: { anhalten(): void }[] = [];
afterEach(() => {
  for (const a of angehalten.splice(0)) a.anhalten();
});

function ausgang(geraet: string, abrufen: typeof fetch, speicher: ZentralZwischenspeicher, sperren: GeraeteSperren | null = null): Ausgang {
  const a = new Ausgang({
    dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet, abrufen }),
    speicher,
    sperren,
    wiederholenAbMs: 60_000,
    wiederholenBisMs: 60_000,
  });
  angehalten.push(a);
  return a;
}

/** Sperren wie Web Locks: gehalten, solange der Tab läuft. */
function sperrenAttrappe(): GeraeteSperren {
  const gehalten = new Set<string>();
  return {
    halten(geraet) {
      gehalten.add(geraet);
      return () => gehalten.delete(geraet);
    },
    async uebernehmen(geraet, arbeit) {
      if (gehalten.has(geraet)) return false;
      gehalten.add(geraet);
      try {
        await arbeit();
      } finally {
        gehalten.delete(geraet);
      }
      return true;
    },
  };
}

describe('Ausgang', () => {
  it('ein Eintrag, den der Dienst gerade nicht annimmt, hält die übrigen nicht auf', async () => {
    const d = dienstAttrappe({ 'hakt.md': () => json({ art: 'unbekannt', meldung: 'Fehler im Dienst' }, 500) });
    const a = ausgang('g', d.abrufen, arbeitsspeicherZwischenspeicher());
    await a.einreihen({ bereich: 'nas:1', pfad: 'hakt.md', art: 'text', text: 'a' });
    await a.einreihen({ bereich: 'nas:1', pfad: 'gut.md', art: 'text', text: 'b' });
    await a.allesSenden();
    expect(d.gesendet).toEqual(['gut.md']);
    expect(a.liste().map((e) => e.pfad)).toEqual(['hakt.md']);
  });

  it('ohne Verbindung hört das Senden beim ersten Eintrag auf', async () => {
    let versuche = 0;
    const a = ausgang('g', async () => (versuche++, Promise.reject(new TypeError('Netz weg'))), arbeitsspeicherZwischenspeicher());
    await a.einreihen({ bereich: 'nas:1', pfad: 'eins.md', art: 'text', text: 'a' });
    await a.einreihen({ bereich: 'nas:1', pfad: 'zwei.md', art: 'text', text: 'b' });
    await a.allesSenden();
    expect(versuche).toBe(1);
    expect(a.liste()).toHaveLength(2);
  });

  it('"zu groß" vom Proxy ist endgültig: der Eintrag bleibt mit dem Text als abgelehnt im Gerät', async () => {
    const d = dienstAttrappe({ 'gross.md': () => new Response('Request Entity Too Large', { status: 413 }) });
    const a = ausgang('g', d.abrufen, arbeitsspeicherZwischenspeicher());
    await a.einreihen({ bereich: 'nas:1', pfad: 'gross.md', art: 'text', text: 'x' });
    const r = await a.senden('nas:1', 'gross.md');
    expect(r).toEqual({ art: 'zusammenstoss', zusammenstoss: { art: 'abgelehnt', pfad: 'gross.md', fehler: 'zu_gross' } });
    expect(a.liste().map((e) => [e.text, e.zusammenstoss?.art])).toEqual([['x', 'abgelehnt']]);
  });

  it('"zu groß" vom Dienst ist endgültig: einmal gesendet, nie wiederholt, Grenze und Größe kommen mit, der Text bleibt', async () => {
    let versuche = 0;
    const d = dienstAttrappe({
      'gross.md': () => (versuche++, json({ art: 'zu_gross', meldung: 'zu groß', pfad: 'gross.md', grenze: 1048, groesse: 2000 }, 413)),
    });
    const speicher = arbeitsspeicherZwischenspeicher();
    const a = ausgang('g', d.abrufen, speicher);
    await a.einreihen({ bereich: 'nas:1', pfad: 'gross.md', art: 'text', text: 'x'.repeat(2000) });
    const r = await a.senden('nas:1', 'gross.md');
    expect(r).toMatchObject({ art: 'zusammenstoss', zusammenstoss: { art: 'abgelehnt', fehler: 'zu_gross', angaben: { grenze: 1048, groesse: 2000 } } });
    await a.allesSenden();
    a.jetztVersuchen();
    await a.allesSenden();
    expect(versuche).toBe(1);
    // Der Text liegt nur hier: Er bleibt im Gerät, bis neuer Text kommt.
    expect((await speicher.ausgang.alle()).map((e) => e.text?.length)).toEqual([2000]);
    expect(ablehnungVon(a.liste()[0])).toEqual({ art: 'zu_gross', pfad: 'gross.md', angaben: { grenze: 1048, groesse: 2000 } });
  });

  it('Cloud voll: 507 ablage_voll geht einmal hinaus, bei einer Seite wie bei einer neuen; 500 unbekannt immer wieder', async () => {
    // Antworten, wie der Dienst sie gibt (dienst/tests/test_api.py): mit der Behebung und davor.
    const voll = () => json({ art: 'ablage_voll', meldung: 'Der Speicher der Cloud ist voll (Kein Platz mehr), deshalb ist die Änderung nicht gespeichert.', pfad: 'a.md' }, 507);
    const bisher = () => json({ art: 'unbekannt', meldung: 'Die Cloud meldet einen Fehler (Kein Platz mehr).', pfad: 'a.md' }, 500);
    const versuche = async (antwort: () => Response, nurAnlegen: boolean) => {
      let n = 0;
      const abrufen: typeof fetch = async () => (n++, antwort());
      const a = new Ausgang({ dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen }), speicher: arbeitsspeicherZwischenspeicher(), sperren: null, wiederholenAbMs: 5, wiederholenBisMs: 5 });
      angehalten.push(a);
      await a.einreihen({ bereich: 'nas:1', pfad: 'a.md', art: 'text', text: 'x\n', ...(nurAnlegen ? { nurAnlegen: true, vorgang: { id: 'v', art: 'seite' as const, titel: 'a' } } : {}) });
      for (let i = 0; i < 10; i++) {
        a.jetztVersuchen();
        await a.allesSenden();
        await new Promise((weiter) => setTimeout(weiter, 10));
      }
      return { versuche: n, zusammenstoss: a.liste()[0]?.zusammenstoss?.art };
    };
    expect(await versuche(voll, false)).toEqual({ versuche: 1, zusammenstoss: 'abgelehnt' });
    expect(await versuche(voll, true)).toEqual({ versuche: 1, zusammenstoss: 'abgelehnt' });
    expect((await versuche(bisher, false)).versuche).toBeGreaterThan(5);
    expect((await versuche(bisher, true)).versuche).toBeGreaterThan(5);
  });

  it('"Bereich weg" verwirft nichts: der Eintrag bleibt im Gerät, bis der Bereich wieder da ist', async () => {
    let weg = true;
    const d = dienstAttrappe({ 'seite.md': () => json({ art: 'bereich_weg', meldung: 'Den Bereich gibt es hier nicht mehr' }, 410) });
    const abrufen: typeof fetch = (eingabe, init) => (weg ? d.abrufen(eingabe, init) : dienstAttrappe().abrufen(eingabe, init));
    const speicher = arbeitsspeicherZwischenspeicher();
    const a = ausgang('g', abrufen, speicher);
    await a.einreihen({ bereich: 'nas:1', pfad: 'seite.md', art: 'text', text: 'ungesendet' });
    expect(await a.senden('nas:1', 'seite.md')).toEqual({ art: 'wartet' });
    expect(a.liste().map((e) => e.text)).toEqual(['ungesendet']);
    expect((await speicher.ausgang.alle()).map((e) => e.text)).toEqual(['ungesendet']);
    weg = false;
    expect((await a.senden('nas:1', 'seite.md')).art).toBe('gesendet');
    expect(a.liste()).toEqual([]);
  });

  it('Tabs teilen die Datenbank, aber nie ihre Einträge; verwaiste übernimmt der nächste Start', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const sperren = sperrenAttrappe();
    const ohneNetz: typeof fetch = async () => Promise.reject(new TypeError('Netz weg'));
    const tabA = ausgang('a', ohneNetz, speicher, sperren);
    await tabA.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'von A', basisText: 'alt' });

    // B startet, während A läuft: A's Eintrag bleibt A's.
    const tabB = ausgang('b', ohneNetz, speicher, sperren);
    await tabB.geladen();
    expect(tabB.liste()).toEqual([]);
    await tabB.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'von B', basisText: 'alt' });
    expect((await speicher.ausgang.alle()).map((e) => [e.geraet, e.text]).sort()).toEqual([
      ['a', 'von A'],
      ['b', 'von B'],
    ]);

    // A schließt ohne Verbindung; der nächste Start übernimmt nur A's Eintrag, B läuft noch.
    tabA.anhalten();
    const d = dienstAttrappe();
    const tabC = ausgang('c', d.abrufen, speicher, sperren);
    await tabC.geladen();
    expect(tabC.liste()).toMatchObject([{ pfad: 'x.md', text: 'von A', basisText: 'alt', geraet: 'c' }]);
    expect((await speicher.ausgang.alle()).map((e) => e.geraet).sort()).toEqual(['b', 'c']);
    await tabC.allesSenden();
    expect(d.gesendet).toEqual(['x.md']);
    expect((await speicher.ausgang.alle()).map((e) => e.geraet)).toEqual(['b']);
    expect(tabB.liste().map((e) => e.text)).toEqual(['von B']);
  });
});

/** Körper eines Textes beim Senden, wie er beim Dienst ankommt. */
type TextKoerper = {
  text: string;
  basis?: string;
  basis_text?: string;
  nur_anlegen?: boolean;
  nur_auf_basis?: boolean;
  umzug_folgen?: boolean;
  sendung?: string;
};

describe('Sendungen ohne Antwort', () => {
  /** Leitung, die je Anfrage eine Antwort aus `antworten` nimmt; `undefined` heißt: keine Antwort, nie. */
  function leitung(antworten: ((k: TextKoerper) => Response | Promise<Response> | undefined)[]) {
    const koerper: TextKoerper[] = [];
    const abrufen: typeof fetch = async (eingabe, init) => {
      if ((init?.method ?? 'GET') === 'GET') return new Response('vom Dienst', { headers: { 'X-Klartext-Fassung': 'f-dienst' } });
      const k = JSON.parse(String(init?.body)) as TextKoerper;
      koerper.push(k);
      const antwort = antworten.shift()?.(k);
      if (antwort === undefined) return new Promise<Response>(() => undefined);
      return antwort;
    };
    return { abrufen, koerper };
  }
  const angenommen = (k: TextKoerper) => json({ fassung: `f-${k.text.length}`, text: k.text, zusammengefuehrt: false, bereich_fassung: 1 });
  const abgerissen = (): Promise<Response> => Promise.reject(new TypeError('Verbindung riss ab'));

  it('die Sendung liegt im Gerät, bevor sie hinausgeht', async () => {
    // Wie IndexedDB legt der Speicher eine Kopie ab. Ohne sie sähe die Leitung über den gemeinsamen Gegenstand auch eine
    // Sendung, die erst nach dem Senden dauerhaft abgelegt wird; ein Neuladen dazwischen fände sie nicht.
    const speicher = arbeitsspeicherZwischenspeicher();
    const ablegen = speicher.ausgang.schreiben;
    speicher.ausgang.schreiben = (schluessel, e) => ablegen(schluessel, structuredClone(e));
    const imGeraet: (string | undefined)[] = [];
    const abrufen: typeof fetch = async (_eingabe, init) => {
      imGeraet.push((await speicher.ausgang.alle())[0]?.offen?.kennung);
      const k = JSON.parse(String(init?.body)) as TextKoerper;
      imGeraet.push(k.sendung);
      return angenommen(k);
    };
    const a = ausgang('g', abrufen, speicher);
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'a' });
    expect((await a.senden('nas:1', 'x.md')).art).toBe('gesendet');
    expect(imGeraet[0]).toBeDefined();
    expect(imGeraet[1]).toBe(imGeraet[0]);
    expect(await speicher.ausgang.alle()).toEqual([]);
  });

  it('ein neu geladener Tab wiederholt sie zuerst; Weitergeschriebenes beruht danach auf ihr', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const sperren = sperrenAttrappe();
    const alt = leitung([() => undefined]);
    const tabA = ausgang('a', alt.abrufen, speicher, sperren);
    await tabA.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'eins\n', basisText: 'alt\n' });
    void tabA.senden('nas:1', 'x.md');
    await warteBis(() => alt.koerper.length === 1);
    await tabA.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'eins\nzwei\n' });
    tabA.anhalten();

    const neu = leitung([angenommen, angenommen]);
    const tabB = ausgang('b', neu.abrufen, speicher, sperren);
    await tabB.geladen();
    await tabB.allesSenden();
    expect(neu.koerper.map((k) => [k.text, k.basis_text])).toEqual([
      ['eins\n', 'alt\n'],
      ['eins\nzwei\n', 'eins\n'],
    ]);
    expect(neu.koerper[0].sendung).toBe(alt.koerper[0].sendung);
    expect(neu.koerper[1].sendung).not.toBe(alt.koerper[0].sendung);
    expect(tabB.liste()).toEqual([]);
  });

  it('nach einer Antwort gilt sie nicht mehr: das nächste Senden ist eine neue Sendung', async () => {
    const l = leitung([angenommen, angenommen]);
    const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'a' });
    await a.senden('nas:1', 'x.md');
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'ab', basisText: 'a' });
    await a.senden('nas:1', 'x.md');
    expect(l.koerper.map((k) => k.text)).toEqual(['a', 'ab']);
    expect(l.koerper[1].sendung).not.toBe(l.koerper[0].sendung);
  });

  it('eine endgültig abgewiesene Wiederholung verwirft nichts, was danach kam', async () => {
    const l = leitung([abgerissen, () => json({ art: 'ablage_voll', meldung: 'voll' }, 413), angenommen]);
    const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'groß', basisText: '' });
    expect((await a.senden('nas:1', 'x.md')).art).toBe('wartet');
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'klein' });
    await a.allesSenden();
    expect(l.koerper.map((k) => k.text)).toEqual(['groß', 'groß', 'klein']);
    expect(a.liste()).toEqual([]);
  });

  describe('endgültig abgewiesene Wiederholung: gemeldet wird nur, was wirklich nicht gespeichert ist', () => {
    const zuGross = () => json({ art: 'zu_gross', meldung: 'Die Datei ist größer als 1 MB und wurde nicht gespeichert.', grenze: 1048576 }, 413);

    /** Sendet "groß" ohne Antwort, schreibt "klein" weiter und sendet dann alles; liefert Körper und Meldungen. */
    async function ueberholt(antworten: ((k: TextKoerper) => Response | Promise<Response> | undefined)[]) {
      const l = leitung([abgerissen, ...antworten]);
      const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
      const gemeldet: { text?: string; art: string }[] = [];
      a.beiAenderung((m) => gemeldet.push({ text: m.eintrag?.text, art: m.ergebnis.art }));
      await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'groß', basis: 'f-0', basisText: '' });
      expect((await a.senden('nas:1', 'x.md')).art).toBe('wartet');
      await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'klein' });
      await a.allesSenden();
      return { a, l, gemeldet };
    }

    it('ist der Text weitergeschrieben, geht er gleich auf der alten Basis hinaus; kein Fehler wird gemeldet', async () => {
      const { a, l, gemeldet } = await ueberholt([zuGross, angenommen]);
      expect(l.koerper.map((k) => [k.text, k.basis, k.basis_text])).toEqual([
        ['groß', 'f-0', ''],
        ['groß', 'f-0', ''],
        ['klein', 'f-0', ''],
      ]);
      expect(l.koerper[2].sendung).not.toBe(l.koerper[0].sendung);
      expect(gemeldet.map((m) => m.art)).toEqual(['wartet', 'gesendet']);
      expect(a.liste()).toEqual([]);
    });

    it('scheitert der neuere Text ebenso, wird genau seine Ablehnung gemeldet, und er bleibt im Gerät', async () => {
      const { a, l, gemeldet } = await ueberholt([zuGross, zuGross]);
      expect(l.koerper.map((k) => k.text)).toEqual(['groß', 'groß', 'klein']);
      expect(gemeldet.filter((m) => m.art === 'zusammenstoss')).toEqual([{ text: 'klein', art: 'zusammenstoss' }]);
      expect(a.liste().map((e) => [e.text, e.zusammenstoss?.art])).toEqual([['klein', 'abgelehnt']]);
    });

    it('ohne Neueres ist die Abweisung eine Ablehnung der Seite, der Text bleibt', async () => {
      const l = leitung([abgerissen, zuGross]);
      const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
      const gemeldet: string[] = [];
      a.beiAenderung((m) => gemeldet.push(m.ergebnis.art));
      await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'groß', basis: 'f-0', basisText: '' });
      expect((await a.senden('nas:1', 'x.md')).art).toBe('wartet');
      await a.allesSenden();
      expect(l.koerper.map((k) => k.text)).toEqual(['groß', 'groß']);
      expect(gemeldet).toEqual(['wartet', 'zusammenstoss']);
      expect(a.liste().map((e) => [e.text, e.zusammenstoss?.art])).toEqual([['groß', 'abgelehnt']]);
    });
  });

  it.each([
    ['der Proxy verlangt eine Anmeldung', () => new Response('{"detail":"Anmeldung nötig"}', { status: 401, headers: { 'Content-Type': 'application/json' } })],
    ['die App leitet an eine andere Adresse (421)', () => json({ art: 'abgebrochen', meldung: 'anderes_ziel' }, 421)],
  ])('was sicher nie beim Dienst ankam, wird nicht wiederholt: %s', async (_fall, abgewiesen) => {
    const l = leitung([abgewiesen, angenommen]);
    const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'a', basisText: '' });
    expect((await a.senden('nas:1', 'x.md')).art).toBe('wartet');
    expect(a.liste()[0].offen).toBeUndefined();
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.md', art: 'text', text: 'ab' });
    await a.allesSenden();
    expect(l.koerper.map((k) => [k.text, k.basis_text])).toEqual([
      ['a', ''],
      ['ab', ''],
    ]);
    expect(a.liste()).toEqual([]);
  });

  it('Kommentare einer inzwischen umgezogenen Seite: die Wiederholung folgt dem Umzug wie das erste Senden, Neueres beruht auf dem Stand am neuen Ort', async () => {
    // Der Dienst schrieb den Kommentar, dann zog die Seite um. Die Wiederholung trägt `umzug_folgen` wie das
    // erste Senden, der Dienst meldet den Stand am neuen Ort (`pfad`), ohne noch einmal zu schreiben.
    const alt = '.klartext/kommentare/A.md.json';
    const neuerOrt = '.klartext/kommentare/B.md.json';
    const amNeuenOrt = (k: TextKoerper) => json({ pfad: neuerOrt, fassung: `f-b-${k.text.length}`, text: k.text, zusammengefuehrt: false, bereich_fassung: 2 });
    const l = leitung([abgerissen, amNeuenOrt, amNeuenOrt]);
    const speicher = arbeitsspeicherZwischenspeicher();
    const a = ausgang('g', l.abrufen, speicher);
    await a.einreihen({ bereich: 'nas:1', pfad: alt, art: 'text', text: 'k1', basis: 'f-0', basisText: 'k0' });
    expect((await a.senden('nas:1', alt)).art).toBe('wartet');
    await a.einreihen({ bereich: 'nas:1', pfad: alt, art: 'text', text: 'k1 k2' });
    await a.allesSenden();
    expect(l.koerper.map((k) => [k.text, k.basis, k.basis_text, k.umzug_folgen])).toEqual([
      ['k1', 'f-0', 'k0', true],
      ['k1', 'f-0', 'k0', true],
      ['k1 k2', 'f-b-2', 'k1', true],
    ]);
    expect(l.koerper[1].sendung).toBe(l.koerper[0].sendung);
    expect(l.koerper[2].sendung).not.toBe(l.koerper[0].sendung);
    expect(a.liste()).toEqual([]);
    expect(await speicher.stand.lesen(dateiSchluessel('nas:1', neuerOrt))).toMatchObject({ pfad: neuerOrt, etag: 'f-b-5', text: 'k1 k2' });
  });

  it('eigenes Zusammenführen: Steht die Basis der Wiederholung nicht mehr, führt das Gerät mit dem Stand zusammen', async () => {
    const konflikt = () => json({ art: 'konflikt', meldung: 'Basis weg' }, 409);
    const l = leitung([abgerissen, konflikt, konflikt, angenommen]);
    const a = new Ausgang({
      dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen: l.abrufen }),
      speicher: arbeitsspeicherZwischenspeicher(),
      sperren: null,
      wiederholenAbMs: 60_000,
      zusammenfuehrer: () => (_basis, eigen, fremd) => `${fremd} + ${eigen}`,
    });
    angehalten.push(a);
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.json', art: 'text', text: 'eigen', basis: 'f-0', basisText: 'basis' });
    expect((await a.senden('nas:1', 'x.json')).art).toBe('wartet');
    await a.allesSenden();
    // Wiederholung, dann wie jedes Senden: erst auf der Basis, dann mit dem gelesenen Stand zusammengeführt.
    expect(l.koerper.map((k) => [k.text, k.basis_text, k.nur_auf_basis])).toEqual([
      ['eigen', 'basis', true],
      ['eigen', 'basis', true],
      ['eigen', 'basis', true],
      ['vom Dienst + eigen', 'vom Dienst', true],
    ]);
    expect(l.koerper[1].sendung).toBe(l.koerper[0].sendung);
    expect(new Set(l.koerper.map((k) => k.sendung)).size).toBe(3);
    expect(a.liste()).toEqual([]);
  });

  it('eigenes Zusammenführen: Kam die Antwort auf den zusammengeführten Stand nicht, gilt nach der Wiederholung der Eintrag als gesendet', async () => {
    // Die Sendung trägt den zusammengeführten Text, deckt aber den Text des Eintrags; danach bleibt nichts zu senden, was
    // das Fremde wieder herausnähme.
    const konflikt = () => json({ art: 'konflikt', meldung: 'Basis weg' }, 409);
    const l = leitung([konflikt, abgerissen, angenommen]);
    const a = new Ausgang({
      dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen: l.abrufen }),
      speicher: arbeitsspeicherZwischenspeicher(),
      sperren: null,
      wiederholenAbMs: 60_000,
      zusammenfuehrer: () => (_basis, eigen, fremd) => `${fremd} + ${eigen}`,
    });
    angehalten.push(a);
    await a.einreihen({ bereich: 'nas:1', pfad: 'x.json', art: 'text', text: 'eigen', basis: 'f-0', basisText: 'basis' });
    expect((await a.senden('nas:1', 'x.json')).art).toBe('wartet');
    expect(a.liste()[0].offen).toMatchObject({ inhalt: { text: 'vom Dienst + eigen' }, eintragText: 'eigen' });
    await a.allesSenden();
    expect(l.koerper.map((k) => k.text)).toEqual(['eigen', 'vom Dienst + eigen', 'vom Dienst + eigen']);
    expect(l.koerper[2].sendung).toBe(l.koerper[1].sendung);
    expect(a.liste()).toEqual([]);
  });

  it('kommt während einer Anfrage Neueres, liegt die nächste Sendung am neuen Stand des Eintrags, im Gerät wie in der Datenbank', async () => {
    // Weitertippen ersetzt den Eintrag, während die Wiederholung unterwegs ist. Danach geht der Eintrag wie jeder andere
    // hinaus (eigenes Zusammenführen, die Basis steht nicht mehr), noch mit dem Stand von vorher. Seine neue Sendung
    // gehört an den Eintrag, wie er jetzt ist: Am alten Stand abgelegt, fehlte nach einem Neuladen das Weitergetippte,
    // und der Eintrag im Arbeitsspeicher hielte noch die beantwortete Sendung.
    const speicher = arbeitsspeicherZwischenspeicher();
    const ablegen = speicher.ausgang.schreiben;
    speicher.ausgang.schreiben = (schluessel, e) => ablegen(schluessel, structuredClone(e));
    const sperren = sperrenAttrappe();
    const zusammenfuehrer = () => (_basis: string, eigen: string, fremd: string) => `${fremd} + ${eigen}`;
    let tabA: Ausgang | undefined;
    const weitergetippt = async () => {
      await tabA?.einreihen({ bereich: 'nas:1', pfad: 'x.json', art: 'text', text: 'eigen 2' });
      return json({ art: 'konflikt', meldung: 'Basis weg' }, 409);
    };
    const alt = leitung([abgerissen, weitergetippt, abgerissen]);
    tabA = new Ausgang({
      dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'a', abrufen: alt.abrufen }),
      speicher,
      sperren,
      wiederholenAbMs: 60_000,
      zusammenfuehrer,
    });
    angehalten.push(tabA);
    await tabA.einreihen({ bereich: 'nas:1', pfad: 'x.json', art: 'text', text: 'eigen', basis: 'f-0', basisText: 'basis' });
    expect((await tabA.senden('nas:1', 'x.json')).art).toBe('wartet');
    await tabA.allesSenden();
    expect(alt.koerper.map((k) => k.text)).toEqual(['eigen', 'eigen', 'eigen']);
    const neueSendung = alt.koerper[2].sendung;
    expect(neueSendung).not.toBe(alt.koerper[0].sendung);
    expect(tabA.liste()).toMatchObject([{ text: 'eigen 2', offen: { kennung: neueSendung, eintragText: 'eigen' } }]);
    expect(await speicher.ausgang.alle()).toMatchObject([{ text: 'eigen 2', offen: { kennung: neueSendung } }]);

    // Neu geladen: Der neue Tab wiederholt die letzte Sendung und schickt dann das Weitergetippte.
    tabA.anhalten();
    const neu = leitung([angenommen, angenommen]);
    const tabB = new Ausgang({
      dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'b', abrufen: neu.abrufen }),
      speicher,
      sperren,
      wiederholenAbMs: 60_000,
      zusammenfuehrer,
    });
    angehalten.push(tabB);
    await tabB.geladen();
    await tabB.allesSenden();
    expect(neu.koerper.map((k) => [k.text, k.sendung === neueSendung])).toEqual([
      ['eigen', true],
      ['eigen 2', false],
    ]);
    expect(tabB.liste()).toEqual([]);
  });
});

describe('Jeder Aufrufer bekommt die Antwort auf seinen Stand', () => {
  /** Antworten des Dienstes: angenommen, zu groß (endgültig abgewiesen), Fehler im Dienst (später noch einmal). */
  const ANTWORTEN = {
    angenommen: (k: TextKoerper) => json({ fassung: `f-${k.text}`, text: k.text, zusammengefuehrt: false, bereich_fassung: 1 }),
    zuGross: () => json({ art: 'ablage_voll', meldung: 'Zu groß' }, 507),
    fehlerImDienst: () => json({ art: 'unbekannt', meldung: 'Fehler im Dienst' }, 500),
  };
  /** Endgültig abgelehnt: Der Eintrag bleibt als Zusammenstoß im Gerät. */
  const ABGELEHNT = { art: 'zusammenstoss', zusammenstoss: { art: 'abgelehnt', fehler: 'ablage_voll' } };

  /** Leitung, deren Antworten der Test je Anfrage freigibt. */
  function aufAbruf() {
    const anfragen: { pfad: string; k: TextKoerper; antworten(art?: keyof typeof ANTWORTEN): void }[] = [];
    const abrufen: typeof fetch = (eingabe, init) =>
      new Promise<Response>((ok) => {
        const pfad = new URL(String(eingabe)).searchParams.get('pfad') ?? '';
        const k = JSON.parse(String(init?.body)) as TextKoerper;
        anfragen.push({ pfad, k, antworten: (art = 'angenommen') => ok(ANTWORTEN[art](k)) });
      });
    return { abrufen, anfragen };
  }
  const text = (pfad: string, t: string, basis: { basis?: string; basisText?: string } = {}) => ({ bereich: 'nas:1', pfad, art: 'text' as const, text: t, ...basis });
  const reihen = async (a: Ausgang, neu: NeuerEintrag) => (await a.einreihen(neu)).eintrag;

  it('kommt während des Sendens Neueres, bekommt jeder Aufrufer die Antwort auf seinen eigenen Stand', async () => {
    const l = aufAbruf();
    const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
    const erstes = a.eintragSenden(await reihen(a, text('x.md', 'eins', { basis: 'f-alt', basisText: 'alt' })));
    await warteBis(() => l.anfragen.length === 1);
    const zweites = a.eintragSenden(await reihen(a, text('x.md', 'zwei', { basisText: 'eins' })));
    l.anfragen[0].antworten();
    await warteBis(() => l.anfragen.length === 2);
    expect(l.anfragen[1].k).toMatchObject({ text: 'zwei', basis: 'f-eins', basis_text: 'eins' });
    l.anfragen[1].antworten();
    expect(await erstes).toMatchObject({ art: 'gesendet', gesendet: { text: 'eins' }, text: { text: 'eins' } });
    expect(await zweites).toMatchObject({ art: 'gesendet', gesendet: { text: 'zwei' }, text: { text: 'zwei' } });
  });

  it('löst Neueres einen Stand ab, bevor er hinausging, teilt sein Aufrufer die Antwort des Neueren', async () => {
    const l = aufAbruf();
    const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
    void a.eintragSenden(await reihen(a, text('andere.md', 'andere')));
    await warteBis(() => l.anfragen.length === 1);
    // Die Seite wartet hinter der anderen; inzwischen kommt Neueres, das zu groß ist.
    const erstes = a.eintragSenden(await reihen(a, text('x.md', 'eins', { basis: 'f-alt', basisText: 'alt' })));
    const zweites = a.eintragSenden(await reihen(a, text('x.md', 'eins und viel mehr', { basisText: 'eins' })));
    l.anfragen[0].antworten();
    await warteBis(() => l.anfragen.length === 2);
    expect(l.anfragen[1].k).toMatchObject({ text: 'eins und viel mehr', basis: 'f-alt', basis_text: 'alt' });
    l.anfragen[1].antworten('zuGross');
    // Vom ersten Stand kam nichts an: Er ging nur als Teil des abgewiesenen hinaus.
    expect(await erstes).toMatchObject(ABGELEHNT);
    expect(await zweites).toMatchObject(ABGELEHNT);
    expect(l.anfragen.map((x) => x.pfad)).toEqual(['andere.md', 'x.md']);
  });

  it('eine Wiederholung löst nichts ab: Wer auf Neueres wartet, bekommt nicht die Antwort auf den älteren Text', async () => {
    const l = aufAbruf();
    const a = ausgang('g', l.abrufen, arbeitsspeicherZwischenspeicher());
    const erstes = a.eintragSenden(await reihen(a, text('x.md', 'eins', { basis: 'f-alt', basisText: 'alt' })));
    await warteBis(() => l.anfragen.length === 1);
    // Während "eins" unterwegs ist, kommt zweimal Neueres; der Dienst hat gerade einen Fehler, "eins" bleibt offen.
    const zweites = a.eintragSenden(await reihen(a, text('x.md', 'zwei', { basisText: 'eins' })));
    const drittes = a.eintragSenden(await reihen(a, text('x.md', 'drei, zu groß', { basisText: 'zwei' })));
    l.anfragen[0].antworten('fehlerImDienst');
    // Der nächste Durchgang wiederholt "eins" mit seiner Kennung und schickt danach "drei", das abgewiesen wird.
    await warteBis(() => l.anfragen.length === 2);
    expect(l.anfragen[1].k).toMatchObject({ text: 'eins', sendung: l.anfragen[0].k.sendung });
    l.anfragen[1].antworten();
    await warteBis(() => l.anfragen.length === 3);
    expect(l.anfragen[2].k).toMatchObject({ text: 'drei, zu groß', basis_text: 'eins' });
    l.anfragen[2].antworten('zuGross');
    expect((await erstes).art).toBe('wartet');
    // "zwei" ging nur als Teil von "drei" hinaus: abgewiesen wie dieses, auch wenn "eins" inzwischen angenommen ist.
    expect(await zweites).toMatchObject(ABGELEHNT);
    expect(await drittes).toMatchObject(ABGELEHNT);
  });
});

describe('Ereignisstrom', () => {
  it('ein stiller Strom gilt nach der Frist als abgerissen und verbindet neu', async () => {
    const geoeffnet: SseRueckrufe[] = [];
    const anschluss = new ZentralAnschluss({
      anbindung: { schnittstelle: 'http://d/api/v1' },
      abrufen: async () => Promise.reject(new TypeError('nicht gebraucht')),
      zwischenspeicher: arbeitsspeicherZwischenspeicher(),
      sse: (_adresse, r) => {
        geoeffnet.push(r);
        queueMicrotask(() => r.offen());
        return { schliessen() {} };
      },
      ausgang: { sperren: null },
      wiederverbindenAbMs: 10,
      // Reichlich Abstand zu den Herzschlägen alle 20 ms: unter Last (volle Testreihe) kamen sie sonst zu spät
      stilleBisMs: 200,
    });
    angehalten.push(anschluss);
    const bereich = new ZentralArbeitsbereich(anschluss, { id: 'nas:1', speicher: 'nas', name: 'Test', fassung: 0 }, 0);
    angehalten.push({ anhalten: () => bereich.schliessen() });
    const zustaende: string[] = [];
    anschluss.dienst.beiVerbindung((z) => zustaende.push(z));
    bereich.ueberwachen(() => undefined);
    await warteBis(() => geoeffnet.length >= 2, 2000, 5);
    expect(zustaende.slice(0, 3)).toEqual(['verbunden', 'getrennt', 'verbunden']);
    // Herzschläge halten den Strom offen.
    const vorher = geoeffnet.length;
    const zuletzt = geoeffnet[geoeffnet.length - 1];
    for (let i = 0; i < 4; i++) {
      await new Promise((ok) => setTimeout(ok, 20));
      zuletzt.nachricht({ ereignis: 'herzschlag', daten: '{"fassung":0}' });
    }
    expect(geoeffnet.length).toBe(vorher);
  });
});

describe('Ereignisstrom: Bereich verschwindet', () => {
  function aufbau(abrufen: typeof fetch) {
    const geoeffnet: SseRueckrufe[] = [];
    const anschluss = new ZentralAnschluss({
      anbindung: { schnittstelle: 'http://d/api/v1' },
      abrufen,
      zwischenspeicher: arbeitsspeicherZwischenspeicher(),
      sse: (_adresse, r) => {
        geoeffnet.push(r);
        return { schliessen() {} };
      },
      ausgang: { sperren: null },
      wiederverbindenAbMs: 10,
      wiederverbindenBisMs: 10,
    });
    angehalten.push(anschluss);
    const bereich = new ZentralArbeitsbereich(anschluss, { id: 'nas:1', speicher: 'nas', name: 'Notizen', fassung: 0 }, 0);
    angehalten.push({ anhalten: () => bereich.schliessen() });
    const gemeldet: unknown[] = [];
    bereich.beiVerschwinden((info) => gemeldet.push(info));
    bereich.ueberwachen(() => undefined);
    return { anschluss, bereich, geoeffnet, gemeldet };
  }

  it('"bereich_entfernt" im Strom meldet einmal mit den ungesendeten Änderungen und verbindet nicht neu', async () => {
    const { anschluss, geoeffnet, gemeldet } = aufbau(async () => Promise.reject(new TypeError('weg')));
    await anschluss.ausgang.einreihen({ bereich: 'nas:1', pfad: 'a.md', art: 'text', text: 'ungesendet' });
    await warteBis(() => geoeffnet.length === 1, 2000, 5);
    geoeffnet[0].offen();
    geoeffnet[0].nachricht({ ereignis: 'bereich_entfernt', daten: '{"name":"Notizen","geraet":"anderes","von_aussen":false}' });
    geoeffnet[0].fehler();
    await new Promise((ok) => setTimeout(ok, 50));
    expect(gemeldet).toEqual([{ name: 'Notizen', imPapierkorb: true, ungesendet: 1 }]);
    expect(geoeffnet).toHaveLength(1);
    expect(anschluss.ausgang.liste('nas:1')).toHaveLength(1);
  });

  it('nach wiederholtem Abriss prüft das Verzeichnis; nur ein erreichbarer Speicher ohne den Bereich heißt weg', async () => {
    let speicherDa = false;
    let baumWeg = false;
    const abrufen: typeof fetch = async (eingabe) => {
      const weg = new URL(String(eingabe)).pathname;
      if (weg.endsWith('/speicher')) return json([{ id: 'nas', name: 'NAS', erreichbar: speicherDa, meldung: '' }]);
      if (weg.endsWith('/bereiche')) return json([]);
      if (weg.endsWith('/baum')) return baumWeg ? json({ art: 'bereich_weg', meldung: 'weg' }, 410) : json([]);
      if (weg.endsWith('/papierkorb')) return json([{ id: '1', speicher: 'nas', name: 'Notizen', geloescht: 1, ort: '/nas/x' }]);
      return json({}, 404);
    };
    const { geoeffnet, gemeldet } = aufbau(abrufen);
    for (let i = 0; i < 3; i++) {
      await warteBis(() => geoeffnet.length === i + 1, 2000, 5);
      geoeffnet[i].fehler();
    }
    await new Promise((ok) => setTimeout(ok, 30));
    expect(gemeldet).toEqual([]); // Speicher nicht erreichbar: das Fehlen sagt nichts
    speicherDa = true;
    await warteBis(() => geoeffnet.length === 4, 2000, 5);
    geoeffnet[3].fehler();
    await new Promise((ok) => setTimeout(ok, 30));
    expect(gemeldet).toEqual([]); // fehlt nur in der Liste, der Dienst kennt ihn noch: kein Schließen
    baumWeg = true;
    await warteBis(() => geoeffnet.length === 5, 2000, 5);
    geoeffnet[4].fehler();
    await warteBis(() => gemeldet.length === 1, 2000, 5);
    expect(gemeldet).toEqual([{ name: 'Notizen', imPapierkorb: true, ungesendet: 0 }]);
  });
});

describe('Ausgangsanzeige für den Datenkern', () => {
  it('nur Bereiche mit Ausgang haben eine; lokale Ordner nicht', async () => {
    const fs = await attrappe({ 'a.md': 'x' }).bereit();
    const lokal = new OrdnerArbeitsbereich({
      id: 'l',
      name: 'Lokal',
      art: 'browser-speicher',
      wurzel: fs.wurzel,
      faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null,
      uhr: () => fs.uhr.jetzt,
      adressen: adressenAttrappe(),
    });
    expect(ausgangVon(lokal)).toBeNull();
    expect(ausgangVon(null)).toBeNull();
    const anschluss = new ZentralAnschluss({
      anbindung: { schnittstelle: 'http://d/api/v1' },
      abrufen: async () => Promise.reject(new TypeError('weg')),
      zwischenspeicher: arbeitsspeicherZwischenspeicher(),
      sse: () => ({ schliessen() {} }),
      ausgang: { sperren: null },
    });
    angehalten.push(anschluss);
    const zentral = new ZentralArbeitsbereich(anschluss, { id: 'nas:1', speicher: 'nas', name: 'Z', fassung: 0 }, 0);
    expect(ausgangVon(zentral)).toBe(zentral);
    zentral.schliessen();
    lokal.schliessen();
  });
});
