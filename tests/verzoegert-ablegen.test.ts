/**
 * Verzögertes Ablegen beim Verlassen der Seite: Einstellungen und die zuletzt verarbeitete Fassung eines
 * zentralen Bereichs werden erst nach einer Pause abgelegt. Lädt oder schließt die Seite in dieser Pause, ging die
 * letzte Änderung verloren. Jetzt legen `pagehide` und `visibilitychange` auf hidden sie sofort ab, genau einmal.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { flushSync } from 'svelte';
import { alleJetztAblegen, VerzoegertesAblegen } from '../src/kern/verzoegert-ablegen';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { Datenbank } from '../src/ablage/idb';
import { ZENTRAL_VORGABEN, ZentralAnschluss } from '../src/ablage/zentral';
import {
  arbeitsspeicherZwischenspeicher,
  BEREIT_DB_FASSUNG,
  BEREIT_SPEICHER,
  idbZwischenspeicher,
  VERZEICHNIS_SCHLUESSEL,
  ZENTRAL_DB_FASSUNG,
  ZENTRAL_SPEICHER,
  type Verzeichnis,
} from '../src/ablage/zentral-zwischenspeicher';

/** Fenster eines Tabs, so weit das Ablegen es braucht: `pagehide` und `visibilitychange` mit Sichtbarkeit. */
function fensterAttrappe(): { fenster: Window; verlassen(): void; sichtbarkeit(zustand: DocumentVisibilityState): void } {
  const dokument = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  const fenster = Object.assign(new EventTarget(), { document: dokument }) as unknown as Window;
  return {
    fenster,
    verlassen: () => fenster.dispatchEvent(new Event('pagehide')),
    sichtbarkeit: (zustand) => {
      dokument.visibilityState = zustand;
      dokument.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

describe('VerzoegertesAblegen', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function aufbau(mitFenster = true) {
    const abgelegt: string[] = [];
    const f = fensterAttrappe();
    const ablage = new VerzoegertesAblegen<string>(async (s) => void abgelegt.push(s), 150, mitFenster ? f.fenster : undefined);
    return { abgelegt, ablage, ...f };
  }

  it('legt nach der Pause nur den letzten Stand ab', () => {
    const { abgelegt, ablage } = aufbau();
    ablage.vormerken('a');
    vi.advanceTimersByTime(100);
    ablage.vormerken('b');
    vi.advanceTimersByTime(149);
    expect(abgelegt).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(abgelegt).toEqual(['b']);
  });

  it('pagehide legt den offenen Stand sofort ab, die Pause danach nicht noch einmal', () => {
    const { abgelegt, ablage, verlassen } = aufbau();
    ablage.vormerken('neu');
    verlassen();
    expect(abgelegt).toEqual(['neu']);
    vi.advanceTimersByTime(1000);
    verlassen();
    expect(abgelegt).toEqual(['neu']);
  });

  it('Wechsel in den Hintergrund legt sofort ab, die Rückkehr nicht', () => {
    const { abgelegt, ablage, sichtbarkeit } = aufbau();
    ablage.vormerken('neu');
    sichtbarkeit('visible');
    expect(abgelegt).toEqual([]);
    sichtbarkeit('hidden');
    expect(abgelegt).toEqual(['neu']);
  });

  it('erst hidden, dann pagehide (Schließen eines Tabs): genau einmal abgelegt', () => {
    const { abgelegt, ablage, sichtbarkeit, verlassen } = aufbau();
    ablage.vormerken('neu');
    sichtbarkeit('hidden');
    verlassen();
    vi.advanceTimersByTime(1000);
    expect(abgelegt).toEqual(['neu']);
  });

  it('ohne offenen Stand legt das Verlassen nichts ab', () => {
    const { abgelegt, verlassen, sichtbarkeit } = aufbau();
    verlassen();
    sichtbarkeit('hidden');
    expect(abgelegt).toEqual([]);
  });

  it('der Abbau legt Offenes ab und meldet sich vom Fenster ab', () => {
    const { abgelegt, ablage, fenster, verlassen, sichtbarkeit } = aufbau();
    const ab = vi.spyOn(fenster, 'removeEventListener');
    const abDokument = vi.spyOn(fenster.document, 'removeEventListener');
    ablage.vormerken('offen');
    ablage.abbauen();
    expect(abgelegt).toEqual(['offen']);
    expect(ab).toHaveBeenCalledWith('pagehide', expect.any(Function));
    expect(abDokument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    // Danach hört es nicht mehr aufs Fenster: Was jetzt noch kommt, legt nur die Pause ab.
    ablage.vormerken('spaeter');
    verlassen();
    sichtbarkeit('hidden');
    expect(abgelegt).toEqual(['offen']);
    vi.advanceTimersByTime(150);
    expect(abgelegt).toEqual(['offen', 'spaeter']);
  });

  it('wird das Ablegen später abgelehnt, bleibt der Stand; nur ein neuer Anlass versucht es wieder, keine Schleife', async () => {
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const voll = new Error('Speicher voll');
    const abgelegt: string[] = [];
    let versuche = 0;
    let scheitern = true;
    const f = fensterAttrappe();
    // Wie ein Speicher, der erst nach einer Weile meldet, dass es nicht geklappt hat
    const ablage = new VerzoegertesAblegen<string>(async (s) => {
      versuche++;
      await new Promise((weiter) => setTimeout(weiter, 5));
      if (scheitern) throw voll;
      abgelegt.push(s);
    }, 150, f.fenster);
    ablage.vormerken('offen');
    await vi.advanceTimersByTimeAsync(155);
    expect({ versuche, meldungen: konsole.mock.calls }).toEqual({ versuche: 1, meldungen: [[voll]] });
    // Ohne neuen Anlass kein neuer Versuch
    await vi.advanceTimersByTimeAsync(60_000);
    expect(versuche).toBe(1);
    // Jeder Anlass ein Versuch und eine Meldung: Verlassen, Abbruch von außen
    f.verlassen();
    await vi.advanceTimersByTimeAsync(5);
    expect(() => ablage.jetzt()).not.toThrow();
    await vi.advanceTimersByTimeAsync(5);
    expect({ versuche, meldungen: konsole.mock.calls.length }).toEqual({ versuche: 3, meldungen: 3 });
    // Der nächste Anlass, an dem das Ablegen gelingt, legt den Stand ab, danach keiner mehr.
    scheitern = false;
    f.sichtbarkeit('hidden');
    await vi.advanceTimersByTimeAsync(5);
    expect(abgelegt).toEqual(['offen']);
    f.verlassen();
    await vi.advanceTimersByTimeAsync(1000);
    expect({ abgelegt, versuche }).toEqual({ abgelegt: ['offen'], versuche: 4 });
    konsole.mockRestore();
  });

  it('wirft das Ablegen gleich, gilt dasselbe wie bei einer Ablehnung', async () => {
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const abgelegt: string[] = [];
    let scheitern = true;
    const f = fensterAttrappe();
    const ablage = new VerzoegertesAblegen<string>(((s: string) => {
      if (scheitern) throw new Error('Speicher gesperrt');
      abgelegt.push(s);
      return Promise.resolve();
    }), 150, f.fenster);
    ablage.vormerken('offen');
    expect(() => f.verlassen()).not.toThrow();
    await vi.advanceTimersByTimeAsync(0);
    scheitern = false;
    f.verlassen();
    expect(abgelegt).toEqual(['offen']);
    expect(konsole).toHaveBeenCalledTimes(1);
    konsole.mockRestore();
  });

  it('scheitert das Ablegen, legt der nächste Anlass den neueren Stand ab, den überholten nie', async () => {
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const abgelegt: string[] = [];
    // "alt" scheitert erst, nachdem "neu" schon abgelegt ist
    const ablage = new VerzoegertesAblegen<string>(async (s) => {
      await new Promise((weiter) => setTimeout(weiter, s === 'alt' ? 500 : 5));
      if (s === 'alt') throw new Error('Speicher voll');
      abgelegt.push(s);
    }, 150);
    ablage.vormerken('alt');
    await vi.advanceTimersByTimeAsync(150);
    ablage.vormerken('neu');
    await vi.advanceTimersByTimeAsync(155);
    expect(abgelegt).toEqual(['neu']);
    await vi.advanceTimersByTimeAsync(500);
    expect(konsole).toHaveBeenCalledTimes(1);
    ablage.abbauen();
    await vi.advanceTimersByTimeAsync(1000);
    expect(abgelegt).toEqual(['neu']);
    konsole.mockRestore();
  });

  it('alter Fehlschlag nach neuerem, schon abgelegtem Stand: nichts Altes kommt zurück', async () => {
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Jedes Ablegen erfüllt oder lehnt der Test von Hand ab, in beliebiger Reihenfolge.
    const laeufe: { stand: string; gelingt(): void; scheitert(): void }[] = [];
    const abgelegt: string[] = [];
    const f = fensterAttrappe();
    const ablage = new VerzoegertesAblegen<string>(
      (stand) =>
        new Promise<void>((gelingt, scheitert) =>
          laeufe.push({ stand, gelingt: () => (abgelegt.push(stand), gelingt()), scheitert: () => scheitert(new Error('Speicher voll')) }),
        ),
      150,
      f.fenster,
    );
    ablage.vormerken('A');
    f.sichtbarkeit('hidden');
    ablage.vormerken('B');
    f.verlassen();
    expect(laeufe.map((l) => l.stand)).toEqual(['A', 'B']);
    // B ist abgelegt, erst danach scheitert das ältere A: A darf nicht wieder als offen gelten.
    laeufe[1].gelingt();
    laeufe[0].scheitert();
    await vi.advanceTimersByTimeAsync(0);
    f.sichtbarkeit('visible');
    f.sichtbarkeit('hidden');
    f.verlassen();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(laeufe.map((l) => l.stand)).toEqual(['A', 'B']);
    expect(abgelegt).toEqual(['B']);
    konsole.mockRestore();
  });

  it('legt das Ablegen selbst wieder etwas vor (wie ein Effekt), entsteht keine enge Schleife', async () => {
    let versuche = 0;
    const ablage: VerzoegertesAblegen<number> = new VerzoegertesAblegen<number>(async (n) => {
      versuche++;
      if (n < 3) ablage.vormerken(n + 1);
    }, 150);
    ablage.vormerken(0);
    await vi.advanceTimersByTimeAsync(150);
    expect(versuche).toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(versuche).toBe(4);
  });

  it('ohne Fenster gilt nur die Pause', () => {
    const { abgelegt, ablage, verlassen } = aufbau(false);
    ablage.vormerken('neu');
    verlassen();
    expect(abgelegt).toEqual([]);
    vi.advanceTimersByTime(150);
    expect(abgelegt).toEqual(['neu']);
  });
});

describe('Alle offenen Stände vor dem Beenden der Desktop-App', () => {
  it('alleJetztAblegen legt jeden offenen Stand ab und ist erst erfüllt, wenn das Ablegen fertig ist', async () => {
    let fertig: () => void = () => undefined;
    const abgelegt: string[] = [];
    const ablage = new VerzoegertesAblegen<string>((s) => {
      abgelegt.push(s);
      return new Promise<void>((r) => (fertig = r));
    }, 60_000);
    ablage.vormerken('neu');
    let erfuellt = false;
    const alle = alleJetztAblegen().then(() => (erfuellt = true));
    expect(abgelegt).toEqual(['neu']);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(erfuellt).toBe(false);
    fertig();
    await alle;
    expect(erfuellt).toBe(true);
    ablage.abbauen();
  });

  it('eine abgebaute Instanz gehört nicht mehr dazu', async () => {
    const abgelegt: string[] = [];
    const ablage = new VerzoegertesAblegen<string>(async (s) => void abgelegt.push(s), 60_000);
    ablage.abbauen();
    ablage.vormerken('nach dem Abbau');
    await alleJetztAblegen();
    expect(abgelegt).toEqual([]);
    await ablage.jetzt();
  });
});

describe('Einstellungen beim Verlassen der Seite', () => {
  const SCHLUESSEL = 'klartext.einstellungen';
  const abgelegt = () => JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '{}') as Record<string, unknown>;
  const schreibvorgaenge = () => setItem.mock.calls.filter(([k]) => k === SCHLUESSEL).length;
  let setItem: MockInstance<Storage['setItem']>;

  /** Sichtbarkeit der Seite (jsdom kennt nur sichtbar); null nimmt die Vorgabe zurück. */
  function sichtbarkeit(zustand: DocumentVisibilityState | null): void {
    if (zustand === null) delete (document as unknown as Record<string, unknown>).visibilityState;
    else Object.defineProperty(document, 'visibilityState', { value: zustand, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    flushSync();
    // Was vom Laden des Moduls oder vom letzten Fall noch in der Pause liegt, zuerst ablegen.
    window.dispatchEvent(new Event('pagehide'));
    localStorage.removeItem(SCHLUESSEL);
    setItem = vi.spyOn(Storage.prototype, 'setItem');
  });

  afterEach(() => {
    sichtbarkeit(null);
    setItem.mockRestore();
    zuruecksetzen();
    flushSync();
    window.dispatchEvent(new Event('pagehide'));
    localStorage.removeItem(SCHLUESSEL);
  });

  it('Neuladen gleich nach einer Änderung: pagehide legt sie sofort ab', () => {
    einstellungen.schriftgroesse = 20;
    flushSync();
    expect(abgelegt().schriftgroesse).toBeUndefined();
    window.dispatchEvent(new Event('pagehide'));
    expect(abgelegt().schriftgroesse).toBe(20);
  });

  it('Wechsel in den Hintergrund legt sofort ab', () => {
    einstellungen.farbschema = 'dunkel';
    flushSync();
    sichtbarkeit('visible');
    expect(abgelegt().farbschema).toBeUndefined();
    sichtbarkeit('hidden');
    expect(abgelegt().farbschema).toBe('dunkel');
  });

  it('die offene Änderung genau einmal abgelegt: hidden, pagehide und die Pause danach', async () => {
    einstellungen.schriftgroesse = 21;
    flushSync();
    sichtbarkeit('hidden');
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((r) => setTimeout(r, 300));
    expect(schreibvorgaenge()).toBe(1);
    expect(abgelegt().schriftgroesse).toBe(21);
  });

  it('scheitert das Ablegen (Speicher voll), bleibt die Änderung und geht beim nächsten Anlass hinaus', async () => {
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setItem.mockImplementationOnce(() => {
      throw new DOMException('Speicher voll', 'QuotaExceededError');
    });
    einstellungen.schriftgroesse = 23;
    flushSync();
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((weiter) => setTimeout(weiter, 0));
    expect(setItem.mock.calls.map(([k]) => k)).toEqual([SCHLUESSEL]);
    expect(abgelegt().schriftgroesse).toBeUndefined();
    expect(konsole).toHaveBeenCalledTimes(1);
    sichtbarkeit('hidden');
    expect(abgelegt().schriftgroesse).toBe(23);
    konsole.mockRestore();
  });

  it('ohne Verlassen bleibt es bei der Pause', async () => {
    einstellungen.schriftgroesse = 22;
    flushSync();
    expect(schreibvorgaenge()).toBe(0);
    await new Promise((r) => setTimeout(r, 300));
    expect(schreibvorgaenge()).toBe(1);
    expect(abgelegt().schriftgroesse).toBe(22);
  });
});

describe('Gemerkte Fassung eines zentralen Bereichs beim Verlassen', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  /**
   * Ein Anschluss, ohne Dienst oder mit `abrufen`; im Gerät liegt anfangs `vorher`. Jedes gelungene Schreiben des
   * Verzeichnisses wird als Kopie festgehalten. `stoerung`: so oft scheitert das Lesen des Verzeichnisses (gleich) und
   * sein Schreiben (erst nach 5 ms, wie ein Speicher, der voll ist).
   */
  async function aufbau(
    abrufen: typeof fetch = async () => Promise.reject(new TypeError('nicht gebraucht')),
    vorher?: Verzeichnis,
    stoerung: { lesen?: number; schreiben?: number } = {},
  ) {
    const f = fensterAttrappe();
    const zwischenspeicher = arbeitsspeicherZwischenspeicher();
    if (vorher) await zwischenspeicher.verzeichnis.schreiben(VERZEICHNIS_SCHLUESSEL, vorher);
    const geschrieben: Verzeichnis[] = [];
    const versuche = { lesen: 0, schreiben: 0 };
    const { lesen, schreiben } = zwischenspeicher.verzeichnis;
    zwischenspeicher.verzeichnis.lesen = async (s) => {
      if (s === VERZEICHNIS_SCHLUESSEL && versuche.lesen++ < (stoerung.lesen ?? 0)) throw new Error('IndexedDB gerade nicht lesbar');
      return lesen(s);
    };
    zwischenspeicher.verzeichnis.schreiben = (s, v) => {
      if (s !== VERZEICHNIS_SCHLUESSEL) return schreiben(s, v);
      if (versuche.schreiben++ < (stoerung.schreiben ?? 0)) return new Promise((_, nein) => setTimeout(() => nein(new Error('Speicher voll')), 5));
      geschrieben.push(structuredClone(v));
      return schreiben(s, v);
    };
    const anschluss = new ZentralAnschluss({
      anbindung: { schnittstelle: 'http://d/api/v1' },
      abrufen,
      zwischenspeicher,
      fenster: f.fenster,
      ausgang: { sperren: null },
      bereithalten: () => ({ bereiche: 0, texteBytes: 0 }),
    });
    return {
      anschluss,
      seit: () => geschrieben.map((v) => v.seit),
      zuletzt: () => geschrieben.at(-1),
      imGeraet: () => lesen(VERZEICHNIS_SCHLUESSEL),
      versuche,
      ...f,
    };
  }

  it('pagehide legt die zuletzt verarbeitete Fassung sofort ab, die Pause danach nicht noch einmal', async () => {
    const { anschluss, seit, verlassen } = await aufbau();
    await anschluss.seitMerken('nas:1', 6);
    await anschluss.seitMerken('nas:1', 7);
    expect(seit()).toEqual([]);
    verlassen();
    expect(seit()).toEqual([{ 'nas:1': 7 }]);
    vi.advanceTimersByTime(ZENTRAL_VORGABEN.seitMerkenMs * 2);
    expect(seit()).toEqual([{ 'nas:1': 7 }]);
    anschluss.anhalten();
    expect(seit()).toEqual([{ 'nas:1': 7 }]);
  });

  it('Wechsel in den Hintergrund legt sofort ab', async () => {
    const { anschluss, seit, sichtbarkeit } = await aufbau();
    await anschluss.seitMerken('nas:1', 3);
    sichtbarkeit('hidden');
    expect(seit()).toEqual([{ 'nas:1': 3 }]);
    anschluss.anhalten();
  });

  it('Anhalten legt die offene Fassung noch ab und hört danach nicht mehr aufs Fenster', async () => {
    const { anschluss, seit, verlassen } = await aufbau();
    await anschluss.seitMerken('nas:1', 9);
    anschluss.anhalten();
    expect(seit()).toEqual([{ 'nas:1': 9 }]);
    verlassen();
    vi.advanceTimersByTime(ZENTRAL_VORGABEN.seitMerkenMs * 2);
    expect(seit()).toEqual([{ 'nas:1': 9 }]);
  });

  it('ohne Verlassen bleibt es bei der Pause', async () => {
    const { anschluss, seit } = await aufbau();
    await anschluss.seitMerken('nas:1', 4);
    vi.advanceTimersByTime(ZENTRAL_VORGABEN.seitMerkenMs - 1);
    expect(seit()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(seit()).toEqual([{ 'nas:1': 4 }]);
    anschluss.anhalten();
  });

  describe('gemerkte Fassung gegen frisch geladenes Verzeichnis', () => {
    const json = (wert: unknown) => new Response(JSON.stringify(wert), { status: 200, headers: { 'Content-Type': 'application/json' } });
    /** Der Dienst kennt "nas:1"; "nas:alt" aus dem Gerät liegt inzwischen im Papierkorb. */
    const dienst: typeof fetch = async (eingabe) => {
      const adresse = String(eingabe);
      if (adresse.endsWith('/speicher')) return json([{ id: 'nas', name: 'NAS', erreichbar: true, meldung: '' }]);
      if (adresse.endsWith('/bereiche')) return json([{ id: 'nas:1', speicher: 'nas', name: 'Eins', fassung: 7 }]);
      throw new TypeError('nicht gebraucht');
    };
    const imGeraet: Verzeichnis = { speicher: [], bereiche: [{ id: 'nas:alt', speicher: 'nas', name: 'Alt', fassung: 1 }], seit: {} };

    function erwartet(abgelegt: Verzeichnis | undefined) {
      expect(abgelegt?.speicher.map((s) => s.id)).toEqual(['nas']);
      expect(abgelegt?.bereiche.map((b) => b.id)).toEqual(['nas:1']);
      expect(abgelegt?.seit).toEqual({ 'nas:1': 5 });
    }

    it('Pause: abgelegt werden Speicher und Bereiche vom Dienst, nicht die aus dem Gerät', async () => {
      const { anschluss, zuletzt } = await aufbau(dienst, imGeraet);
      await anschluss.seitMerken('nas:1', 5);
      expect((await anschluss.verzeichnisLaden()).frisch).toBe(true);
      vi.advanceTimersByTime(ZENTRAL_VORGABEN.seitMerkenMs);
      erwartet(zuletzt());
      anschluss.anhalten();
    });

    it('Verlassen: abgelegt werden Speicher und Bereiche vom Dienst, nicht die aus dem Gerät', async () => {
      const { anschluss, zuletzt, verlassen } = await aufbau(dienst, imGeraet);
      await anschluss.seitMerken('nas:1', 5);
      await anschluss.verzeichnisLaden();
      verlassen();
      erwartet(zuletzt());
      anschluss.anhalten();
    });

    /** Ein Dienst, der erst antwortet, wenn `antworten` gerufen ist. */
    function zoegernderDienst() {
      let antworten: () => void = () => undefined;
      const tor = new Promise<void>((weiter) => (antworten = weiter));
      const abrufen: typeof fetch = async (eingabe, init) => {
        await tor;
        return dienst(eingabe, init);
      };
      return { abrufen, antworten };
    }

    /** Zeitpunkt der eigenen Änderung: gleich nach dem Start des Ladens (Gerät wird noch gelesen) oder mit der Anfrage unterwegs. */
    const ZEITPUNKTE = [
      ['gleich nach dem Start', () => Promise.resolve()],
      ['mit der Anfrage unterwegs', () => vi.advanceTimersByTimeAsync(0)],
    ] as const;

    it.each(ZEITPUNKTE)('Laden läuft (%s), währenddessen wird ein Bereich angelegt: er bleibt, im Arbeitsspeicher wie im Gerät', async (_, warten) => {
      const { abrufen, antworten } = zoegernderDienst();
      const { anschluss, zuletzt } = await aufbau(abrufen, imGeraet);
      const laden = anschluss.verzeichnisLaden();
      await warten();
      await anschluss.bereichMerken({ id: 'nas:2', speicher: 'nas', name: 'Neu', fassung: 1 });
      antworten();
      const { verzeichnis, frisch } = await laden;
      expect(frisch).toBe(true);
      expect(verzeichnis.bereiche.map((b) => b.id)).toEqual(['nas:1', 'nas:2']);
      expect(zuletzt()?.bereiche.map((b) => b.id)).toEqual(['nas:1', 'nas:2']);
      expect(await anschluss.ablage('nas').berechtigung('nas:2')).toBe('erteilt');
      anschluss.anhalten();
    });

    it.each(ZEITPUNKTE)('Laden läuft (%s), währenddessen kommt ein Bereich in den Papierkorb: er taucht nicht wieder auf', async (_, warten) => {
      const { abrufen, antworten } = zoegernderDienst();
      const { anschluss, zuletzt } = await aufbau(abrufen, imGeraet);
      const laden = anschluss.verzeichnisLaden();
      await warten();
      await anschluss.bereichVergessen('nas:1');
      antworten();
      expect((await laden).verzeichnis.bereiche).toEqual([]);
      expect(zuletzt()?.bereiche).toEqual([]);
      expect(await anschluss.ablage('nas').berechtigung('nas:1')).toBe('fehlt');
      anschluss.anhalten();
    });

    it('ein danach gemerkter Bereich bleibt, ein vergessener kommt nicht wieder', async () => {
      const { anschluss, zuletzt, verlassen } = await aufbau(dienst, imGeraet);
      await anschluss.seitMerken('nas:1', 5);
      await anschluss.verzeichnisLaden();
      await anschluss.bereichMerken({ id: 'nas:2', speicher: 'nas', name: 'Neu', fassung: 1 });
      await anschluss.bereichVergessen('nas:1');
      verlassen();
      expect(zuletzt()?.bereiche.map((b) => b.id)).toEqual(['nas:2']);
      expect(zuletzt()?.seit).toEqual({ 'nas:1': 5 });
      anschluss.anhalten();
    });
  });

  describe('Verzeichnis im Gerät nicht lesbar oder nicht schreibbar', () => {
    const vorher: Verzeichnis = {
      speicher: [{ id: 'nas', name: 'NAS', erreichbar: true, meldung: '' }],
      bereiche: [{ id: 'nas:1', speicher: 'nas', name: 'Eins', fassung: 1 }],
      seit: { 'nas:1': 3 },
    };
    let konsole: MockInstance<typeof console.error>;
    beforeEach(() => void (konsole = vi.spyOn(console, 'error').mockImplementation(() => undefined)));
    afterEach(() => konsole.mockRestore());

    it('Lesen scheitert einmal: nichts Ungelesenes wird abgelegt, der nächste Zugriff liest neu', async () => {
      const { anschluss, seit, imGeraet, verlassen, sichtbarkeit } = await aufbau(undefined, vorher, { lesen: 1 });
      await anschluss.seitMerken('nas:1', 4);
      verlassen();
      await vi.advanceTimersByTimeAsync(ZENTRAL_VORGABEN.seitMerkenMs * 2);
      expect(seit()).toEqual([]);
      expect(await imGeraet()).toEqual(vorher);
      expect(konsole).toHaveBeenCalledTimes(1);
      // Der nächste Zugriff liest das abgelegte Verzeichnis; ohne Netz zeigt es die Bereiche wie zuvor.
      const ohneNetz = await anschluss.verzeichnisLaden();
      expect({ frisch: ohneNetz.frisch, bereiche: ohneNetz.verzeichnis.bereiche.map((b) => b.id) }).toEqual({ frisch: false, bereiche: ['nas:1'] });
      expect(await anschluss.ablage('nas').berechtigung('nas:1')).toBe('erteilt');
      await anschluss.seitMerken('nas:1', 5);
      sichtbarkeit('hidden');
      expect(seit()).toEqual([{ 'nas:1': 5 }]);
      expect((await imGeraet())?.bereiche.map((b) => b.id)).toEqual(['nas:1']);
      anschluss.anhalten();
    });

    it('Lesen scheitert, währenddessen wird ein Bereich angelegt: er steht im Arbeitsspeicher und wird abgelegt, sobald gelesen werden kann', async () => {
      const { anschluss, imGeraet } = await aufbau(undefined, vorher, { lesen: 1 });
      const neu = { id: 'nas:2', speicher: 'nas', name: 'Zwei', fassung: 1 };
      await anschluss.bereichMerken(neu);
      expect(await imGeraet()).toEqual(vorher);
      // Der nächste Zugriff (hier ohne Netz) liest das Gerät und legt den vorgemerkten Bereich mit ab
      const ohneNetz = await anschluss.verzeichnisLaden();
      expect(ohneNetz.verzeichnis.bereiche.map((b) => b.id)).toEqual(['nas:1', 'nas:2']);
      expect((await imGeraet())?.bereiche.map((b) => b.id)).toEqual(['nas:1', 'nas:2']);
      expect(await anschluss.ablage('nas').berechtigung('nas:2')).toBe('erteilt');
      anschluss.anhalten();
    });

    it('Lesen scheitert, ein Bereich wird angelegt, das Gerät bleibt unlesbar: im Arbeitsspeicher steht er trotzdem', async () => {
      const { anschluss, imGeraet } = await aufbau(undefined, vorher, { lesen: 99 });
      await anschluss.bereichMerken({ id: 'nas:2', speicher: 'nas', name: 'Zwei', fassung: 1 });
      expect((await anschluss.verzeichnis()).bereiche.map((b) => b.id)).toEqual(['nas:2']);
      expect((await anschluss.verzeichnisLaden()).verzeichnis.bereiche.map((b) => b.id)).toEqual(['nas:2']);
      expect(await imGeraet()).toEqual(vorher);
      anschluss.anhalten();
    });

    it('Lesen scheitert, der Dienst antwortet: frisch zum Anzeigen, abgelegt wird nichts', async () => {
      const dienst: typeof fetch = async (eingabe) => {
        const adresse = String(eingabe);
        if (adresse.endsWith('/speicher')) return json([{ id: 'nas', name: 'NAS', erreichbar: true, meldung: '' }]);
        if (adresse.endsWith('/bereiche')) return json([{ id: 'nas:2', speicher: 'nas', name: 'Zwei', fassung: 2 }]);
        throw new TypeError('nicht gebraucht');
      };
      const json = (wert: unknown) => new Response(JSON.stringify(wert), { status: 200, headers: { 'Content-Type': 'application/json' } });
      const { anschluss, seit, imGeraet } = await aufbau(dienst, vorher, { lesen: 1 });
      const { verzeichnis, frisch } = await anschluss.verzeichnisLaden();
      expect({ frisch, bereiche: verzeichnis.bereiche.map((b) => b.id) }).toEqual({ frisch: true, bereiche: ['nas:2'] });
      expect(seit()).toEqual([]);
      expect(await imGeraet()).toEqual(vorher);
      anschluss.anhalten();
    });

    it('Ablegen wird später abgelehnt: die Fassung bleibt und geht beim nächsten Anlass hinaus, ohne Schleife', async () => {
      const { anschluss, seit, versuche, verlassen, sichtbarkeit } = await aufbau(undefined, vorher, { schreiben: 1 });
      await anschluss.seitMerken('nas:1', 7);
      verlassen();
      await vi.advanceTimersByTimeAsync(5);
      expect({ seit: seit(), versuche: versuche.schreiben, meldungen: konsole.mock.calls.length }).toEqual({ seit: [], versuche: 1, meldungen: 1 });
      // Ohne neuen Anlass kein neuer Versuch
      await vi.advanceTimersByTimeAsync(60_000);
      expect(versuche.schreiben).toBe(1);
      sichtbarkeit('hidden');
      expect(seit()).toEqual([{ 'nas:1': 7 }]);
      anschluss.anhalten();
      expect(versuche.schreiben).toBe(2);
    });
  });
});

describe('IndexedDB beim Verlassen: sofort festschreiben', () => {
  const fassen = () => {
    const name = `verlassen-${Math.random()}`;
    return {
      db: new Datenbank(name, undefined, Object.values(ZENTRAL_SPEICHER), ZENTRAL_DB_FASSUNG),
      bereit: new Datenbank(`${name}-bereit`, undefined, [BEREIT_SPEICHER], BEREIT_DB_FASSUNG),
    };
  };
  /** Erledigt, was ohne neue Aufgabe geschieht (nur Mikroaufgaben): So weit kommt eine Seite nach `pagehide` sicher. */
  const ohneNeueAufgabe = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  it('pagehide: die Transaktion der gemerkten Fassung wird noch in derselben Aufgabe festgeschrieben', async () => {
    const { db, bereit } = fassen();
    const f = fensterAttrappe();
    const anschluss = new ZentralAnschluss({
      anbindung: { schnittstelle: 'http://d/api/v1' },
      abrufen: async () => Promise.reject(new TypeError('nicht gebraucht')),
      zwischenspeicher: idbZwischenspeicher(db, bereit),
      fenster: f.fenster,
      ausgang: { sperren: null },
      bereithalten: () => ({ bereiche: 0, texteBytes: 0 }),
    });
    await anschluss.seitMerken('nas:1', 8);
    const commit = vi.spyOn(IDBTransaction.prototype, 'commit');
    f.verlassen();
    await ohneNeueAufgabe();
    expect(commit).toHaveBeenCalledTimes(1);
    commit.mockRestore();
    await new Promise((weiter) => setTimeout(weiter, 20));
    expect((await db.lesen<Verzeichnis>(ZENTRAL_SPEICHER.verzeichnis, VERZEICHNIS_SCHLUESSEL))?.seit).toEqual({ 'nas:1': 8 });
    anschluss.anhalten();
  });

  it('ohne commit (ältere Browser) schreibt die Transaktion wie bisher von selbst fest', async () => {
    const { db } = fassen();
    const commit = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'commit')!;
    delete (IDBTransaction.prototype as Partial<IDBTransaction>).commit;
    try {
      await db.schreiben(ZENTRAL_SPEICHER.verzeichnis, 'probe', { seit: { 'nas:1': 2 } });
      await db.schreibenBestaetigt(ZENTRAL_SPEICHER.verzeichnis, 'probe2', 3);
    } finally {
      Object.defineProperty(IDBTransaction.prototype, 'commit', commit);
    }
    expect(await db.lesen(ZENTRAL_SPEICHER.verzeichnis, 'probe')).toEqual({ seit: { 'nas:1': 2 } });
    expect(await db.lesen(ZENTRAL_SPEICHER.verzeichnis, 'probe2')).toBe(3);
  });
});
