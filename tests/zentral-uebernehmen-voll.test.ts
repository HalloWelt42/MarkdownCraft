/**
 * Übernimmt ein Start die Einträge eines Tabs, der nicht mehr läuft, legt er jeden erst unter eigenem Namen
 * im Gerät ab und entfernt dann den alten. Kann das Gerät nichts mehr ablegen, übernimmt er den Eintrag so, wie er im
 * Gerät liegt, unter dem Namen des verwaisten Tabs: Er geht hinaus, und was ihn ändert oder entfernt, trifft genau
 * diesen Eintrag. Nichts liegt nur im Arbeitsspeicher, nichts geht beim nächsten Start ein zweites Mal hinaus.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { Ausgang } from '../src/ablage/zentral-ausgang';
import { SyncDienst } from '../src/ablage/zentral-dienst';
import { arbeitsspeicherZwischenspeicher, ausgangSchluessel, type AusgangEintrag, type ZentralZwischenspeicher } from '../src/ablage/zentral-zwischenspeicher';

const json = (wert: unknown) => new Response(JSON.stringify(wert), { status: 200, headers: { 'Content-Type': 'application/json' } });

const angehalten: { anhalten(): void }[] = [];
afterEach(() => {
  for (const a of angehalten.splice(0)) a.anhalten();
});

function dienst() {
  const gesendet: string[] = [];
  const netz = { an: false };
  const abrufen: typeof fetch = async (eingabe, init) => {
    if (!netz.an) throw new TypeError('Netz aus');
    const pfad = new URL(String(eingabe)).searchParams.get('pfad') ?? '';
    const { text } = JSON.parse(String(init?.body)) as { text: string };
    gesendet.push(`${pfad}:${text}`);
    return json({ fassung: `f-${text.length}`, text, zusammengefuehrt: false, bereich_fassung: 1 });
  };
  return { abrufen, gesendet, netz };
}

function ausgang(speicher: ZentralZwischenspeicher, geraet: string, abrufen: typeof fetch) {
  const a = new Ausgang({ dienst: new SyncDienst({ schnittstelle: 'http://d/api/v1', geraet, abrufen }), speicher, sperren: null, wiederholenAbMs: 5, wiederholenBisMs: 5 });
  angehalten.push(a);
  return a;
}

describe('Übernehmen, wenn das Gerät nichts mehr ablegen kann', () => {
  it('was sich nicht neu ablegen lässt, gehört dem Tab unter altem Namen; gesendet, ist es aus dem Gerät, nichts kommt zweimal', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, pfad: string): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad, text: pfad, basisText: '', kette: `k${folge}` }) as AusgangEintrag;
    for (const e of [alt(1, 'A.md'), alt(2, 'B.md'), alt(3, 'C.md')]) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const ablegen = speicher.ausgang.schreiben;
    let platz = 1;
    speicher.ausgang = { ...speicher.ausgang, schreiben: (k, e) => (platz-- > 0 ? ablegen(k, e) : Promise.reject(new DOMException('voll', 'QuotaExceededError'))) };
    const d = dienst();
    const a = ausgang(speicher, 'neu-1', d.abrufen);
    await a.geladen();
    expect(a.liste().map((e) => [e.pfad, e.geraet])).toEqual([['A.md', 'neu-1'], ['B.md', 'alt'], ['C.md', 'alt']]);
    const imGeraet = async () => (await speicher.ausgang.alle()).map((e) => [e.geraet, e.pfad]).sort();
    expect(await imGeraet()).toEqual([['alt', 'B.md'], ['alt', 'C.md'], ['neu-1', 'A.md']]);
    d.netz.an = true;
    await a.allesSenden();
    expect({ gesendet: d.gesendet, imGeraet: await imGeraet() }).toEqual({ gesendet: ['A.md:A.md', 'B.md:B.md', 'C.md:C.md'], imGeraet: [] });
    a.anhalten();
    const b = ausgang(speicher, 'neu-2', d.abrufen);
    await b.geladen();
    await b.allesSenden();
    expect({ liste: b.liste(), gesendet: d.gesendet.length }).toEqual({ liste: [], gesendet: 3 });
  });

  it('ein übernommener Eintrag unter altem Namen bleibt beim Umschreiben unter diesem Namen: nichts bleibt im Gerät zurück', async () => {
    const speicher = arbeitsspeicherZwischenspeicher();
    const alt = (folge: number, pfad: string): AusgangEintrag =>
      ({ bereich: 'nas:1', geraet: 'alt', nummer: folge, folge, seit: folge, zeit: folge, art: 'text', pfad, text: pfad, basisText: '', kette: `k${folge}`, basisBestaetigt: true }) as AusgangEintrag;
    for (const e of [alt(1, 'A.md'), alt(2, 'B.md')]) await speicher.ausgang.schreiben(ausgangSchluessel(e), e);
    const ablegen = speicher.ausgang.schreiben;
    let platz = 1;
    speicher.ausgang = { ...speicher.ausgang, schreiben: (k, e) => (platz-- > 0 ? ablegen(k, e) : Promise.reject(new DOMException('voll', 'QuotaExceededError'))) };
    const d = dienst();
    const a = ausgang(speicher, 'neu-1', d.abrufen);
    await a.geladen();
    expect(a.liste().map((e) => [e.pfad, e.geraet])).toEqual([['A.md', 'neu-1'], ['B.md', 'alt']]);
    // Wieder Platz; der Eintrag wird umgeschrieben (wie nach einer Wahl oder beim Nachziehen).
    platz = Infinity;
    await a.umbauen('nas:1', (k) => {
      const b = k.eintraege().find((e) => e.pfad === 'B.md')!;
      k.ersetzen(b, { ...b, text: 'B neu' });
    });
    const imGeraet = async () => (await speicher.ausgang.alle()).map((e) => [e.geraet, e.pfad, e.text]).sort();
    expect(await imGeraet()).toEqual([['alt', 'B.md', 'B neu'], ['neu-1', 'A.md', 'A.md']]);
    d.netz.an = true;
    await a.allesSenden();
    expect({ gesendet: d.gesendet, imGeraet: await imGeraet() }).toEqual({ gesendet: ['A.md:A.md', 'B.md:B neu'], imGeraet: [] });
  });
});
