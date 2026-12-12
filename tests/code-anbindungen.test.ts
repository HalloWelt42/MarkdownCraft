/** Anbindungen über den Sync-Dienst: Zustand, Prüfen, Code ausführen und Anzeige der Karten. */
import { describe, expect, test, vi } from 'vitest';
import { AnbindungenDienst, AnbindungsFehler, laufAus, lampeVon } from '../src/kern/anbindungen.svelte';
import { kartenLampe, pruefZeit, anbindungSymbol } from '../src/oberflaeche/dialoge/einstellungen/anbindungen';
import { ANBINDUNG_TEXTE } from '../src/texte/kern';

const API = 'https://markdowncraft.test/api/v1';

interface Dienst {
  bereit: boolean;
  erreichbar: boolean;
  weg: boolean;
  ausfuehren: (koerper: { code: string; sprache: string }) => Response;
  aufrufe: { adresse: string; methode: string }[];
}

function json(daten: unknown, status = 200): Response {
  return new Response(JSON.stringify(daten), { status, headers: { 'Content-Type': 'application/json' } });
}

function attrappe(): Dienst & { abrufen: typeof fetch } {
  const d: Dienst = {
    bereit: true,
    erreichbar: true,
    weg: false,
    ausfuehren: () => json({ ausgabe: 'Hallo\n', hinweise: '', fehler: null, fehlerzeile: null, gekuerzt: false, zeitueberschreitung: false, laufzeit_ms: 42 }),
    aufrufe: [],
  };
  const zustand = () => ({
    id: 'codesandbox',
    name: 'CodeSandbox',
    eingerichtet: true,
    erreichbar: d.erreichbar,
    bereit: d.bereit,
    adresse: 'https://codesandbox.test',
    letzte_pruefung: '2026-12-02T10:15:00+01:00',
    meldung: d.bereit ? 'Bereit für python, javascript, php.' : 'MarkdownCraft darf die Sandbox noch nicht nutzen.',
  });
  const abrufen = (async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    const adresse = String(eingabe);
    const methode = init?.method ?? 'GET';
    d.aufrufe.push({ adresse, methode });
    if (init?.signal?.aborted) throw new DOMException('abgebrochen', 'AbortError');
    if (d.weg) throw new TypeError('Failed to fetch');
    const pfad = adresse.slice(API.length);
    if (pfad === '/anbindungen') return json([zustand()]);
    if (pfad === '/anbindungen/codesandbox/pruefen' && methode === 'POST') return json(zustand());
    if (pfad === '/anbindungen/codesandbox/sprachen') {
      return d.bereit ? json([{ sprache: 'python', fassungen: [] }, { sprache: 'javascript', fassungen: [] }, { sprache: 'php', fassungen: ['8.5'] }]) : json({ art: 'keine_berechtigung', meldung: 'nein' }, 403);
    }
    if (pfad === '/anbindungen/codesandbox/ausfuehren') return d.ausfuehren(JSON.parse(String(init?.body)));
    return json({ art: 'nicht_gefunden', meldung: 'Gibt es nicht.' }, 404);
  }) as typeof fetch;
  return Object.assign(d, { abrufen });
}

function dienstMit(d: ReturnType<typeof attrappe>, weiter: Partial<ConstructorParameters<typeof AnbindungenDienst>[0]> = {}) {
  return new AnbindungenDienst({ anbindung: async () => ({ schnittstelle: API }), abrufen: d.abrufen, fenster: undefined, ...weiter });
}

describe('Anbindungen aus dem Sync-Dienst', () => {
  test('ohne Sync-Dienst gibt es nichts und keinen Codelauf', async () => {
    const abrufen = vi.fn();
    const a = new AnbindungenDienst({ anbindung: async () => null, abrufen: abrufen as unknown as typeof fetch, fenster: undefined });
    expect(a.codeAusfuehren()).toBeUndefined();
    await a.starten();
    expect(a.dienst).toBe('fehlt');
    expect(a.liste).toEqual([]);
    expect(a.codeAusfuehren()).toBeUndefined();
    expect(abrufen).not.toHaveBeenCalled();
  });

  test('bereit: Zustand, Sprachen und Codelauf', async () => {
    const d = attrappe();
    const a = dienstMit(d);
    await a.starten();
    expect(a.dienst).toBe('verbunden');
    const c = a.nach('codesandbox')!;
    expect(c).toMatchObject({ eingerichtet: true, erreichbar: true, bereit: true, adresse: 'https://codesandbox.test' });
    expect(c.letztePruefung?.toISOString()).toBe('2026-12-02T09:15:00.000Z');
    expect(a.sprachen).toEqual(['python', 'javascript', 'php']);
    const code = a.codeAusfuehren();
    expect(code?.sprachen()).toEqual(['python', 'javascript', 'php']);
    expect(a.codeAusfuehren()).toBe(code);
    const lauf = await code!.ausfuehren('python', 'print("Hallo")');
    expect(lauf).toEqual({ ausgabe: 'Hallo\n', hinweise: '', fehler: null, fehlerzeile: null, gekuerzt: false, zeitueberschreitung: false, laufzeitMs: 42 });
    expect(d.aufrufe.at(-1)).toEqual({ adresse: `${API}/anbindungen/codesandbox/ausfuehren`, methode: 'POST' });
  });

  test('nicht freigegeben: kein Codelauf, Lampe gelb', async () => {
    const d = attrappe();
    d.bereit = false;
    const a = dienstMit(d);
    await a.starten();
    expect(a.sprachen).toEqual([]);
    expect(a.codeAusfuehren()).toBeUndefined();
    expect(lampeVon(a.nach('codesandbox')!)).toBe('gelb');
  });

  test('Fehler des Dienstes kommen als verständliche Meldung, danach wird der Zustand neu gelesen', async () => {
    const d = attrappe();
    const a = dienstMit(d);
    await a.starten();
    d.bereit = false;
    d.ausfuehren = () => json({ art: 'keine_berechtigung', meldung: 'MarkdownCraft darf die Sandbox noch nicht nutzen. MarkdownCraft in der CodeSandbox unter Sandbox für Apps freigeben.' }, 403);
    const fehler = await a.ausfuehren('python', 'x').catch((f: unknown) => f);
    expect(fehler).toBeInstanceOf(AnbindungsFehler);
    expect((fehler as AnbindungsFehler).status).toBe(403);
    expect((fehler as Error).message).toContain('unter Sandbox für Apps freigeben');
    await vi.waitFor(() => expect(a.codeAusfuehren()).toBeUndefined());
  });

  test('besetzt und Fehler ohne Meldung', async () => {
    const d = attrappe();
    const a = dienstMit(d);
    await a.starten();
    d.ausfuehren = () => json({ art: 'konflikt', meldung: 'Es läuft schon ein Lauf von MarkdownCraft.' }, 429);
    await expect(a.ausfuehren('php', '<?php echo 1;')).rejects.toThrow('Es läuft schon ein Lauf');
    d.ausfuehren = () => new Response('kaputt', { status: 500 });
    await expect(a.ausfuehren('php', '1')).rejects.toThrow(ANBINDUNG_TEXTE.dienstFehler(500));
  });

  test('Abbruch reicht den AbortError durch, ohne Verbindung heißt getrennt', async () => {
    const d = attrappe();
    const a = dienstMit(d);
    await a.starten();
    const steuerung = new AbortController();
    steuerung.abort();
    await expect(a.ausfuehren('python', '1', steuerung.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(a.dienst).toBe('verbunden');
    d.weg = true;
    await expect(a.ausfuehren('python', '1')).rejects.toThrow(ANBINDUNG_TEXTE.keineVerbindung);
    expect(a.dienst).toBe('getrennt');
    expect(a.codeAusfuehren()).toBeUndefined();
  });

  test('Prüfen auf Wunsch fragt den Dienst sofort', async () => {
    const d = attrappe();
    const a = dienstMit(d);
    await a.starten();
    d.erreichbar = false;
    d.bereit = false;
    const pruefung = a.pruefen('codesandbox');
    expect(a.prueft).toEqual(['codesandbox']);
    await pruefung;
    expect(a.prueft).toEqual([]);
    expect(d.aufrufe.some((x) => x.methode === 'POST' && x.adresse.endsWith('/codesandbox/pruefen'))).toBe(true);
    expect(lampeVon(a.nach('codesandbox')!)).toBe('rot');
    expect(a.sprachen).toEqual([]);
  });

  test('regelmäßig und bei Fensterfokus, mit Ruhezeit', async () => {
    vi.useFakeTimers();
    try {
      const d = attrappe();
      let jetzt = 0;
      const a = dienstMit(d, { fenster: window, taktMs: 1000, ruheMs: 5000, jetzt: () => jetzt });
      await a.starten();
      const listen = () => d.aufrufe.filter((x) => x.adresse.endsWith('/anbindungen')).length;
      expect(listen()).toBe(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(listen()).toBe(2);
      window.dispatchEvent(new Event('focus'));
      expect(listen()).toBe(2);
      jetzt = 10_000;
      window.dispatchEvent(new Event('focus'));
      await vi.waitFor(() => expect(listen()).toBe(3));
      a.stoppen();
      await vi.advanceTimersByTimeAsync(5000);
      expect(listen()).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  test('Lauf aus der Antwort, fehlende Felder mit Vorgaben', () => {
    expect(laufAus({ ausgabe: 'a', fehler: 'Fehler', fehlerzeile: 3 })).toEqual({
      ausgabe: 'a', hinweise: '', fehler: 'Fehler', fehlerzeile: 3, gekuerzt: false, zeitueberschreitung: false, laufzeitMs: 0,
    });
  });
});

describe('Einrichtungskarten', () => {
  const zustand = { id: 'codesandbox', name: 'CodeSandbox', eingerichtet: true, erreichbar: true, bereit: true, adresse: '', letztePruefung: null, meldung: '', extern: false, karten: null };

  test('Lampe grün, gelb, rot, grau', () => {
    expect(lampeVon(zustand)).toBe('gruen');
    expect(lampeVon({ ...zustand, bereit: false })).toBe('gelb');
    expect(lampeVon({ ...zustand, erreichbar: false, bereit: false })).toBe('rot');
    expect(lampeVon({ ...zustand, eingerichtet: false })).toBe('grau');
    expect(kartenLampe(zustand, true)).toBe('rot');
    expect(kartenLampe({ ...zustand, eingerichtet: false }, true)).toBe('grau');
    for (const farbe of ['gruen', 'gelb', 'rot', 'grau'] as const) expect(ANBINDUNG_TEXTE.lampe[farbe]).toBeTruthy();
  });

  test('Zeit der Prüfung und Symbol', () => {
    const jetzt = new Date(2026, 11, 2, 18, 0, 0);
    expect(pruefZeit(null, jetzt)).toBeNull();
    expect(pruefZeit(new Date(2026, 11, 2, 9, 5, 7), jetzt)).toBe('09:05:07');
    expect(pruefZeit(new Date(2026, 10, 30, 9, 5), jetzt)).toBe('30.11.2026, 09:05');
    expect(anbindungSymbol('codesandbox')).toBe('fa-solid fa-terminal');
    expect(anbindungSymbol('neu')).toBe('fa-solid fa-plug');
  });
});
