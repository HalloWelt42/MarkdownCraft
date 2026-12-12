/**
 * Was im Ausgang liegt, liegt sonst nirgends: Es gilt erst als abgelegt, wenn die Transaktion festgeschrieben
 * ist. Scheitert das (etwa Speicher des Browsers voll), ruft die Ablage `abgelegt` nicht; das Speichern wartet dann auf
 * die Antwort des Dienstes, und bleibt die aus, meldet es den Fehler und nimmt den Text aus dem Ausgang: Die Seite und
 * der Ausgang sagen dasselbe, und nichts geht später still hinaus.
 */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Datenbank } from '../src/ablage/idb';
import { idbSpeicher } from '../src/ablage/zuletzt';
import { ZentralAnschluss, ZentralArbeitsbereich } from '../src/ablage/zentral';
import {
  arbeitsspeicherZwischenspeicher,
  BEREIT_DB_FASSUNG,
  BEREIT_SPEICHER,
  idbZwischenspeicher,
  ZENTRAL_DB_FASSUNG,
  ZENTRAL_SPEICHER,
  type ZentralZwischenspeicher,
} from '../src/ablage/zentral-zwischenspeicher';
import { festschreibenScheitert } from './zentral-hilfe';

const aufraeumen: (() => void)[] = [];
afterEach(() => {
  for (const a of aufraeumen.splice(0)) a();
});

describe('Ausgang in IndexedDB: abgelegt heißt festgeschrieben', () => {
  it('scheitert das Festschreiben nach der gelungenen Anfrage, scheitert das Schreiben in den Ausgang', async () => {
    const name = `ausgang-${Math.random()}`;
    const db = new Datenbank(name, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG);
    const speicher = idbZwischenspeicher(db, new Datenbank(`${name}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG));
    aufraeumen.push(festschreibenScheitert(name, ZENTRAL_SPEICHER.ausgang));
    // Nur auf die einzelne Anfrage zu warten, hielte den Eintrag für abgelegt, obwohl er nie festgeschrieben wurde.
    await expect(idbSpeicher(db, ZENTRAL_SPEICHER.ausgang).schreiben('k', 'eins')).resolves.toBeUndefined();
    await expect(speicher.ausgang.schreiben('k', { text: 'zwei' } as never)).rejects.toBeTruthy();
    expect(await speicher.ausgang.alle()).toEqual([]);
  });
});

describe('Schreiben in der Ablage "zentral", wenn das Gerät nicht ablegen kann', () => {
  const VOLL = () => new DOMException('Der Speicher ist voll', 'QuotaExceededError');
  const json = (wert: unknown) => new Response(JSON.stringify(wert), { status: 200, headers: { 'Content-Type': 'application/json' } });

  /**
   * Ein Bereich, dessen Ausgang im Gerät nichts ablegen kann; der Dienst nimmt jeden Text an. Mit `ohneAntwort` erreicht
   * jede Anfrage den Dienst vielleicht, ihre Antwort aber nie (Verbindung reißt ab).
   */
  function bereichMitVollemSpeicher(o: { ohneAntwort?: boolean } = {}) {
    const speicher: ZentralZwischenspeicher = arbeitsspeicherZwischenspeicher();
    const geraet = { voll: true };
    const ablegen = speicher.ausgang.schreiben;
    speicher.ausgang = { ...speicher.ausgang, schreiben: (k, e) => (geraet.voll ? Promise.reject(VOLL()) : ablegen(k, e)) };
    const anfragen: string[] = [];
    const anschluss = new ZentralAnschluss({
      anbindung: { schnittstelle: 'http://d/api/v1' },
      abrufen: async (_eingabe, init) => {
        const { text } = JSON.parse(String(init?.body)) as { text: string };
        anfragen.push(text);
        if (o.ohneAntwort) throw new TypeError('Verbindung abgerissen');
        return json({ fassung: `f-${text.length}`, text, zusammengefuehrt: false, bereich_fassung: 1 });
      },
      zwischenspeicher: speicher,
      sse: () => ({ schliessen() {} }),
      ausgang: { sperren: null, wiederholenAbMs: 60_000, wiederholenBisMs: 60_000 },
    });
    const bereich = new ZentralArbeitsbereich(anschluss, { id: 'nas:1', speicher: 'nas', name: 'Test', fassung: 0 }, 0);
    aufraeumen.push(() => bereich.schliessen(), () => anschluss.anhalten());
    return { anschluss, bereich, anfragen, geraet };
  }

  it('ohne Verbindung: nicht als abgelegt gemeldet, das Speichern meldet den vollen Speicher, und nichts geht später hinaus', async () => {
    const { anschluss, bereich, anfragen } = bereichMitVollemSpeicher();
    anschluss.dienst.verbindungMelden('getrennt');
    let abgelegt = false;
    const r = await bereich.schreibeText('a.md', 'Text', { basisText: '', abgelegt: () => (abgelegt = true) });
    expect(abgelegt).toBe(false);
    expect(r).toMatchObject({ ok: false, fehler: { art: 'ablage_voll', pfad: 'a.md' } });
    const bild = await bereich.schreibeBinaer('bild.png', new Uint8Array([1, 2, 3]), { abgelegt: () => (abgelegt = true) });
    expect(abgelegt).toBe(false);
    expect(bild).toMatchObject({ ok: false, fehler: { art: 'ablage_voll', pfad: 'bild.png' } });
    // Die Seite meldet "nicht gespeichert" und baut nicht darauf auf: Im Ausgang liegt nichts mehr davon.
    expect(anschluss.ausgang.liste()).toEqual([]);
    anschluss.dienst.verbindungMelden('verbunden');
    await anschluss.ausgang.allesSenden();
    expect(anfragen).toEqual([]);
  });

  it('ohne Verbindung, und ein älterer Stand liegt schon im Gerät: der bleibt und geht hinaus, nur der neue Text nicht', async () => {
    const { anschluss, bereich, anfragen, geraet } = bereichMitVollemSpeicher();
    anschluss.dienst.verbindungMelden('getrennt');
    geraet.voll = false;
    expect(await bereich.schreibeText('a.md', 'Alt', { basisText: '' })).toMatchObject({ ok: true });
    geraet.voll = true;
    const r = await bereich.schreibeText('a.md', 'Alt und neu', { basisText: 'Alt' });
    expect(r).toMatchObject({ ok: false, fehler: { art: 'ablage_voll' } });
    expect(anschluss.ausgang.liste().map((e) => e.text)).toEqual(['Alt']);
    expect((await anschluss.speicher.ausgang.alle()).map((e) => e.text)).toEqual(['Alt']);
    anschluss.dienst.verbindungMelden('verbunden');
    await anschluss.ausgang.allesSenden();
    expect(anfragen).toEqual(['Alt']);
  });

  it('ging der Text hinaus und blieb nur die Antwort aus, bleibt er im Ausgang und gilt als übergeben', async () => {
    const { anschluss, bereich, anfragen } = bereichMitVollemSpeicher({ ohneAntwort: true });
    anschluss.dienst.verbindungMelden('verbunden');
    let abgelegt = false;
    const r = await bereich.schreibeText('a.md', 'Text', { basisText: '', abgelegt: () => (abgelegt = true) });
    // Der Dienst hat ihn vielleicht: Zurücknehmen hieße, Neueres auf einer Basis zu senden, die er nicht mehr hat.
    expect(abgelegt).toBe(false);
    expect(anfragen).toEqual(['Text']);
    expect(r).toMatchObject({ ok: true });
    expect(anschluss.ausgang.liste()).toMatchObject([{ text: 'Text', offen: { eintragText: 'Text' } }]);
  });

  it('mit Verbindung: nicht als abgelegt gemeldet, das Speichern endet mit der Antwort des Dienstes', async () => {
    const { anschluss, bereich } = bereichMitVollemSpeicher();
    anschluss.dienst.verbindungMelden('verbunden');
    let abgelegt = false;
    const r = await bereich.schreibeText('a.md', 'Text', { basisText: '', abgelegt: () => (abgelegt = true) });
    expect(abgelegt).toBe(false);
    expect(r).toMatchObject({ ok: true, wert: { text: 'Text', zusammengefuehrt: false } });
  });
});
