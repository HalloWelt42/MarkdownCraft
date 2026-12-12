/** Zugang für andere Programme: Schlüssel laden, anlegen, umbenennen und widerrufen über den Sync-Dienst. */
import { describe, expect, test } from 'vitest';
import { ZugaengeDienst, ZugaengeFehler, schluesselAus } from '../src/kern/zugaenge.svelte';
import { Ruhe } from '../src/kern/ruhe';
import { ZUGANG_LAMPE } from '../src/oberflaeche/dialoge/einstellungen/anbindungen';
import { NeueSchluessel } from '../src/oberflaeche/dialoge/einstellungen/neueSchluessel.svelte';
import { ANBINDUNG_TEXTE } from '../src/texte/kern';

const API = 'https://markdowncraft.test/api/v1';
const WEG = 'klartext-sync://localhost/api/v1';
const T = ANBINDUNG_TEXTE.zugang;

function json(daten: unknown, status = 200): Response {
  return new Response(JSON.stringify(daten), { status, headers: { 'Content-Type': 'application/json' } });
}

const ROH = {
  id: 'a1',
  name: 'Notizbuch',
  anfang: 'kt_Ab3xY',
  rechte: ['lesen', 'suchen'],
  bereiche: null,
  angelegt: '2026-12-04T10:00:00Z',
  zuletzt: null,
  zugriffe: 0,
  widerrufen: null,
};

function attrappe(schnittstelle = API) {
  const aufrufe: { pfad: string; methode: string; koerper: unknown }[] = [];
  let weg = false;
  let schluessel = [ROH];
  /** Meldung des Dienstes, solange er seine Schlüssel nicht lesen kann. */
  let sperre: string | null = null;
  const abrufen = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    if (weg) throw new TypeError('Failed to fetch');
    const pfad = String(eingabe).slice(schnittstelle.length);
    const methode = init?.method ?? 'GET';
    const koerper = init?.body ? JSON.parse(String(init.body)) : null;
    aufrufe.push({ pfad, methode, koerper });
    if (pfad === '/zugaenge/zustand') return json(sperre ? { bereit: false, meldung: sperre } : { bereit: true });
    if (sperre && pfad.startsWith('/zugaenge') && !pfad.startsWith('/zugaenge/protokoll')) return json({ art: 'unbekannt', meldung: sperre }, 503);
    if (pfad === '/zugaenge' && methode === 'GET') return json(schluessel);
    if (pfad === '/zugaenge' && methode === 'POST') {
      if (!koerper.name.trim()) return json({ art: 'ungueltiger_name', meldung: 'Gib dem Schlüssel einen Namen.' }, 400);
      const neu = { ...ROH, id: 'b2', name: koerper.name, rechte: koerper.rechte, bereiche: koerper.bereiche, anfang: 'kt_Neu12' };
      schluessel = [neu, ...schluessel];
      return json({ schluessel: neu, wert: 'kt_Neu12geheim' }, 201);
    }
    if (pfad === '/zugaenge/a1/umbenennen') return json({ ...ROH, name: koerper.name });
    if (pfad === '/zugaenge/a1/widerrufen') return json({ ...ROH, widerrufen: '2026-12-04T11:00:00Z' });
    if (pfad.startsWith('/zugaenge/protokoll')) return json([{ zeit: '2026-12-04T10:30:00Z', schluessel: 'a1', name: 'Notizbuch', vorgang: 'suchen', status: 200 }]);
    if (pfad === '/bereiche') return json([{ id: 'nas:2', speicher: 'nas', name: 'Projekte', fassung: 3 }, { id: 'cloud:1', speicher: 'cloud', name: 'Notizen', fassung: 1 }]);
    if (pfad === '/speicher') return json([{ id: 'cloud', name: 'Cloud' }, { id: 'nas', name: 'NAS' }]);
    return json({ art: 'nicht_gefunden', meldung: 'Gibt es nicht.' }, 404);
  }) as typeof fetch;
  return { abrufen, aufrufe, wegnehmen: () => (weg = true), sperren: (meldung: string | null) => (sperre = meldung) };
}

describe('Zugänge', () => {
  test('lädt Schlüssel, Bereiche samt Speicher und die letzten Zugriffe', async () => {
    const a = attrappe();
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: a.abrufen });
    await z.laden();
    expect(z.stand).toBe('bereit');
    expect(z.adresse).toBe(API);
    expect(z.liste.map((s) => [s.name, s.rechte, s.bereiche])).toEqual([['Notizbuch', ['lesen', 'suchen'], null]]);
    expect(z.bereiche).toEqual([
      { id: 'cloud:1', name: 'Notizen', speicher: 'Cloud' },
      { id: 'nas:2', name: 'Projekte', speicher: 'NAS' },
    ]);
    expect(z.protokoll[0]).toMatchObject({ name: 'Notizbuch', vorgang: 'suchen', status: 200, pfad: null });
    expect(a.aufrufe.some((x) => x.pfad === '/zugaenge/protokoll?anzahl=20')).toBe(true);
  });

  test('in der App geht es über den Weg der App, die Adresse für Programme bleibt die echte', async () => {
    const a = attrappe(WEG);
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API, weg: { schnittstelle: WEG, abrufen: a.abrufen } }) });
    await z.laden();
    expect(z.stand).toBe('bereit');
    expect(z.adresse).toBe(API);
  });

  test('anlegen gibt den Wert genau einmal zurück und merkt ihn nicht', async () => {
    const a = attrappe();
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: a.abrufen });
    await z.laden();
    const { schluessel, wert } = await z.anlegen('Skript', ['lesen'], ['nas:2']);
    expect(wert).toBe('kt_Neu12geheim');
    expect(schluessel.bereiche).toEqual(['nas:2']);
    expect(a.aufrufe.at(-1)?.koerper).toEqual({ name: 'Skript', rechte: ['lesen'], bereiche: ['nas:2'] });
    expect(z.liste.map((s) => s.name)).toEqual(['Skript', 'Notizbuch']);
    expect(JSON.stringify(z.liste)).not.toContain('geheim');
    await z.laden();
    expect(JSON.stringify(z.liste)).not.toContain('geheim');
  });

  test('Fehler kommen mit der Meldung des Dienstes oder mit Folge', async () => {
    const a = attrappe();
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: a.abrufen });
    await z.laden();
    await expect(z.anlegen('  ', ['lesen'], null)).rejects.toThrow('Gib dem Schlüssel einen Namen.');
    a.wegnehmen();
    const fehler = await z.anlegen('Skript', ['lesen'], null).catch((f: unknown) => f);
    expect(fehler).toBeInstanceOf(ZugaengeFehler);
    expect((fehler as ZugaengeFehler).message).toBe(`${T.fehler.keineVerbindung} ${T.fehler.anlegen}`);
    expect(z.stand).toBe('getrennt');
  });

  test('umbenennen und widerrufen; widerrufene stehen am Ende und bleiben sichtbar', async () => {
    const a = attrappe();
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: a.abrufen });
    await z.laden();
    await z.anlegen('Skript', ['schreiben'], null);
    await z.umbenennen('a1', 'Abgleich');
    expect(z.liste.find((s) => s.id === 'a1')?.name).toBe('Abgleich');
    await z.widerrufen('a1');
    expect(z.liste.map((s) => [s.id, !!s.widerrufen])).toEqual([['b2', false], ['a1', true]]);
  });

  test('eine Änderung während des Ladens geht nicht an eine ältere Liste verloren', async () => {
    // Der Dienst beantwortet die erste Abfrage der Liste erst, nachdem das Widerrufen durch ist, mit dem Stand davor.
    let widerrufen: string | null = null;
    let freigeben = () => {};
    const gehalten = new Promise<void>((r) => (freigeben = r));
    let listen = 0;
    const abrufen = (async (eingabe: RequestInfo | URL) => {
      const pfad = String(eingabe).slice(API.length);
      if (pfad === '/zugaenge') {
        const stand = [{ ...ROH, widerrufen }];
        if (++listen === 2) await gehalten;
        return json(stand);
      }
      if (pfad === '/zugaenge/a1/widerrufen') {
        widerrufen = '2026-12-04T11:00:00Z';
        return json({ ...ROH, widerrufen });
      }
      if (pfad.startsWith('/zugaenge/protokoll') || pfad === '/bereiche' || pfad === '/speicher') return json([]);
      if (pfad === '/zugaenge/zustand') return json({ bereit: true });
      return json({}, 404);
    }) as typeof fetch;
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen });
    await z.laden();
    const laeuft = z.laden();
    await z.widerrufen('a1');
    freigeben();
    await laeuft;
    expect(z.liste[0].widerrufen).not.toBeNull();
    expect(listen).toBe(3);
  });

  test('ohne Sync-Dienst und ohne Verbindung', async () => {
    const ohne = new ZugaengeDienst({ anbindung: async () => null });
    await ohne.laden();
    expect(ohne.stand).toBe('fehlt');
    const a = attrappe();
    a.wegnehmen();
    const getrennt = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: a.abrufen });
    await getrennt.laden();
    expect(getrennt.stand).toBe('getrennt');
  });

  test('gesperrt, solange der Dienst seine Schlüssel nicht lesen kann', async () => {
    const MELDUNG = 'Die Schlüssel für andere Programme lassen sich nicht lesen. Sie liegen in /daten/zugang/schluessel.json.';
    const a = attrappe();
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: a.abrufen });
    await z.laden();
    expect(z.liste).toHaveLength(1);
    a.sperren(MELDUNG);
    await z.laden();
    expect(z.stand).toBe('gesperrt');
    expect(z.meldung).toBe(MELDUNG);
    expect(z.liste).toEqual([]);
    expect(z.protokoll).toEqual([]);
    // Anlegen geht nicht, die Antwort sagt warum
    await expect(z.anlegen('Skript', ['lesen'], null)).rejects.toThrow(MELDUNG);
    // In Ordnung gebracht: beim nächsten Laden wieder bereit
    a.sperren(null);
    await z.laden();
    expect(z.stand).toBe('bereit');
    expect(z.meldung).toBeNull();
    expect(z.liste).toHaveLength(1);
  });

  test('wird der Dienst bei offener Karte gesperrt, zeigt die Karte das nach der nächsten Änderung', async () => {
    const MELDUNG = 'Die Schlüssel für andere Programme lassen sich nicht lesen. Sie liegen in /daten/zugang/schluessel.json.';
    const a = attrappe();
    const z = new ZugaengeDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: a.abrufen });
    await z.laden();
    expect(z.stand).toBe('bereit');
    a.sperren(MELDUNG);
    for (const aenderung of [() => z.anlegen('Skript', ['lesen'], null), () => z.umbenennen('a1', 'Neu'), () => z.widerrufen('a1')]) {
      await expect(aenderung()).rejects.toThrow(MELDUNG);
      // Die Lampe steht nicht mehr auf "Bereit", die Liste nicht mehr da, die Meldung sagt, wo die Datei liegt.
      expect(z.stand).toBe('gesperrt');
      expect(z.meldung).toBe(MELDUNG);
      expect(z.liste).toEqual([]);
      a.sperren(null);
      await z.laden();
      expect(z.stand).toBe('bereit');
      a.sperren(MELDUNG);
    }
  });

  test('Lampe und Text für jeden Stand außer beim Laden', () => {
    // Beim Laden steht statt der Lampe "Schlüssel werden geladen": Für diesen Stand gibt es weder Farbe noch Text.
    const staende = ['fehlt', 'getrennt', 'gesperrt', 'bereit'] as const;
    expect(Object.keys(T.lampe)).toEqual(staende);
    expect(Object.keys(ZUGANG_LAMPE)).toEqual(staende);
    for (const stand of staende) expect(T.lampe[stand]).toBeTruthy();
    expect(staende.map((stand) => ZUGANG_LAMPE[stand])).toEqual(['grau', 'rot', 'gelb', 'gruen']);
  });

  test('liest Rohdaten vorsichtig', () => {
    const s = schluesselAus({ id: 1, name: 'x', rechte: ['lesen', 'fliegen'], bereiche: 'kaputt', angelegt: 'kein Datum' });
    expect(s).toMatchObject({ id: '1', rechte: ['lesen'], bereiche: null, zuletzt: null, zugriffe: 0, widerrufen: null });
    expect(s.angelegt.getTime()).toBe(0);
  });
});

describe('Wert eines neuen Schlüssels', () => {
  test('bleibt stehen, bis er kopiert ist oder mit Fertig weggeht', () => {
    const n = new NeueSchluessel(new Ruhe());
    n.zeigen('a1', 'Skript', 'kt_eins');
    // Hilfe, Rückfrage, anderer Tab, Einstellungen zu: Die Karte geht zu, der nicht kopierte Wert bleibt.
    n.karteZu();
    expect(n.liste.map((x) => x.wert)).toEqual(['kt_eins']);
    // Ein zweiter Schlüssel verdrängt den ersten nicht; der neueste steht oben.
    n.zeigen('b2', 'Notizbuch', 'kt_zwei');
    expect(n.liste.map((x) => x.wert)).toEqual(['kt_zwei', 'kt_eins']);
    n.kopiert('b2');
    expect(n.liste.map((x) => x.wert)).toEqual(['kt_zwei', 'kt_eins']);
    n.karteZu();
    expect(n.liste.map((x) => x.wert)).toEqual(['kt_eins']);
    n.fertig('a1');
    expect(n.liste).toEqual([]);
  });

  test('solange ein Wert nicht kopiert ist, lädt die App nicht von selbst neu', () => {
    let jetzt = 0;
    const ruhe = new Ruhe(() => jetzt, 1000);
    jetzt = 5000;
    const n = new NeueSchluessel(ruhe);
    expect(ruhe.ruhig()).toBe(true);
    n.zeigen('a1', 'Skript', 'kt_eins');
    expect(ruhe.ruhig()).toBe(false);
    // Die Taste "Neue Version" lädt trotzdem: Das entscheidet die Person selbst.
    expect(ruhe.ruhig({ eingabeEgal: true })).toBe(true);
    n.kopiert('a1');
    expect(ruhe.ruhig()).toBe(true);
  });
});
