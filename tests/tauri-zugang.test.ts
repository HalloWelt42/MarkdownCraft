/**
 * Verbindung der Desktop-App mit der Cloud ohne Tauri: Weg über das eigene Schema (Wegmarke beim Schreiben, Rümpfe
 * als ArrayBuffer), Ereignisströme über den Kanal der App, Zentral-Anschluss und Anbindungen auf diesem Weg und die
 * Steuerung des Zugangs (Koppeln mit Code, Adressen zur Laufzeit, ruhige Bitte um Verbindung, nie nach eigenem
 * Trennen). Das Koppeln beim Proxy selbst (Weg aus seiner Abweisung, Fehlerarten, Trennen) prüft `cargo test`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { anbindungAus, appKern, appWeg, sseUeberApp, wegVon, type AppKern, type AppStromStueck } from '../src/ablage/anbindung';
import type { SseNachricht } from '../src/ablage/sse';
import { ZentralAnschluss } from '../src/ablage/zentral';
import { arbeitsspeicherZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';
import { AnbindungenDienst } from '../src/kern/anbindungen.svelte';
import { zugang, ZugangSteuerung, zugangFehlerAus, ZUGANG_EREIGNIS, type ZugangStand } from '../src/oberflaeche/tauri/zugang.svelte';
import { ANBINDUNG_TEXTE } from '../src/texte/kern';
import { TAURI_TEXTE } from '../src/texte/tauri';

interface Abruf {
  adresse: string;
  init: RequestInit;
}

/** Attrappe der App: Schema-Adresse wie unter macOS, Aufrufe und Kanäle werden mitgeschrieben. */
class Kern implements AppKern {
  aufrufe: { befehl: string; argumente?: Record<string, unknown> }[] = [];
  abrufe: Abruf[] = [];
  kanaele: ((n: AppStromStueck) => void)[] = [];
  naechsteId = 7;
  schemaAdresse = (schema: string) => `${schema}://localhost/`;
  async aufrufen<T>(befehl: string, argumente?: Record<string, unknown>): Promise<T> {
    this.aufrufe.push({ befehl, argumente });
    if (befehl === 'sync_wegmarke') return 'marke-1' as T;
    if (befehl === 'sync_ereignisse_oeffnen') return this.naechsteId as T;
    return undefined as T;
  }
  async kanal<T>(empfangen: (n: T) => void): Promise<unknown> {
    this.kanaele.push(empfangen as (n: AppStromStueck) => void);
    return { kanal: this.kanaele.length };
  }
  abrufen: typeof fetch = async (eingabe, init = {}) => {
    this.abrufe.push({ adresse: String(eingabe), init });
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
}

const ruhe = () => new Promise((r) => setTimeout(r, 0));

describe('Weg über das Schema der App', () => {
  it('nur in der App, mit der Adresse des Schemas statt des Dienstes', () => {
    expect(appKern({})).toBeNull();
    expect(appKern({ __TAURI_INTERNALS__: { convertFileSrc: (_p: string, s: string) => `http://${s}.localhost/` } })?.schemaAdresse('klartext-sync')).toBe(
      'http://klartext-sync.localhost/',
    );
    expect(anbindungAus({ syncDienst: 'https://s.test' }, 'https://s.test', null)).toEqual({ schnittstelle: 'https://s.test/api/v1' });
    const a = anbindungAus({ syncDienst: 'https://s.test/' }, 'https://s.test', new Kern());
    expect(a?.schnittstelle).toBe('https://s.test/api/v1');
    expect(a && wegVon(a).schnittstelle).toBe('klartext-sync://localhost/api/v1');
    expect(wegVon({ schnittstelle: 'https://s.test/api/v1' })).toEqual({ schnittstelle: 'https://s.test/api/v1' });
  });

  it('Lesen ohne, Schreiben mit Wegmarke; Rümpfe als ArrayBuffer; die Marke wird einmal geholt', async () => {
    const kern = new Kern();
    const weg = appWeg(kern, 'https://s.test');
    await weg.abrufen!('klartext-sync://localhost/api/v1/zustand', { cache: 'no-store' });
    expect(new Headers(kern.abrufe[0].init.headers).has('X-Klartext-Weg')).toBe(false);
    expect(new Headers(kern.abrufe[0].init.headers).get('X-Klartext-Ziel'), 'jede Anfrage nennt ihren Dienst').toBe('https://s.test');
    expect(kern.abrufe[0].init.cache).toBe('no-store');
    await weg.abrufen!('klartext-sync://localhost/api/v1/bereiche/b/datei?pfad=a.png', {
      method: 'PUT',
      headers: { 'X-Klartext-Geraet': 'g1' },
      body: new Blob([new Uint8Array([1, 2, 3])]),
    });
    await weg.abrufen!('klartext-sync://localhost/api/v1/bereiche/b/ordner', { method: 'POST', body: '{"pfad":"x"}' });
    const put = kern.abrufe[1].init;
    const kopf = new Headers(put.headers);
    expect(kopf.get('X-Klartext-Weg')).toBe('marke-1');
    expect(kopf.get('X-Klartext-Geraet')).toBe('g1');
    expect(kopf.get('X-Klartext-Ziel')).toBe('https://s.test');
    expect(put.body).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(put.body as ArrayBuffer)]).toEqual([1, 2, 3]);
    expect(kern.abrufe[2].init.body).toBe('{"pfad":"x"}');
    expect(kern.aufrufe.filter((a) => a.befehl === 'sync_wegmarke')).toHaveLength(1);
  });

  it('Ereignisse über den Kanal: Pfad unter /api/v1, Stücke zerlegt, Ende als Fehler, Schließen ohne Fehler', async () => {
    const kern = new Kern();
    const oeffnen = sseUeberApp(kern, 'klartext-sync://localhost', 'https://s.test');
    const nachrichten: SseNachricht[] = [];
    const lauf = { offen: 0, fehler: 0 };
    const rueckrufe = { offen: () => lauf.offen++, nachricht: (n: SseNachricht) => nachrichten.push(n), fehler: () => lauf.fehler++ };
    oeffnen('klartext-sync://localhost/api/v1/bereiche/b/ereignisse?seit=3', rueckrufe);
    await ruhe();
    expect(kern.aufrufe.at(-1)).toEqual({ befehl: 'sync_ereignisse_oeffnen', argumente: { pfad: '/api/v1/bereiche/b/ereignisse?seit=3', ziel: 'https://s.test', kanal: { kanal: 1 } } });
    const senden = kern.kanaele[0];
    senden({ art: 'offen' });
    senden({ art: 'daten', text: 'event: herzschlag\ndata: {}\n\ndata: {"pfad":' });
    senden({ art: 'daten', text: '"Ä.md"}\n\n' });
    senden({ art: 'ende' });
    expect(lauf).toEqual({ offen: 1, fehler: 1 });
    expect(nachrichten).toEqual([
      { ereignis: 'herzschlag', daten: '{}', id: undefined },
      { ereignis: 'message', daten: '{"pfad":"Ä.md"}', id: undefined },
    ]);
    // Vom Aufrufer geschlossen: Rust bekommt das Schließen, kein Fehler, spätere Stücke zählen nicht.
    const zweiter = oeffnen('klartext-sync://localhost/api/v1/bereiche/b/ereignisse', rueckrufe);
    await ruhe();
    zweiter.schliessen();
    kern.kanaele[1]({ art: 'daten', text: 'data: spät\n\n' });
    expect(kern.aufrufe.at(-1)).toEqual({ befehl: 'sync_ereignisse_schliessen', argumente: { id: 7 } });
    expect(lauf.fehler).toBe(1);
    expect(nachrichten).toHaveLength(2);
    oeffnen('https://fremd.test/api/v1/x', rueckrufe);
    await ruhe();
    expect(lauf.fehler).toBe(2);
  });

  it('Zentral-Anschluss und Anbindungen nehmen den Weg der Anbindung', async () => {
    const kern = new Kern();
    const anbindung = anbindungAus({ syncDienst: 'https://s.test' }, 'https://s.test', kern)!;
    const anschluss = new ZentralAnschluss({ anbindung, zwischenspeicher: arbeitsspeicherZwischenspeicher() });
    expect(anschluss.dienst.schnittstelle).toBe('klartext-sync://localhost/api/v1');
    expect(anschluss.sse).toBe(anbindung.weg?.sse);
    await anschluss.dienst.zustand();
    expect(kern.abrufe.at(-1)?.adresse).toBe('klartext-sync://localhost/api/v1/zustand');
    const dienst = new AnbindungenDienst({ anbindung: async () => anbindung });
    await dienst.starten();
    dienst.stoppen();
    expect(kern.abrufe.at(-1)?.adresse).toBe('klartext-sync://localhost/api/v1/anbindungen');
    expect(dienst.dienst).toBe('verbunden');
  });

  it('ohne Sync-Dienst beim Start fragen die Anbindungen nach einer später eingetragenen Adresse', async () => {
    const kern = new Kern();
    let anbindung: ReturnType<typeof anbindungAus> = null;
    const dienst = new AnbindungenDienst({ anbindung: async () => anbindung });
    await dienst.starten();
    expect(dienst.dienst).toBe('fehlt');
    anbindung = anbindungAus({ syncDienst: 'https://s.test' }, 'https://s.test', kern);
    await dienst.auffrischen();
    dienst.stoppen();
    expect(dienst.dienst).toBe('verbunden');
    expect(kern.abrufe.at(-1)?.adresse).toBe('klartext-sync://localhost/api/v1/anbindungen');
  });

  it('nach einer neuen Adresse fragen die Anbindungen mit dem neuen Ziel, ohne Adresse gar nicht', async () => {
    const kern = new Kern();
    let anbindung = anbindungAus({ syncDienst: 'https://alt.test' }, 'https://alt.test', kern);
    const dienst = new AnbindungenDienst({ anbindung: async () => anbindung });
    await dienst.starten();
    const ziel = () => new Headers(kern.abrufe.at(-1)?.init.headers).get('X-Klartext-Ziel');
    expect(ziel()).toBe('https://alt.test');
    anbindung = anbindungAus({ syncDienst: 'https://neu.test' }, 'https://neu.test', kern);
    await dienst.neuAnbinden();
    expect(ziel()).toBe('https://neu.test');
    expect(dienst.dienst).toBe('verbunden');
    anbindung = null;
    const vorher = kern.abrufe.length;
    await dienst.neuAnbinden();
    await dienst.aktualisieren();
    dienst.stoppen();
    expect(dienst.dienst).toBe('fehlt');
    expect(dienst.liste).toEqual([]);
    expect(kern.abrufe.length, 'ohne Sync-Dienst geht keine Anfrage hinaus').toBe(vorher);
  });

  it('eine Antwort über den vorigen Weg setzt nach neuAnbinden nicht mehr "getrennt"', async () => {
    const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });
    let spaet: (a: Response) => void = () => undefined;
    let altAbrufe = 0;
    const alt = { schnittstelle: 'https://alt.test/api/v1', weg: { schnittstelle: 'klartext-sync://localhost/api/v1', abrufen: (async () =>
      ++altAbrufe === 1 ? json([]) : new Promise<Response>((ok) => (spaet = ok))) as typeof fetch } };
    const neu = { schnittstelle: 'https://neu.test/api/v1', weg: { schnittstelle: 'klartext-sync://localhost/api/v1', abrufen: (async () => json([])) as typeof fetch } };
    let anbindung = alt;
    const dienst = new AnbindungenDienst({ anbindung: async () => anbindung, fenster: undefined });
    await dienst.starten();
    const laufend = dienst.aktualisieren();
    anbindung = neu;
    await dienst.neuAnbinden();
    expect(dienst.dienst).toBe('verbunden');
    spaet(json({ art: 'abgebrochen', meldung: 'anderes_ziel' }, 421));
    await laufend;
    expect(dienst.dienst, 'die Antwort für die vorige Adresse zählt nicht mehr').toBe('verbunden');
  });

  it('eigene Kennungen des Wegs der App erscheinen nie als Text, sondern als Satz', async () => {
    const json = (wert: unknown, status: number) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });
    let antwort: () => Response = () => json([], 200);
    const weg = { schnittstelle: 'klartext-sync://localhost/api/v1', abrufen: (async (eingabe: RequestInfo | URL) =>
      String(eingabe).endsWith('/anbindungen') ? json([{ id: 'codesandbox', bereit: true, eingerichtet: true, erreichbar: true }], 200) : antwort()) as typeof fetch };
    const dienst = new AnbindungenDienst({ anbindung: async () => ({ schnittstelle: 'https://s.test/api/v1', weg }), fenster: undefined });
    await dienst.starten();
    const meldungen: string[] = [];
    const fehlerText = async (lauf: () => Promise<unknown>) => {
      try {
        await lauf();
        return '';
      } catch (f) {
        return (f as Error).message;
      }
    };
    const T = ANBINDUNG_TEXTE;
    for (const [status, kennung] of [[502, 'keine_verbindung'], [504, 'keine_verbindung'], [502, 'anmeldung_noetig'], [421, 'anderes_ziel'], [502, 'kuenftig_neu']] as const) {
      antwort = () => json({ art: 'abgebrochen', meldung: kennung }, status);
      meldungen.push(
        await fehlerText(() => dienst.ausfuehren('python', 'print(1)')),
        await fehlerText(() => dienst.pdfSetzen(new Uint8Array([1]), new AbortController().signal)),
        await fehlerText(() => dienst.handschriftErkennen({ striche: [], erkenner: 'beide', sprachen: [] })),
        await fehlerText(() => dienst.vorschauHolen('seite', 'kw:1', 'https://x.test')),
      );
    }
    dienst.stoppen();
    expect(meldungen.filter((m) => /\b[a-z]+_[a-z_]+\b/.test(m)), 'keine Kennung im Text').toEqual([]);
    expect(meldungen.slice(0, 4)).toEqual([T.keineVerbindung, T.pdf.keineVerbindung, T.handschrift.keineVerbindung, T.vorschau.keineVerbindung]);
    expect(meldungen.slice(8, 12)).toEqual(Array(4).fill(T.anmeldungNoetig));
    expect(meldungen.slice(12, 16)).toEqual(Array(4).fill(T.anderesZiel));
    expect(meldungen.slice(16)).toEqual([T.dienstFehler(502), T.pdf.dienstFehler(502), T.handschrift.dienstFehler(502), T.vorschau.dienstFehler(502)]);
    // Sätze des Dienstes selbst bleiben, wie sie sind.
    antwort = () => json({ art: 'nicht_gefunden', meldung: 'Die Sprache kennt die CodeSandbox nicht.' }, 404);
    expect(await fehlerText(() => dienst.ausfuehren('cobol', 'x'))).toBe('Die Sprache kennt die CodeSandbox nicht.');
  });
});

function stand(teil: Partial<ZugangStand> = {}): ZugangStand {
  return { verfuegbar: true, noetig: false, ungueltig: false, rechner: 'Prüfrechner', vertrauen: { quelle: 'vorbelegung', unlesbar: false }, ...teil };
}

/** Attrappe der Tauri-Aufrufe für die Steuerung. */
function steuerung(antworten: Record<string, (a?: Record<string, unknown>) => unknown>) {
  const hoerer: ((s: ZugangStand) => void)[] = [];
  const aufrufe: string[] = [];
  const s = new ZugangSteuerung({
    aufrufen: async <T,>(befehl: string, argumente?: Record<string, unknown> | Uint8Array) => {
      aufrufe.push(befehl);
      return antworten[befehl]?.(argumente as Record<string, unknown>) as T;
    },
    hoeren: async <T,>(ereignis: string, r: (n: T) => void) => {
      expect(ereignis).toBe(ZUGANG_EREIGNIS);
      hoerer.push(r as (s: ZugangStand) => void);
      return () => undefined;
    },
  });
  return { s, hoerer, aufrufe };
}

describe('Steuerung des Zugangs', () => {
  it('bittet einmal je Wechsel um eine Verbindung, nie nach eigenem Trennen', async () => {
    const { s, hoerer } = steuerung({ sync_zugang_lesen: () => stand({ konto: 'anna', geraet: { id: '1', name: 'MarkdownCraft auf Prüfrechner' } }), sync_abmelden: () => ({ stand: stand(), getrennt: true }) });
    const folgen = { noetig: 0, neu: 0 };
    await s.starten({ noetig: () => folgen.noetig++, neuVerbinden: () => folgen.neu++ });
    expect(zugang.stand?.konto).toBe('anna');
    hoerer[0](stand({ noetig: true }));
    hoerer[0](stand({ noetig: true }));
    expect(folgen.noetig).toBe(1);
    hoerer[0](stand());
    expect(await s.abmelden()).toEqual({ getrennt: true });
    hoerer[0](stand({ noetig: true }));
    expect(folgen.noetig).toBe(1);
  });

  it('Koppeln: Konto und Gerät statt Schlüssel, Dialog zu, alles neu versuchen; Fehler mit fester Art', async () => {
    let versuch = 0;
    const { s } = steuerung({
      sync_zugang_lesen: () => stand({ noetig: true }),
      konfiguration_lesen: () => ({ syncDienst: 'https://s.test', cloud: 'https://w.test', standard: {} }),
      sync_koppeln: (a) => {
        versuch++;
        if (versuch === 3) throw { art: 'ohne_anmeldung' };
        if (a?.code !== 'ABCDEFGH') throw versuch === 1 ? { art: 'zu_viele', wartenS: 30 } : 'Tauri kaputt';
        return stand({ konto: 'anna', geraet: { id: '42', name: String(a.geraetename) } });
      },
    });
    const folgen = { noetig: 0, neu: 0 };
    await s.starten({ noetig: () => folgen.noetig++, neuVerbinden: () => folgen.neu++ });
    expect(zugang.konfiguration?.cloud).toBe('https://w.test');
    zugang.dialog = true;
    expect(await s.koppeln('ZZZZZZZZ', 'g')).toEqual({ ok: false, fehler: { art: 'zu_viele', wartenS: 30 } });
    expect(await s.koppeln('ZZZZZZZZ', 'g')).toEqual({ ok: false, fehler: { art: 'unbekannt' } });
    // Unter der Adresse braucht der Sync-Dienst gar keine Verbindung: Die Art kommt so an, wie Rust sie nennt.
    expect(await s.koppeln('ABCDEFGH', 'g')).toEqual({ ok: false, fehler: { art: 'ohne_anmeldung' } });
    expect(zugang.dialog).toBe(true);
    const r = await s.koppeln('ABCDEFGH', 'MarkdownCraft auf Prüfrechner');
    expect(r.ok && r.wert.geraet?.name).toBe('MarkdownCraft auf Prüfrechner');
    expect(zugang.dialog).toBe(false);
    expect(folgen.neu).toBe(1);
  });

  it('Adressen: neue gilt sofort und alles verbindet neu; Prüfen nennt, wer antwortet', async () => {
    const gesetzt: unknown[] = [];
    const { s, aufrufe } = steuerung({
      sync_zugang_lesen: () => stand(),
      konfiguration_lesen: () => ({ syncDienst: 'https://neu.test', standard: { syncDienst: 'https://alt.test' } }),
      konfiguration_setzen: (a) => (gesetzt.push(a), { syncDienst: 'https://neu.test', standard: { syncDienst: 'https://alt.test' } }),
      sync_dienst_pruefen: (a) => ({ art: a?.adresse === 'https://wolke.test' ? 'cloud' : 'unsinn' }),
      cloud_oeffnen: () => {
        throw { art: 'keine_cloud' };
      },
    });
    const folgen = { noetig: 0, neu: 0 };
    await s.starten({ noetig: () => folgen.noetig++, neuVerbinden: () => folgen.neu++ });
    expect(await s.adresseSetzen('syncDienst', '  https://neu.test  ')).toBe(true);
    expect(await s.adresseSetzen('cloud', '   ')).toBe(true);
    expect(gesetzt).toEqual([{ feld: 'syncDienst', wert: 'https://neu.test' }, { feld: 'cloud', wert: null }]);
    expect(zugang.konfiguration?.syncDienst).toBe('https://neu.test');
    expect(folgen.neu).toBe(2);
    expect(await s.pruefen(' https://wolke.test ')).toBe('cloud');
    expect(await s.pruefen('https://anders.test')).toBeNull();
    expect(await s.cloudOeffnen()).toEqual({ ok: false, fehler: { art: 'keine_cloud' } });
    expect(aufrufe).toContain('cloud_oeffnen');
  });

  it('Fehlerarten und Texte passen zusammen', () => {
    expect(zugangFehlerAus({ art: 'privater_schluessel' })).toEqual({ art: 'privater_schluessel' });
    expect(zugangFehlerAus({ art: 'code_ungueltig' })).toEqual({ art: 'code_ungueltig' });
    expect(zugangFehlerAus({ art: 'falsch' })).toEqual({ art: 'unbekannt' });
    expect(zugangFehlerAus(new Error('x'))).toEqual({ art: 'unbekannt' });
    for (const art of Object.keys(TAURI_TEXTE.cloud.fehler)) expect(zugangFehlerAus({ art }).art).toBe(art);
    expect(TAURI_TEXTE.cloud.geraetVorschlag(' Rechner ')).toBe('MarkdownCraft auf Rechner');
    expect(TAURI_TEXTE.cloud.geraetVorschlag('')).toBe('MarkdownCraft');
  });

  it('Rust und Oberfläche kennen dieselben Fehlerarten und Befehle', () => {
    const rust = readFileSync('src-tauri/src/zugang.rs', 'utf-8');
    const arten = [...rust.slice(rust.indexOf('pub enum ZugangFehlerArt'), rust.indexOf('pub struct ZugangFehler ')).matchAll(/^\s{4}([A-Z]\w+),/gm)].map((m) =>
      m[1].replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase(),
    );
    expect(arten.sort()).toEqual(Object.keys(TAURI_TEXTE.cloud.fehler).sort());
    const rechte = readFileSync('src-tauri/capabilities/main.json', 'utf-8');
    for (const befehl of ['sync_koppeln', 'cloud_oeffnen', 'konfiguration_setzen', 'sync_dienst_pruefen']) expect(rechte).toContain(`allow-${befehl.replaceAll('_', '-')}`);
    expect(rechte).not.toContain('allow-sync-anmelden');
  });
});

describe('Meldungen beim Verbinden', () => {
  it('die Wartezeit der Bremse steht ab 90 s in Minuten, aufgerundet, darunter in Sekunden', () => {
    const warten = TAURI_TEXTE.cloud.warten;
    expect(warten(600)).toContain('in 10 Minuten noch einmal.');
    expect(warten(541)).toContain('in 10 Minuten noch einmal.');
    expect(warten(90)).toContain('in 2 Minuten noch einmal.');
    expect(warten(89)).toContain('in 89 Sekunden noch einmal.');
    expect(warten(1)).toContain('in 1 Sekunde noch einmal.');
    // Ohne Angabe derselbe Satz mit einer ungefähren Zeit; er steht nur an dieser einen Stelle.
    expect(warten()).toContain('in ein paar Minuten noch einmal.');
    expect(TAURI_TEXTE.cloud.fehler.zu_viele).toBe(warten());
    expect(readFileSync('src/oberflaeche/tauri/KoppelFormular.svelte', 'utf-8')).toContain("fehler.art === 'zu_viele' ? T.warten(fehler.wartenS)");
  });

  it('die Bremse sagt nicht, die Codes seien falsch gewesen (auch die Cloud bremst Versuche)', () => {
    for (const satz of [TAURI_TEXTE.cloud.warten(600), TAURI_TEXTE.cloud.warten(30), TAURI_TEXTE.cloud.warten()]) {
      expect(satz).toMatch(/^Zu viele Versuche\. Versuch es in .+ noch einmal\.$/);
      expect(satz).not.toMatch(/falsch/i);
    }
  });
});

describe('Bitte ums Verbinden', () => {
  it('eine Meldung lässt sich über ihre Nummer vorzeitig schließen (die Brücke schließt die Bitte nach dem Verbinden)', async () => {
    const { melden, meldungen, meldungSchliessen } = await import('../src/oberflaeche/zustand/meldungen.svelte');
    const id = melden(TAURI_TEXTE.cloud.meldung, 'info');
    expect(meldungen.liste.some((m) => m.id === id)).toBe(true);
    meldungSchliessen(id);
    expect(meldungen.liste.some((m) => m.id === id)).toBe(false);
    const quelle = readFileSync('src/oberflaeche/tauri/TauriBruecke.svelte', 'utf-8');
    expect(quelle).toMatch(/if \(bitte !== null && zugang\.stand\?\.konto\) meldungSchliessen\(bitte\)/);
  });
});
