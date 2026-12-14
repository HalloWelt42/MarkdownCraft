/**
 * Rückgängig nach "Nicht speichern". Der Verlauf merkt sich die Stelle, an der das Blatt so in der Datei steht
 * (Speichermarke), und kehrt beim Verwerfen genau dorthin zurück. Bringt dagegen ein anderes Gerät denselben Stand von
 * außen, gehört die Wirkung ihm: Rückgängig nimmt sie ihm nicht weg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAEHIGKEITEN_ORDNER, OrdnerArbeitsbereich } from '../src/ablage/gemeinsam';
import { blattLesen, blattSchreiben } from '../src/handschrift/format/svg';
import { neuesBlatt, type Blatt, type Papier, type Strich } from '../src/handschrift/modell';
import { befehlEntfernen, befehlHinzu, befehlPapier, Verlauf } from '../src/handschrift/verlauf';
import { arbeitsbereich } from '../src/kern/arbeitsbereich.svelte';
import { dokumente } from '../src/kern/dokument.svelte';
import { einstellungen, zuruecksetzen } from '../src/kern/einstellungen.svelte';
import { ereignisse } from '../src/kern/ereignisse';
import { freigeben } from '../src/oberflaeche/dienste/verlassen';
import { Dokumentbindung } from '../src/oberflaeche/schreibseite/dokumentbindung';
import { Schreibflaeche } from '../src/oberflaeche/schreibseite/flaeche';
import { dialoge } from '../src/oberflaeche/zustand/dialoge.svelte';
import { adressenAttrappe, attrappe } from './ablage-attrappe';
import { papierAusDatei } from '../src/handschrift/papier/papier';

const strich = (id: string, y: number): Strich => ({
  id, werkzeug: 'fueller', farbe: 'text', staerke: 4, beginn: 0, ohneDruck: false,
  punkte: [{ x: 10, y, t: 0, druck: 0.5, azimut: 0, hoehe: 1 }, { x: 60, y, t: 8, druck: 0.5, azimut: 0, hoehe: 1 }],
});

const ids = (b: Blatt): string[] => b.striche.map((s) => s.id);

/** Der Stand, wie er aus der Datei kommt (gespeichert oder von einem anderen Gerät): frisch gelesen. */
function gelesen(text: string): Blatt {
  const r = blattLesen(text);
  if (!r.ok) throw new Error('unlesbar');
  return r.blatt;
}

const KARIERT: Papier = papierAusDatei({ art: 'kariert', zeilenhoehe: 72 });

describe('Verlauf mit Speichermarke', () => {
  it('Probe: s1 und s2, speichern, Rückgängig, "Nicht speichern": Rückgängig nimmt s2 zurück, danach s1', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('s1', 100)]));
    v.ausfuehren(b, befehlHinzu([strich('s2', 160)]));
    const gespeichert = blattSchreiben(b);
    v.speichermarkeSetzen();
    v.rueckgaengig(b);
    expect(ids(b)).toEqual(['s1']);

    const verworfen = gelesen(gespeichert);
    v.zurSpeichermarke(verworfen);
    expect(v.kannWiederholen).toBe(false);
    v.rueckgaengig(verworfen);
    expect(ids(verworfen)).toEqual(['s1']);
    v.rueckgaengig(verworfen);
    expect(ids(verworfen)).toEqual([]);
    expect(v.kannRueckgaengig).toBe(false);
    v.wiederholen(verworfen);
    v.wiederholen(verworfen);
    expect(ids(verworfen)).toEqual(['s1', 's2']);
  });

  it('Radieren: nach "Nicht speichern" ist der Strich wieder radiert, Rückgängig holt ihn zurück', () => {
    const b = { ...neuesBlatt(), striche: [strich('a', 100), strich('b', 160)] };
    const v = new Verlauf();
    v.ausfuehren(b, befehlEntfernen(['a']));
    const gespeichert = blattSchreiben(b);
    v.speichermarkeSetzen();
    v.rueckgaengig(b);
    expect(ids(b)).toEqual(['a', 'b']);

    const verworfen = gelesen(gespeichert);
    v.zurSpeichermarke(verworfen);
    expect(ids(verworfen)).toEqual(['b']);
    expect(v.kannRueckgaengig).toBe(true);
    v.rueckgaengig(verworfen);
    expect(ids(verworfen)).toEqual(['a', 'b']);
  });

  it('Papier: nach "Nicht speichern" gilt das gespeicherte Papier, Rückgängig nimmt es zurück', () => {
    const b = neuesBlatt();
    const vorher = { ...b.papier };
    const v = new Verlauf();
    v.ausfuehren(b, befehlPapier(KARIERT));
    const gespeichert = blattSchreiben(b);
    v.speichermarkeSetzen();
    v.rueckgaengig(b);
    expect(b.papier).toEqual(vorher);

    const verworfen = gelesen(gespeichert);
    v.zurSpeichermarke(verworfen);
    expect(verworfen.papier).toEqual(KARIERT);
    expect(v.kannRueckgaengig).toBe(true);
    v.rueckgaengig(verworfen);
    expect(verworfen.papier).toEqual(vorher);
  });

  it('was nach dem Speichern dazukam, entfällt mit den verworfenen Änderungen', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('s1', 100)]));
    const gespeichert = blattSchreiben(b);
    v.speichermarkeSetzen();
    v.ausfuehren(b, befehlHinzu([strich('neu', 160)]));
    v.rueckgaengig(b);
    v.rueckgaengig(b);
    v.ausfuehren(b, befehlPapier(KARIERT));

    const verworfen = gelesen(gespeichert);
    v.zurSpeichermarke(verworfen);
    expect(v.kannWiederholen).toBe(false);
    v.rueckgaengig(verworfen);
    expect(ids(verworfen)).toEqual([]);
    expect(v.kannRueckgaengig).toBe(false);
  });

  it('ohne Speichern gilt die Marke des geladenen Blatts: "Nicht speichern" lässt keinen Schritt übrig', () => {
    const geladen = blattSchreiben(neuesBlatt());
    const b = gelesen(geladen);
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('s1', 100)]));
    v.ausfuehren(b, befehlHinzu([strich('s2', 160)]));
    v.rueckgaengig(b);
    v.zurSpeichermarke(gelesen(geladen));
    expect([v.kannRueckgaengig, v.kannWiederholen]).toEqual([false, false]);
  });

  it('hat ein anderes Gerät seit der Marke etwas geändert, bleibt das stehen, und Schritte ohne Wirkung entfallen', () => {
    const b = neuesBlatt();
    const v = new Verlauf();
    v.ausfuehren(b, befehlHinzu([strich('s1', 100)]));
    v.ausfuehren(b, befehlHinzu([strich('s2', 160)]));
    v.speichermarkeSetzen();
    v.rueckgaengig(b);
    // Die Datei nach einer Zusammenführung: Das andere Gerät hat s1 radiert und s9 geschrieben.
    const datei = { ...neuesBlatt(), striche: [strich('s2', 160), strich('s9', 220)] };
    v.zurSpeichermarke(datei);
    v.rueckgaengig(datei);
    expect(ids(datei)).toEqual(['s9']);
    expect(v.kannRueckgaengig).toBe(false);
  });

  describe('ein anderes Gerät bringt denselben Stand von außen', () => {
    it('Striche: s2 kommt vom anderen Gerät wieder, Rückgängig nimmt ihn nicht weg', () => {
      const b = neuesBlatt();
      const v = new Verlauf();
      v.ausfuehren(b, befehlHinzu([strich('s1', 100)]));
      v.ausfuehren(b, befehlHinzu([strich('s2', 160)]));
      const gespeichert = blattSchreiben(b);
      v.speichermarkeSetzen();
      v.rueckgaengig(b);

      const fremd = gelesen(gespeichert);
      v.anpassen(fremd);
      expect(v.kannWiederholen).toBe(false);
      v.rueckgaengig(fremd);
      expect(ids(fremd)).toEqual(['s2']);
      expect(v.kannRueckgaengig).toBe(false);
    });

    it('Radieren: das andere Gerät radiert denselben Strich, Rückgängig holt ihn nicht zurück', () => {
      const b = { ...neuesBlatt(), striche: [strich('a', 100), strich('b', 160)] };
      const v = new Verlauf();
      v.ausfuehren(b, befehlHinzu([strich('c', 220)]));
      v.ausfuehren(b, befehlEntfernen(['a']));
      const gespeichert = blattSchreiben(b);
      v.speichermarkeSetzen();
      v.rueckgaengig(b);

      const fremd = gelesen(gespeichert);
      v.anpassen(fremd);
      expect(v.kannWiederholen).toBe(false);
      v.rueckgaengig(fremd);
      expect(ids(fremd)).toEqual(['b']);
      expect(v.kannRueckgaengig).toBe(false);
    });

    it('Papier: das andere Gerät wählt dasselbe Papier, Rückgängig nimmt es ihm nicht weg', () => {
      const b = neuesBlatt();
      const v = new Verlauf();
      v.ausfuehren(b, befehlHinzu([strich('s1', 100)]));
      v.ausfuehren(b, befehlPapier(KARIERT));
      const gespeichert = blattSchreiben(b);
      v.speichermarkeSetzen();
      v.rueckgaengig(b);

      const fremd = gelesen(gespeichert);
      v.anpassen(fremd);
      expect(v.kannWiederholen).toBe(false);
      v.rueckgaengig(fremd);
      expect(fremd.papier).toEqual(KARIERT);
      expect(ids(fremd)).toEqual([]);
    });
  });
});

describe('Schreibseite am Dokument: die Probe von', () => {
  const PFAD = 'Handschrift/Probe.handschrift.svg';
  let el: HTMLDivElement;
  let flaeche: Schreibflaeche;
  let bindung: Dokumentbindung;
  let bereich: OrdnerArbeitsbereich;

  function antworten(wahl: 'verwerfen'): void {
    const weiter = (): void => {
      const offen = dialoge.offen;
      if (offen?.art !== 'ungesichert') return void setTimeout(weiter, 0);
      offen.antwort(wahl);
    };
    setTimeout(weiter, 0);
  }

  function zeichnen(id: number, y: number): void {
    const z = (typ: string, x: number) =>
      new PointerEvent(typ, { pointerType: 'pen', pointerId: id, clientX: x, clientY: y, pressure: 0.5, button: 0, buttons: typ === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true });
    el.dispatchEvent(z('pointerdown', 10));
    for (let i = 1; i <= 6; i++) el.dispatchEvent(z('pointermove', 10 + i * 8));
    el.dispatchEvent(z('pointerup', 60));
  }

  beforeEach(async () => {
    zuruecksetzen();
    einstellungen.autoSpeichern.vorgabe.an = false;
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0) as unknown as number);
    vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n));
    const fs = await attrappe({ [PFAD]: blattSchreiben(neuesBlatt()) }).bereit();
    bereich = new OrdnerArbeitsbereich({
      id: `m-${Math.random()}`, name: 'Test', art: 'browser-speicher', wurzel: fs.wurzel, faehigkeiten: FAEHIGKEITEN_ORDNER,
      beobachter: null, uhr: () => fs.uhr.jetzt, adressen: adressenAttrappe(),
    });
    await arbeitsbereich.oeffnen(bereich);
    const offen = await dokumente.oeffnen(PFAD);
    if (!offen.ok) throw new Error('nicht geöffnet');
    el = document.createElement('div');
    document.body.append(el);
    flaeche = new Schreibflaeche(el, gelesen(offen.wert.text), { werkzeug: 'fueller', farbe: 'text', staerke: 3.5, radierer: 24 },
      { geaendert: () => dokumente.geaendert(() => bindung.text()), zustand: () => {}, hinweis: () => {} },
      { lesen: false, mausZeichnet: false });
    bindung = new Dokumentbindung(flaeche, dokumente, ereignisse);
  });

  afterEach(() => {
    bindung.abmelden();
    flaeche.zerstoeren();
    el.remove();
    dokumente.verwerfen();
    arbeitsbereich.schliessen();
    vi.unstubAllGlobals();
  });

  it('s1 und s2 zeichnen, speichern, Rückgängig, "Nicht speichern": Rückgängig nimmt s2, dann s1 zurück', async () => {
    zeichnen(1, 40);
    zeichnen(2, 140);
    const [s1, s2] = ids(flaeche.blatt);
    await dokumente.jetztSpeichern();
    expect(dokumente.zustand.aktuell?.zustand).toBe('gespeichert');
    flaeche.rueckgaengig();
    expect(ids(flaeche.blatt)).toEqual([s1]);

    antworten('verwerfen');
    expect(await freigeben()).not.toBeNull();
    expect(ids(flaeche.blatt)).toEqual([s1, s2]);
    expect(flaeche.verlauf.kannWiederholen).toBe(false);

    flaeche.rueckgaengig();
    expect(ids(flaeche.blatt)).toEqual([s1]);
    flaeche.rueckgaengig();
    expect(ids(flaeche.blatt)).toEqual([]);
    expect(flaeche.verlauf.kannRueckgaengig).toBe(false);
  });

  it('wurde nicht gespeichert, gilt nach "Nicht speichern" das geladene Blatt ohne Schritte', async () => {
    zeichnen(3, 40);
    zeichnen(4, 140);
    flaeche.rueckgaengig();
    antworten('verwerfen');
    expect(await freigeben()).not.toBeNull();
    expect(ids(flaeche.blatt)).toEqual([]);
    expect([flaeche.verlauf.kannRueckgaengig, flaeche.verlauf.kannWiederholen]).toEqual([false, false]);
  });

  it('während des Speicherns zurückgenommen: "Nicht speichern" bringt den gespeicherten Stand mit beiden Schritten', async () => {
    zeichnen(5, 40);
    zeichnen(6, 140);
    const [s1, s2] = ids(flaeche.blatt);
    // Das Schreiben in die Datei dauert (Netz): Erst wenn das Tor aufgeht, ist es fertig.
    let aufmachen = (): void => {};
    const tor = new Promise<void>((weiter) => (aufmachen = weiter));
    const schreiben = bereich.schreibeText.bind(bereich);
    vi.spyOn(bereich, 'schreibeText').mockImplementation(async (...angaben) => {
      await tor;
      return schreiben(...angaben);
    });
    const gespeichert = dokumente.jetztSpeichern();
    await vi.waitFor(() => expect(dokumente.zustand.aktuell?.zustand).toBe('speichert'));
    flaeche.rueckgaengig();
    aufmachen();
    await gespeichert;
    // In der Datei stehen s1 und s2, auf dem Blatt nur s1: Es bleibt etwas ungespeichert.
    expect(ids(flaeche.blatt)).toEqual([s1]);
    expect(dokumente.zustand.aktuell?.zustand).toBe('ungespeichert');

    antworten('verwerfen');
    expect(await freigeben()).not.toBeNull();
    expect(ids(flaeche.blatt)).toEqual([s1, s2]);
    flaeche.rueckgaengig();
    expect(ids(flaeche.blatt)).toEqual([s1]);
    flaeche.rueckgaengig();
    expect(ids(flaeche.blatt)).toEqual([]);
  });
});
