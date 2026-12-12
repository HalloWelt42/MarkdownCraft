// @vitest-environment node
/**
 *, Gegenprüfung nach dem Zusammenführen: Der Ausgang verwirft nie still, was nur im Gerät liegt. Zwei Tabs, die
 * ohne Netz in dieselbe Datei schreiben oder je eine neue Seite am selben Ort anlegen, kommen nach der Übernahme beide
 * an (der Dienst führt zusammen, eine zweite neue Seite wird ein Zusammenstoß). Eine neue Seite, die der Speicher
 * ablehnt (voll, zu groß, keine Berechtigung, abgebrochen), wartet als Zusammenstoß auf "Wiederholen".
 */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Datenbank } from '../src/ablage/idb';
import { Ausgang, type GeraeteSperren } from '../src/ablage/zentral-ausgang';
import { SyncDienst } from '../src/ablage/zentral-dienst';
import { wahlen, gruppen } from '../src/ablage/zentral-umbau';
import { zusammenstossText } from '../src/oberflaeche/dienste/umbauten.svelte';
import { ablageFehlerMeldung } from '../src/texte/kern';
import {
  arbeitsspeicherZwischenspeicher,
  BEREIT_DB_FASSUNG,
  BEREIT_SPEICHER,
  idbZwischenspeicher,
  ZENTRAL_DB_FASSUNG,
  ZENTRAL_SPEICHER,
} from '../src/ablage/zentral-zwischenspeicher';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });
const offen: Ausgang[] = [];
afterEach(() => {
  for (const a of offen.splice(0)) a.anhalten();
});

/** Tabs auf einer Datenbank; ein Tab gilt als laufend, bis er angehalten wird (wie die Web Locks). */
function tabs(abrufen: typeof fetch) {
  const name = `gegen32-${Math.random()}`;
  const speicher = idbZwischenspeicher(
    new Datenbank(name, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG),
    new Datenbank(`${name}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG),
  );
  const laufend = new Set<string>();
  const sperren: GeraeteSperren = {
    halten: (g) => (laufend.add(g), () => laufend.delete(g)),
    uebernehmen: async (g, arbeit) => (laufend.has(g) ? false : (await arbeit(), true)),
  };
  // Eine Uhr für alle Tabs, die bei jedem Blick weitergeht: Was später geschah, hat eine spätere Stelle.
  let zeit = 1_000;
  const uhr = () => ++zeit;
  const tab = (geraet: string) => {
    const a = new Ausgang({ dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet, abrufen }), speicher, sperren, uhr, wiederholenAbMs: 60_000 });
    offen.push(a);
    return a;
  };
  return { speicher, tab };
}

describe('Übernahme verwaister Tabs', () => {
  it('zwei Tabs schreiben ohne Netz in dieselbe Datei: beide Änderungen gehen hinaus, die ältere zuerst', async () => {
    const gesendet: { text: string; basis_text?: string }[] = [];
    let netz = false;
    const { speicher, tab } = tabs(async (_e, init) => {
      if (!netz) throw new TypeError('Netz aus');
      const k = JSON.parse(String(init?.body)) as { text: string; basis_text?: string };
      gesendet.push(k);
      return json({ fassung: `f${gesendet.length + 1}`, text: k.text, zusammengefuehrt: false, bereich_fassung: 2 });
    });
    // Gerätekennungen absichtlich gegen die Zeit sortiert: die Reihenfolge folgt der Zeit.
    const t1 = tab('z-tab-1');
    await t1.einreihen({ bereich: 'nas:1', pfad: 'Notiz.md', art: 'text', text: 'Basis\nvon Tab 1\n', basis: 'f1', basisText: 'Basis\n' });
    const t2 = tab('a-tab-2');
    await t2.geladen();
    await t2.einreihen({ bereich: 'nas:1', pfad: 'Notiz.md', art: 'text', text: 'Basis\nvon Tab 2\n', basis: 'f1', basisText: 'Basis\n' });
    t1.anhalten();
    t2.anhalten();
    netz = true;
    const t3 = tab('m-tab-3');
    await t3.geladen();
    expect(t3.liste()).toHaveLength(2);
    await t3.allesSenden();
    // Jede Änderung mit ihrer eigenen Basis: Der Dienst führt die zweite mit der ersten zusammen.
    expect(gesendet.map((g) => [g.text, g.basis_text])).toEqual([
      ['Basis\nvon Tab 1\n', 'Basis\n'],
      ['Basis\nvon Tab 2\n', 'Basis\n'],
    ]);
    expect(await speicher.ausgang.alle()).toEqual([]);
  });

  it('zwei Tabs legen ohne Netz je eine "Neue Seite" an: beide bleiben, die zweite wird ein Zusammenstoß', async () => {
    let netz = false;
    const angelegt = new Map<string, string>();
    const { tab } = tabs(async (eingabe, init) => {
      if (!netz) throw new TypeError('Netz aus');
      const pfad = new URL(String(eingabe)).searchParams.get('pfad')!;
      const k = JSON.parse(String(init?.body)) as { text: string; nur_anlegen?: boolean };
      if (k.nur_anlegen && angelegt.has(pfad)) return json({ art: 'existiert_schon', meldung: 'gibt es schon', pfad }, 409);
      angelegt.set(pfad, k.text);
      return json({ fassung: 'f1', text: k.text, zusammengefuehrt: false, bereich_fassung: 1 });
    });
    const t1 = tab('tab-1');
    await t1.einreihen({ bereich: 'nas:1', pfad: 'Neue Seite.md', art: 'text', text: 'Einkauf: Milch\n', nurAnlegen: true, vorgang: { id: 'v1', art: 'seite', titel: 'Neue Seite' } });
    const t2 = tab('tab-2');
    await t2.geladen();
    await t2.einreihen({ bereich: 'nas:1', pfad: 'Neue Seite.md', art: 'text', text: 'Termin Zahnarzt\n', nurAnlegen: true, vorgang: { id: 'v2', art: 'seite', titel: 'Neue Seite' } });
    t1.anhalten();
    t2.anhalten();
    const t3 = tab('tab-3');
    await t3.geladen();
    expect(t3.liste().map((e) => e.text)).toEqual(['Einkauf: Milch\n', 'Termin Zahnarzt\n']);
    netz = true;
    await t3.allesSenden();
    expect(angelegt.get('Neue Seite.md')).toBe('Einkauf: Milch\n');
    const rest = t3.liste();
    expect(rest.map((e) => [e.text, e.zusammenstoss?.art])).toEqual([['Termin Zahnarzt\n', 'ziel_belegt']]);
  });
});

describe('Eine neue Seite, die der Speicher ablehnt', () => {
  for (const art of ['ablage_voll', 'zu_gross', 'keine_berechtigung', 'abgebrochen'] as const) {
    it(`bleibt bei "${art}" im Ausgang und wartet auf "Wiederholen"`, async () => {
      const status = { ablage_voll: 507, zu_gross: 413, keine_berechtigung: 403, abgebrochen: 409 }[art];
      const abrufen: typeof fetch = async () => json({ art, meldung: 'nein', pfad: 'Neu.md' }, status);
      const speicher = arbeitsspeicherZwischenspeicher();
      const a = new Ausgang({ dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen }), speicher, sperren: null, wiederholenAbMs: 60_000 });
      offen.push(a);
      await a.einreihen({ bereich: 'nas:1', pfad: 'Neu.md', art: 'text', text: 'Nur hier geschrieben\n', nurAnlegen: true, vorgang: { id: 's', art: 'seite', titel: 'Neu' } });
      const r = await a.senden('nas:1', 'Neu.md');
      expect(r.art).toBe('zusammenstoss');
      expect(a.liste().map((e) => [e.text, e.zusammenstoss?.art])).toEqual([['Nur hier geschrieben\n', 'abgelehnt']]);
      expect((await speicher.ausgang.alle()).map((e) => e.text)).toEqual(['Nur hier geschrieben\n']);
      const [g] = gruppen(a.liste('nas:1'));
      expect(wahlen(g, a.liste('nas:1'))).toEqual(['wiederholen']);
    });
  }

  it('bei "zu groß" nennt die Meldung Größe und Grenze wie im Editor, auch nach einem Neustart', async () => {
    const angaben = { grenze: 1048, groesse: 2000 };
    const abrufen: typeof fetch = async () => json({ art: 'zu_gross', meldung: 'nein', pfad: 'Neu.md', ...angaben }, 413);
    const speicher = arbeitsspeicherZwischenspeicher();
    const a = new Ausgang({ dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet: 'g', abrufen }), speicher, sperren: null, wiederholenAbMs: 60_000 });
    offen.push(a);
    const vorgang = { id: 's', art: 'seite', titel: 'Neu' } as const;
    await a.einreihen({ bereich: 'nas:1', pfad: 'Neu.md', art: 'text', text: 'Nur hier geschrieben\n', nurAnlegen: true, vorgang });
    await a.senden('nas:1', 'Neu.md');
    const [gemerkt] = await speicher.ausgang.alle();
    expect(gemerkt.zusammenstoss).toEqual({ art: 'abgelehnt', pfad: 'Neu.md', fehler: 'zu_gross', angaben });
    const text = zusammenstossText({ vorgang, zusammenstoss: gemerkt.zusammenstoss, wahlen: ['wiederholen'] });
    expect(text).toBe('Die Datei ist 1,95 KB groß, der Sync-Dienst nimmt höchstens 1,02 KB an. Deshalb ist sie nicht gespeichert.');
    expect(text).toBe(ablageFehlerMeldung({ art: 'zu_gross', angaben }));
  });
});
