// @vitest-environment node
/**
 * Ausgang, Zwischenspeicher und Vorrat gehören zu genau einer Adresse des Sync-Dienstes. Zwei echte Dienste
 * (A und B, je ein Ordner-Speicher "nas") hinter einer Attrappe der App, die wie die Rust-Seite (`zugang.rs`) nur an
 * die eingestellte Adresse weiterreicht und eine Anfrage abweist, die einen anderen Dienst nennt. Die Adresse wechselt
 * zur Laufzeit wie in der Karte "Cloud".
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anbindungAus, type AppKern } from '../src/ablage/anbindung';
import { Datenbank } from '../src/ablage/idb';
import { LOKAL_ID, SpeicherVerzeichnis } from '../src/ablage/register';
import type { Ablage, Arbeitsbereich } from '../src/ablage/schnittstelle';
import { ZentralAnschluss } from '../src/ablage/zentral';
import { Getrennt, SyncDienst } from '../src/ablage/zentral-dienst';
import {
  ablageSchluessel,
  BEREIT_DB_NAME,
  BESITZER_SCHLUESSEL,
  ZENTRAL_DB_FASSUNG,
  ZENTRAL_DB_NAME,
  ZENTRAL_SPEICHER,
  wartendBeiAnderen,
  zwischenspeicherFuer,
  zwischenspeicherOrt,
  type AusgangEintrag,
} from '../src/ablage/zentral-zwischenspeicher';
import { dienstStarten, warteBis, type LaufenderDienst } from './zentral-hilfe';

const json = (wert: unknown, status = 200) => new Response(JSON.stringify(wert), { status, headers: { 'Content-Type': 'application/json' } });

describe('Schlüssel und Ort der Ablage je Adresse', () => {
  it('der Schlüssel ist die Adresse der Schnittstelle, gleich geschrieben gleich', () => {
    expect(ablageSchluessel({ schnittstelle: 'https://Sync.Example.org:443/api/v1/' })).toBe('https://sync.example.org/api/v1');
    expect(ablageSchluessel({ schnittstelle: 'https://sync.example.org/api/v1' })).toBe('https://sync.example.org/api/v1');
    expect(ablageSchluessel({ schnittstelle: 'http://127.0.0.1:8597/api/v1' })).not.toBe(ablageSchluessel({ schnittstelle: 'http://127.0.0.1:8598/api/v1' }));
  });

  it('die erste Adresse behält die Datenbanken ohne Zusatz, jede weitere bekommt eigene, auch wenn beide gleichzeitig fragen', async () => {
    const fabrik = new IDBFactory();
    const [a, b] = await Promise.all([zwischenspeicherOrt('https://a.test/api/v1', () => fabrik), zwischenspeicherOrt('https://b.test/api/v1', () => fabrik)]);
    const erste = [a, b].filter((o) => o.zentral === ZENTRAL_DB_NAME);
    expect(erste, 'genau eine Adresse besitzt die ersten Datenbanken').toHaveLength(1);
    const zweite = a.zentral === ZENTRAL_DB_NAME ? b : a;
    expect(zweite.zentral).toMatch(/^klartext-zentral https:\/\/[ab]\.test\/api\/v1$/);
    expect(zweite.bereit).toMatch(/^klartext-zentral-bereit https:\/\/[ab]\.test\/api\/v1$/);
    expect(erste[0].bereit).toBe(BEREIT_DB_NAME);
    // Später wieder gefragt: dieselben Orte.
    expect(await zwischenspeicherOrt('https://a.test/api/v1', () => fabrik)).toEqual(a);
    expect(await zwischenspeicherOrt('https://b.test/api/v1', () => fabrik)).toEqual(b);
  });

  it('was zwei Adressen ablegen, sieht keine die der anderen', async () => {
    const fabrik = new IDBFactory();
    const a = zwischenspeicherFuer('https://a.test/api/v1', () => fabrik);
    const b = zwischenspeicherFuer('https://b.test/api/v1', () => fabrik);
    await a.stand.schreiben('kw:1\nSeite.md', { bereich: 'kw:1', pfad: 'Seite.md', etag: 'a1', text: 'von a', groesse: 5 });
    await a.bereit.schreiben('kw:1', { bereich: 'kw:1', zeit: 1, dateien: 1, bytes: 5, ausgelassen: 0 });
    expect(await b.stand.alle()).toEqual([]);
    expect(await b.bereit.alle()).toEqual([]);
    expect((await a.stand.alle()).map((s) => s.text)).toEqual(['von a']);
  });

  it('scheitert das Öffnen einmal, landet der Ausgang beim nächsten Schreiben trotzdem im Gerät', async () => {
    // IndexedDB kann kurz wegbrechen (Webansicht nach dem Ruhezustand). Wie bei jeder Datenbank öffnet der nächste
    // Zugriff neu; sonst hielte der Ausgang dieser Adresse bis zum Beenden alles nur im Arbeitsspeicher.
    const echt = new IDBFactory();
    let stoerungen = 1;
    const fabrik = (): IDBFactory =>
      ({
        open: (name: string, fassung?: number) => {
          if (stoerungen-- <= 0) return echt.open(name, fassung);
          const a = { error: new DOMException('Verbindung verloren', 'UnknownError'), onerror: null as (() => void) | null };
          setTimeout(() => a.onerror?.());
          return a;
        },
      }) as unknown as IDBFactory;
    const speicher = zwischenspeicherFuer('https://a.test/api/v1', fabrik);
    const eintrag: AusgangEintrag = { bereich: 'kw:1', pfad: 'a.md', geraet: 'g', nummer: 1, folge: 1, seit: 1, zeit: 1, art: 'text', text: 'Ungesendet\n' };
    await speicher.ausgang.schreiben('folge:g\nkw:1\n1', eintrag).catch(() => undefined);
    await speicher.ausgang.schreiben('folge:g\nkw:1\n1', eintrag);
    expect((await speicher.ausgang.alle()).map((e) => e.text)).toEqual(['Ungesendet\n']);
    // Der nächste Start (neue Verbindung) findet ihn unter derselben Adresse.
    expect((await zwischenspeicherFuer('https://a.test/api/v1', () => echt).ausgang.alle()).map((e) => e.text)).toEqual(['Ungesendet\n']);
  });

  it('ein Text der Rust-Seite "anderes Ziel" (421) heißt getrennt, nie ein Fehler des Dienstes', async () => {
    const d = new SyncDienst({ schnittstelle: 'klartext-sync://localhost/api/v1', geraet: 'g', abrufen: async () => json({ art: 'abgebrochen', meldung: 'anderes_ziel' }, 421) });
    await expect(d.textSchreiben('kw:1', 'a.md', { text: 'x' })).rejects.toBeInstanceOf(Getrennt);
    expect(d.verbindung).toBe('getrennt');
  });
});

/**
 * Die App mit ihrem Schema `klartext-sync`, nachgebildet: reicht an die eingestellte Adresse weiter wie
 * `Zugang::weiterleiten`, mit derselben Regel für den Kopf `X-Klartext-Ziel`.
 */
class AppAttrappe implements AppKern {
  /** Eingestellte Herkunft des Sync-Dienstes; null: ohne. */
  adresse: string | null = null;
  /** Herkünfte, die gerade antworten (die anderen wie ohne Netz). */
  readonly erreichbar = new Set<string>();
  /** Was bei welchem Dienst ankam. */
  readonly angekommen: { herkunft: string; methode: string; pfad: string }[] = [];
  /** Abgewiesen, weil die Anfrage einen anderen Dienst nannte. */
  abgewiesen = 0;
  readonly stroeme: unknown[] = [];

  schemaAdresse = (schema: string) => `${schema}://localhost/`;

  async aufrufen<T>(befehl: string, argumente?: Record<string, unknown>): Promise<T> {
    if (befehl === 'sync_wegmarke') return 'marke' as T;
    if (befehl === 'sync_ereignisse_oeffnen') {
      this.stroeme.push(argumente?.ziel);
      return this.stroeme.length as T;
    }
    return undefined as T;
  }

  async kanal(): Promise<unknown> {
    return {};
  }

  abrufen: typeof fetch = async (eingabe, init = {}) => {
    const url = new URL(String(eingabe));
    const kopf = new Headers(init.headers);
    const ziel = kopf.get('X-Klartext-Ziel');
    const herkunft = this.adresse;
    if (ziel !== null && ziel !== herkunft) {
      this.abgewiesen++;
      return json({ art: 'abgebrochen', meldung: 'anderes_ziel' }, 421);
    }
    if (!herkunft) return new Response('', { status: 404 });
    if (!this.erreichbar.has(herkunft)) return json({ art: 'abgebrochen', meldung: 'keine_verbindung' }, 502);
    const methode = (init.method ?? 'GET').toUpperCase();
    this.angekommen.push({ herkunft, methode, pfad: decodeURIComponent(`${url.pathname}${url.search}`) });
    kopf.delete('X-Klartext-Ziel');
    kopf.delete('X-Klartext-Weg');
    return fetch(`${herkunft}${url.pathname}${url.search}`, { ...init, headers: kopf });
  };

  /** Schreibende Anfragen an Texte, die bei einem Dienst ankamen. */
  texte(herkunft: string): string[] {
    return this.angekommen.filter((a) => a.herkunft === herkunft && a.methode === 'PUT').map((a) => a.pfad);
  }
}

const herkunftVon = (d: LaufenderDienst) => new URL(d.schnittstelle).origin;
const lokal = { art: 'browser-speicher' } as unknown as Ablage;

/** Register wie in der App; mit `fabrik` liegt die Ablage im Gerät in einer eigenen IndexedDB (ein Gerät für sich). */
function registerFuer(app: AppAttrappe, fabrik?: IDBFactory): SpeicherVerzeichnis {
  return new SpeicherVerzeichnis({
    lokal: () => lokal,
    anbindung: async () => (app.adresse ? anbindungAus({ syncDienst: app.adresse }, app.adresse, app) : null),
    // Wie in der App: Weg, Ereignisströme und Ablage im Gerät kommen aus der Anbindung (der Zwischenspeicher nur dann
    // eigens, wenn das Gerät eine eigene IndexedDB hat, sonst wie in der App von selbst zur Adresse).
    anschlussBauen: (anbindung) =>
      new ZentralAnschluss({
        anbindung,
        zwischenspeicher: fabrik ? zwischenspeicherFuer(ablageSchluessel(anbindung), () => fabrik) : undefined,
        geraet: `geraet-${Math.random()}`,
        ausgang: { wiederholenAbMs: 40, wiederholenBisMs: 120, sperren: null },
        wiederverbindenAbMs: 40,
        wiederverbindenBisMs: 120,
        bereithalten: () => ({ bereiche: 3, texteBytes: 10_000_000 }),
      }),
  });
}

async function bereichAnlegen(r: SpeicherVerzeichnis, name: string): Promise<Arbeitsbereich> {
  const neu = await r.nach('nas')!.ablage.speicherbereichAnlegen!(name);
  if (!neu.ok) throw new Error(`Bereich nicht angelegt: ${neu.fehler.art}`);
  // Wie die Hülle beim Öffnen: "Zuletzt geöffnet" und Bereithalten ohne Netz erst für den offenen Bereich.
  await r.nach('nas')!.ablage.geoeffnet?.(neu.wert);
  return neu.wert;
}

const textBei = (d: LaufenderDienst, bereich: string, pfad: string): string | null => {
  const datei = join(d.nasOrdner, bereich, pfad);
  return existsSync(datei) ? readFileSync(datei, 'utf-8') : null;
};

describe('Wechsel der Adresse in der App (zwei Dienste)', () => {
  let a: LaufenderDienst;
  let b: LaufenderDienst;
  const offen: { anhalten(): void }[] = [];

  beforeAll(async () => {
    [a, b] = await Promise.all([dienstStarten(), dienstStarten()]);
  }, 40_000);

  afterAll(async () => {
    for (const x of offen.splice(0)) x.anhalten();
    await Promise.all([a?.beenden(), b?.beenden()]);
  });

  it('Ungesendetes geht nie an den neuen Dienst, wartet bei der alten Adresse und geht dort nach der Rückkehr hinaus', async () => {
    const [herkunftA, herkunftB] = [herkunftVon(a), herkunftVon(b)];
    const app = new AppAttrappe();
    app.erreichbar.add(herkunftA).add(herkunftB);

    // Aus der Zeit vor: ein Tab, der nicht mehr läuft, hinterließ einen ungesendeten Text in der Datenbank ohne
    // Zusatz (ohne Vermerk, zu welcher Adresse sie gehört). Die erste Adresse dieses Baus übernimmt sie.
    const alt = (await (await fetch(`${a.schnittstelle}/bereiche`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ speicher: 'nas', name: 'Alt' }) })).json()) as { id: string };
    const frueher: AusgangEintrag = { bereich: alt.id, pfad: 'Notiz.md', geraet: 'alter-tab', nummer: 1, folge: 1, seit: 1, zeit: 1, art: 'text', text: 'Von früher\n' };
    const legacy = new Datenbank(ZENTRAL_DB_NAME, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG);
    await legacy.schreiben(ZENTRAL_SPEICHER.ausgang, `folge:alter-tab\n${alt.id}\n1`, frueher);
    await legacy.schliessen();

    // Start mit A.
    app.adresse = herkunftA;
    const register = registerFuer(app);
    await register.bereit();
    const anschlussA = register.zentral!;
    offen.push(anschlussA);
    expect(anschlussA.schluessel).toBe(a.schnittstelle);
    await warteBis(() => textBei(a, 'Alt', 'Notiz.md') === 'Von früher\n');
    expect(register.liste().map((e) => e.id)).toEqual([LOKAL_ID, 'nas']);

    const reise = await bereichAnlegen(register, 'Reise');
    expect((await reise.schreibeText('Plan.md', 'Eins\n', { neu: true })).ok).toBe(true);
    expect(textBei(a, 'Reise', 'Plan.md')).toBe('Eins\n');
    await warteBis(async () => (await anschlussA.speicher.bereit.alle()).some((e) => e.bereich === reise.id));

    // A ist kurz weg: die nächste Änderung wartet im Ausgang.
    app.erreichbar.delete(herkunftA);
    await reise.schreibeText('Plan.md', 'Eins\nZwei\n');
    expect(anschlussA.ausgang.liste(reise.id)).toHaveLength(1);

    // Die Adresse wechselt zu B (wie `konfiguration_setzen`, dann `anbindungNeuLesen` in der Brücke). A antwortet wieder.
    app.adresse = herkunftB;
    app.erreichbar.add(herkunftA);
    const wechsel = await register.anbindungNeuLesen();
    expect(wechsel?.vorher?.schluessel).toBe(a.schnittstelle);
    expect(wechsel?.vorher?.wartend()).toBe(1);
    expect(wechsel?.jetzt).toBe(b.schnittstelle);
    const anschlussB = register.zentral!;
    offen.push(anschlussB);
    expect(anschlussB).not.toBe(anschlussA);

    // Der offene Bereich von A schreibt weiter; sein Ausgang versucht es mehrfach, die App weist jedes Mal ab.
    await reise.schreibeText('Plan.md', 'Eins\nZwei\nDrei\n');
    anschlussA.ausgang.jetztVersuchen();
    await warteBis(() => app.abgewiesen >= 3, 5_000);
    expect(app.texte(herkunftB), 'nichts von A landet bei B').toEqual([]);
    expect(textBei(b, 'Reise', 'Plan.md')).toBeNull();
    expect(textBei(a, 'Reise', 'Plan.md'), 'auch A bekam nichts, solange B gilt').toBe('Eins\n');
    expect(anschlussA.ausgang.liste(reise.id)).toHaveLength(1);

    // B hat seine eigene Ablage im Gerät: andere Zuletzt-Liste, leerer Ausgang, eigener Vorrat.
    expect(anschlussB.ausgang.liste()).toEqual([]);
    expect(await register.nach('nas')!.ablage.zuletzt()).toEqual([]);
    const werkstatt = await bereichAnlegen(register, 'Werkstatt');
    expect((await werkstatt.schreibeText('Umbau.md', 'Wand raus\n', { neu: true })).ok).toBe(true);
    expect(textBei(b, 'Werkstatt', 'Umbau.md')).toBe('Wand raus\n');
    expect(app.texte(herkunftA).some((p) => p.includes('Umbau.md'))).toBe(false);
    await warteBis(async () => (await anschlussB.speicher.bereit.alle()).some((e) => e.bereich === werkstatt.id));
    expect((await anschlussB.speicher.bereit.alle()).map((e) => e.bereich)).toEqual([werkstatt.id]);
    expect((await anschlussA.speicher.bereit.alle()).some((e) => e.bereich === werkstatt.id)).toBe(false);
    expect(app.stroeme.every((z) => z === herkunftA || z === herkunftB), 'jeder Strom nennt seinen Dienst').toBe(true);

    // Zurück zu A: derselbe Anschluss gilt wieder, und was wartete, geht an A (der neueste Text).
    app.adresse = herkunftA;
    const zurueck = await register.anbindungNeuLesen();
    expect(zurueck?.vorher?.schluessel).toBe(b.schnittstelle);
    expect(zurueck?.vorher?.wartend()).toBe(0);
    expect(register.zentral).toBe(anschlussA);
    await warteBis(() => textBei(a, 'Reise', 'Plan.md') === 'Eins\nZwei\nDrei\n');
    // Die Datei liegt schon beim Dienst, bevor seine Antwort den Eintrag aus dem Ausgang nimmt.
    await warteBis(() => anschlussA.ausgang.liste().length === 0);
    expect(textBei(b, 'Reise', 'Plan.md')).toBeNull();
    expect((await register.nach('nas')!.ablage.zuletzt()).map((z) => z.name)).toEqual(['Reise']);
    expect(await register.anbindungNeuLesen(), 'dieselbe Adresse ist kein Wechsel').toBeNull();
    reise.schliessen();
    werkstatt.schliessen();

    // Ohne Sync-Dienst: kein zentraler Speicher, nichts geht hinaus.
    app.adresse = null;
    const ohne = await register.anbindungNeuLesen();
    expect(ohne?.jetzt).toBeNull();
    expect(register.zentral).toBeNull();
    expect(register.liste().map((e) => e.id)).toEqual([LOKAL_ID]);

    // Nächster Start mit B: Er sieht nur, was zu B gehört; die Datenbanken ohne Zusatz gehören A.
    app.adresse = herkunftB;
    const neustart = registerFuer(app);
    await neustart.bereit();
    offen.push(neustart.zentral!);
    expect((await neustart.nach('nas')!.ablage.zuletzt()).map((z) => z.name)).toEqual(['Werkstatt']);
    expect(await zwischenspeicherOrt(b.schnittstelle)).toEqual({ zentral: `${ZENTRAL_DB_NAME} ${b.schnittstelle}`, bereit: `${BEREIT_DB_NAME} ${b.schnittstelle}` });
    const ersteDb = new Datenbank(ZENTRAL_DB_NAME, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG);
    expect(await ersteDb.lesen(ZENTRAL_SPEICHER.verzeichnis, BESITZER_SCHLUESSEL)).toBe(a.schnittstelle);
    await ersteDb.schliessen();
  }, 40_000);

  it('startet das Gerät mit B, nennt die Ablage, was bei A noch wartet, und schickt es nicht an B', async () => {
    const [herkunftA, herkunftB] = [herkunftVon(a), herkunftVon(b)];
    const fabrik = new IDBFactory();
    const app = new AppAttrappe();
    app.erreichbar.add(herkunftA).add(herkunftB);

    // Erster Lauf mit A: Eine Änderung bleibt im Ausgang, weil A gerade nicht antwortet.
    app.adresse = herkunftA;
    const erster = registerFuer(app, fabrik);
    await erster.bereit();
    const anschlussA = erster.zentral!;
    offen.push(anschlussA);
    const notizen = await bereichAnlegen(erster, 'Notizen');
    expect((await notizen.schreibeText('Idee.md', 'Eins\n', { neu: true })).ok).toBe(true);
    app.erreichbar.delete(herkunftA);
    await notizen.schreibeText('Idee.md', 'Eins\nSpäter\n');
    await warteBis(async () => (await anschlussA.speicher.ausgang.alle()).length === 1);
    notizen.schliessen();
    anschlussA.anhalten();

    // Nächster Start mit B (A antwortet wieder, gilt aber nicht).
    app.adresse = herkunftB;
    app.erreichbar.add(herkunftA);
    const zweiter = registerFuer(app, fabrik);
    const jetzt = await zweiter.geltendeAdresse();
    offen.push(zweiter.zentral!);
    expect(jetzt).toBe(b.schnittstelle);
    expect(await wartendBeiAnderen(jetzt!, () => fabrik)).toEqual([{ schluessel: a.schnittstelle, wartend: 1 }]);
    await zweiter.bereit();
    expect(await wartendBeiAnderen(a.schnittstelle, () => fabrik), 'bei B wartet nichts').toEqual([]);
    expect(textBei(b, 'Notizen', 'Idee.md')).toBeNull();
    expect(textBei(a, 'Notizen', 'Idee.md')).toBe('Eins\n');
  }, 40_000);
});
